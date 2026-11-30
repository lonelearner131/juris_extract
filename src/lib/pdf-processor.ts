import { GoogleGenAI } from "@google/genai";
import { extractText } from "unpdf";
import { getGeminiCandidateModels } from "./llm-extractor";

export interface ExtractedPage {
  pageNumber: number;
  text: string;
  ocrUsed: boolean;
}

async function ocrPdfWithGemini(pdfBuffer: Buffer): Promise<ExtractedPage[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Scanned PDF detected, but GEMINI_API_KEY is missing for serverless Vision OCR fallback.",
    );
  }

  const ai = new GoogleGenAI({ apiKey });
  const candidates = getGeminiCandidateModels();
  let rawText = "";
  let lastErr: unknown;

  for (const model of candidates) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  mimeType: "application/pdf",
                  data: pdfBuffer.toString("base64"),
                },
              },
              {
                text: [
                  "Transcribe all text from this scanned Indian court judgment PDF verbatim.",
                  "Preserve exact spelling, legal citations, section numbers, department names, and timelines.",
                  "Start every page with an exact marker on its own line: === PAGE N === (where N is the 1-indexed page number).",
                  "Do not summarize or omit any directives.",
                ].join(" "),
              },
            ],
          },
        ],
        config: { temperature: 0.1 },
      });
      rawText = (response.text || "").trim();
      if (rawText) break;
    } catch (err) {
      lastErr = err;
    }
  }

  if (!rawText) {
    if (lastErr instanceof Error) throw lastErr;
    return [];
  }

  const pageBlocks = rawText.split(/===\s*PAGE\s+(\d+)\s*===/i);
  if (pageBlocks.length <= 1) {
    return [{ pageNumber: 1, text: rawText, ocrUsed: true }];
  }

  const pages: ExtractedPage[] = [];
  for (let i = 1; i < pageBlocks.length; i += 2) {
    const pageNum = Math.max(1, parseInt(pageBlocks[i], 10) || 1);
    const body = (pageBlocks[i + 1] || "").trim();
    if (body) {
      pages.push({ pageNumber: pageNum, text: body, ocrUsed: true });
    }
  }

  return pages.length > 0 ? pages : [{ pageNumber: 1, text: rawText, ocrUsed: true }];
}

export async function extractPagesFromPdfBuffer(
  pdfBuffer: Buffer,
): Promise<{ pages: ExtractedPage[]; ocrUsed: boolean }> {
  const uint8 = new Uint8Array(pdfBuffer);
  const result = await extractText(uint8, { mergePages: false });
  const rawPages = Array.isArray(result.text)
    ? result.text
    : [String(result.text ?? "")];

  const digitalPages: ExtractedPage[] = rawPages.map((text, idx) => ({
    pageNumber: idx + 1,
    text: (text || "").trim(),
    ocrUsed: false,
  }));

  const totalChars = digitalPages.reduce((sum, p) => sum + p.text.length, 0);
  if (totalChars > 50) {
    return {
      pages: digitalPages.filter((p) => p.text.length > 0),
      ocrUsed: false,
    };
  }

  const ocrPages = await ocrPdfWithGemini(pdfBuffer);
  return { pages: ocrPages, ocrUsed: true };
}
