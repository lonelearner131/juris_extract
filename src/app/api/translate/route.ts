import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBackendApiUrl, proxyToBackend } from "@/lib/proxy";
import { translateItemsServerless } from "@/lib/translator";

export const runtime = "nodejs";
export const maxDuration = 60;

const TranslateSchema = z.object({
  texts: z.array(z.string()).optional(),
  items: z
    .array(
      z.object({
        item_id: z.number().int().nullable().optional(),
        text: z.string(),
      }),
    )
    .optional(),
  target_language: z.string().default("kn-IN"),
});

export async function POST(req: NextRequest) {
  const rawBody = await req.json();

  if (getBackendApiUrl()) {
    const upstream = await proxyToBackend("/api/translate/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(rawBody),
    });
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const payload = TranslateSchema.parse(rawBody);
    const items =
      payload.items ??
      (payload.texts ?? []).map((text) => ({ item_id: null, text }));

    const result = await translateItemsServerless(items, payload.target_language);
    return NextResponse.json({
      status: "success",
      translations: result.translations,
      provider: result.provider,
    });
  } catch (err) {
    return NextResponse.json(
      {
        status: "error",
        error: err instanceof Error ? err.message : "Translation failed",
      },
      { status: 500 },
    );
  }
}
