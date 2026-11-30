import crypto from "node:crypto";
import { GoogleGenAI, Type } from "@google/genai";
import { ensureSchema, getPool } from "./db";
import { LANGUAGE_MAP } from "./languages";
import { getGeminiCandidateModels } from "./llm-extractor";

export interface TranslateInputItem {
  item_id?: number | null;
  text: string;
}

declare global {
  var __jurisTranslationMemCache: Map<string, string> | undefined;
}

function getMemCache(): Map<string, string> {
  if (!globalThis.__jurisTranslationMemCache) {
    globalThis.__jurisTranslationMemCache = new Map<string, string>();
  }
  return globalThis.__jurisTranslationMemCache;
}

function makeCacheKey(
  itemId: number | null | undefined,
  targetLanguage: string,
  text: string,
): string {
  const hash = crypto.createHash("sha256").update(text).digest("hex").slice(0, 24);
  const prefix = itemId != null ? String(itemId) : "raw";
  return `${prefix}:${targetLanguage}:${hash}`;
}

async function translateViaSarvam(
  text: string,
  targetLanguage: string,
): Promise<string> {
  const sarvamKey = process.env.SARVAM_API_KEY;
  if (!sarvamKey) {
    throw new Error("SARVAM_API_KEY not configured");
  }

  const res = await fetch("https://api.sarvam.ai/translate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": sarvamKey,
    },
    body: JSON.stringify({
      input: text,
      source_language_code: "en-IN",
      target_language_code: targetLanguage,
      model: "sarvam-translate:v1",
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Sarvam HTTP ${res.status}: ${errText}`);
  }

  const data = (await res.json()) as { translated_text?: string };
  if (!data.translated_text) {
    throw new Error("Sarvam response missing translated_text");
  }
  return data.translated_text;
}

async function translateBatchViaGemini(
  texts: string[],
  languageName: string,
  languageCode: string,
): Promise<{ translations: string[]; provider: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY not configured for translation fallback");
  }

  const ai = new GoogleGenAI({ apiKey });
  const candidates = getGeminiCandidateModels();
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
                text: `Translate the following ${texts.length} Indian legal/administrative compliance strings from English to ${languageName} (${languageCode}). Return a JSON object with a "translations" array containing exactly ${texts.length} strings in the exact same order.\n\nINPUT:\n${JSON.stringify(texts)}`,
              },
            ],
          },
        ],
        config: {
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              translations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ["translations"],
          },
        },
      });

      const parsed = JSON.parse((response.text || "{}").trim()) as {
        translations?: string[];
      };
      if (!Array.isArray(parsed.translations) || parsed.translations.length !== texts.length) {
        throw new Error("Gemini translation count mismatch");
      }
      return { translations: parsed.translations, provider: `gemini:${model}` };
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error("Gemini translation failed.");
}

export async function translateItemsServerless(
  items: TranslateInputItem[],
  targetLanguage: string,
): Promise<{ translations: string[]; provider: string }> {
  const lang = LANGUAGE_MAP.get(targetLanguage);
  if (!lang) {
    throw new Error(`Unsupported target_language: ${targetLanguage}`);
  }

  if (items.length === 0) {
    return { translations: [], provider: "none" };
  }

  if (targetLanguage === "en-IN") {
    return { translations: items.map((i) => i.text), provider: "source" };
  }

  await ensureSchema();
  const pool = getPool();
  const memCache = getMemCache();

  const keys = items.map((i) => makeCacheKey(i.item_id, targetLanguage, i.text));
  const results: Array<string | null> = new Array(items.length).fill(null);
  const providersUsed = new Set<string>();
  const dbLookupKeys: Array<{ idx: number; key: string }> = [];

  keys.forEach((key, idx) => {
    const hit = memCache.get(key);
    if (hit !== undefined) {
      results[idx] = hit;
      providersUsed.add("memory-cache");
    } else {
      dbLookupKeys.push({ idx, key });
    }
  });

  if (dbLookupKeys.length > 0) {
    const { rows } = await pool.query<{
      cache_key: string;
      translated_text: string;
    }>(
      "SELECT cache_key, translated_text FROM translations_cache WHERE cache_key = ANY($1)",
      [dbLookupKeys.map((d) => d.key)],
    );
    const dbMap = new Map(rows.map((r) => [r.cache_key, r.translated_text]));
    for (const entry of dbLookupKeys) {
      const hit = dbMap.get(entry.key);
      if (hit !== undefined) {
        results[entry.idx] = hit;
        memCache.set(entry.key, hit);
        providersUsed.add("pg-cache");
      }
    }
  }

  const uncachedIndices: number[] = [];
  results.forEach((val, idx) => {
    if (val === null) uncachedIndices.push(idx);
  });

  if (uncachedIndices.length > 0) {
    const fallbackIndices: number[] = [];
    const hasSarvam = Boolean(process.env.SARVAM_API_KEY) && lang.sarvamSupported;

    if (hasSarvam) {
      await Promise.all(
        uncachedIndices.map(async (idx) => {
          const text = items[idx].text;
          if (!text.trim()) {
            results[idx] = text;
            return;
          }
          try {
            const translated = await translateViaSarvam(text, targetLanguage);
            results[idx] = translated;
            providersUsed.add("sarvam-translate:v1");
          } catch {
            fallbackIndices.push(idx);
          }
        }),
      );
    } else {
      fallbackIndices.push(...uncachedIndices);
    }

    if (fallbackIndices.length > 0) {
      const batchTexts = fallbackIndices.map((idx) => items[idx].text);
      const { translations, provider } = await translateBatchViaGemini(
        batchTexts,
        lang.name,
        targetLanguage,
      );
      providersUsed.add(provider);
      fallbackIndices.forEach((origIdx, pos) => {
        results[origIdx] = translations[pos];
      });
    }

    // Persist newly translated items to PostgreSQL + memory cache
    for (const idx of uncachedIndices) {
      const val = results[idx];
      if (val === null) continue;
      memCache.set(keys[idx], val);
      const prov = fallbackIndices.includes(idx)
        ? "gemini-fallback"
        : "sarvam-translate:v1";
      await pool.query(
        `
        INSERT INTO translations_cache (
          cache_key, item_id, target_language, source_text, translated_text, provider
        ) VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (cache_key) DO NOTHING
        `,
        [keys[idx], items[idx].item_id ?? null, targetLanguage, items[idx].text, val, prov],
      );
    }
  }

  return {
    translations: results.map((r) => r ?? ""),
    provider: Array.from(providersUsed).join(", ") || "sarvam-translate:v1",
  };
}
