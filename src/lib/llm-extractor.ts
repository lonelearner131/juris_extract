import { GoogleGenAI, Type } from "@google/genai";
import { z } from "zod";
import { DEPARTMENTS } from "@/lib/departments";

export const GEMINI_MODEL = "gemini-3.5-flash";

export async function withGeminiRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes("503") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("429") ||
        msg.includes("RESOURCE_EXHAUSTED");
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, attempt * 1500));
    }
  }
  throw lastErr;
}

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

const CANONICAL_DEPT_NAMES = DEPARTMENTS.map((d) => d.name).join(", ");

const SYSTEM_INSTRUCTION = [
  "You are an expert Legal Compliance Assistant working for Government of Karnataka nodal officers.",
  "Read extracts from court judgments (High Court of Karnataka, Supreme Court, or Tribunals) tagged with [Page N] markers and output strict, factual action plans.",
  "Extract the case_title, date_of_order, parties_involved, a brief 2-sentence case_summary, and all compliance action_items.",
  "Categorize each action carefully into Compliance, Appeal Consideration, Policy Review, or Other.",
  `For responsible_department, map to one of the standard Karnataka Government departments when applicable (${CANONICAL_DEPT_NAMES}), or output the exact department/authority named in the judgment if it is a different department.`,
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

export async function extractActionPlanServerless(
  retrievedContext: string,
): Promise<{ plan: ExtractedActionPlan; provider: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const ai = new GoogleGenAI({ apiKey });
  const response = await withGeminiRetry(() =>
    ai.models.generateContent({
      model: GEMINI_MODEL,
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
    }),
  );

  const raw = (response.text || "").trim();
  const parsed = JSON.parse(raw);
  return {
    plan: ActionPlanSchema.parse(parsed),
    provider: `gemini:${GEMINI_MODEL}`,
  };
}
