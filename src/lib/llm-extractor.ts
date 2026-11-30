import { GoogleGenAI, Type } from "@google/genai";
import { z } from "zod";

export const ActionItemSchema = z.object({
  action_type: z
    .enum(["Compliance", "Appeal Consideration", "Policy Review", "Other"])
    .catch("Compliance"),
  compliance_action: z.string().min(1),
  responsible_department: z.string().default("Unspecified"),
  timeline_days: z.string().default("Statutory Period"),
  confidence_score: z.number().int().min(0).max(100).default(85),
  verbatim_source_quote: z.string().default(""),
  page_number: z.number().int().min(1).default(1),
});

export const ActionPlanSchema = z.object({
  case_title: z.string().default("Untitled Judicial Order"),
  date_of_order: z.string().default("Unspecified"),
  parties_involved: z.string().default("Unspecified"),
  case_summary: z.string().default(""),
  action_items: z.array(ActionItemSchema).default([]),
});

export type ExtractedActionPlan = z.infer<typeof ActionPlanSchema>;

export function getGeminiCandidateModels(): string[] {
  const preferred = process.env.GEMINI_MODEL?.trim();
  return Array.from(
    new Set(
      [
        preferred,
        "gemini-3.5-flash",
        "gemini-3.5-flash-lite",
        "gemini-3.7-flash",
        "gemini-3.8-flash",
        "gemini-flash-latest",
      ].filter((m): m is string => Boolean(m)),
    ),
  );
}

const SYSTEM_INSTRUCTION = [
  "You are an expert Indian Legal AI Assistant working for government nodal officers.",
  "Read extracts from court judgments tagged with [Page N] markers and output strict, factual action plans.",
  "Extract the case_title, date_of_order, parties_involved, a brief 2-sentence case_summary, and all compliance action_items.",
  "Categorize each action carefully into Compliance, Appeal Consideration, Policy Review, or Other.",
  "CRITICAL: For every action item, copy verbatim_source_quote word-for-word from the retrieved text without paraphrasing,",
  "and provide the exact integer page_number from its enclosing [Page N] marker.",
].join(" ");

const GEMINI_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    case_title: { type: Type.STRING },
    date_of_order: { type: Type.STRING },
    parties_involved: { type: Type.STRING },
    case_summary: { type: Type.STRING },
    action_items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          action_type: {
            type: Type.STRING,
            enum: ["Compliance", "Appeal Consideration", "Policy Review", "Other"],
          },
          compliance_action: { type: Type.STRING },
          responsible_department: { type: Type.STRING },
          timeline_days: { type: Type.STRING },
          confidence_score: { type: Type.INTEGER },
          verbatim_source_quote: { type: Type.STRING },
          page_number: { type: Type.INTEGER },
        },
        required: [
          "action_type",
          "compliance_action",
          "responsible_department",
          "timeline_days",
          "confidence_score",
          "verbatim_source_quote",
          "page_number",
        ],
      },
    },
  },
  required: [
    "case_title",
    "date_of_order",
    "parties_involved",
    "case_summary",
    "action_items",
  ],
};

async function extractWithGemini(
  retrievedContext: string,
): Promise<{ plan: ExtractedActionPlan; provider: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const ai = new GoogleGenAI({ apiKey });
  const candidates = getGeminiCandidateModels();

  const errors: string[] = [];
  for (const model of candidates) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `${SYSTEM_INSTRUCTION}\n\nExtract the action plan from this page-tagged context:\n\n${retrievedContext}`,
              },
            ],
          },
        ],
        config: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: GEMINI_RESPONSE_SCHEMA,
        },
      });

      const raw = (response.text || "").trim();
      const parsed = JSON.parse(raw);
      return {
        plan: ActionPlanSchema.parse(parsed),
        provider: `gemini:${model}`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${model}: ${msg}`);
    }
  }

  throw new Error(`Gemini extraction failed across candidates (${errors.join(" | ")})`);
}

async function extractWithGroqFallback(
  retrievedContext: string,
): Promise<{ plan: ExtractedActionPlan; provider: string }> {
  const groqKey = process.env.GROQ_API_KEY;
  if (!groqKey) {
    throw new Error("GROQ_API_KEY is not configured.");
  }

  const model = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${groqKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `${SYSTEM_INSTRUCTION} Return valid JSON matching keys: case_title, date_of_order, parties_involved, case_summary, action_items[].`,
        },
        {
          role: "user",
          content: `Extract the action plan from this page-tagged context:\n\n${retrievedContext}`,
        },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Groq fallback error (${res.status}): ${body}`);
  }

  const json = await res.json();
  const content = json?.choices?.[0]?.message?.content || "{}";
  return {
    plan: ActionPlanSchema.parse(JSON.parse(content)),
    provider: `groq:${model}`,
  };
}

export async function extractActionPlanServerless(
  retrievedContext: string,
): Promise<{ plan: ExtractedActionPlan; provider: string }> {
  try {
    return await extractWithGemini(retrievedContext);
  } catch (geminiErr) {
    if (process.env.ENABLE_GROQ_FALLBACK === "true" && process.env.GROQ_API_KEY) {
      try {
        return await extractWithGroqFallback(retrievedContext);
      } catch (groqErr) {
        const gMsg = geminiErr instanceof Error ? geminiErr.message : String(geminiErr);
        const qMsg = groqErr instanceof Error ? groqErr.message : String(groqErr);
        throw new Error(`${gMsg}; ${qMsg}`);
      }
    }
    throw geminiErr;
  }
}
