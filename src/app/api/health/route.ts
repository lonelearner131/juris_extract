import { NextResponse } from "next/server";
import { ensureSchema, getPool } from "@/lib/db";
import { SCHEDULED_LANGUAGES } from "@/lib/languages";
import { getBackendApiUrl, proxyToBackend } from "@/lib/proxy";

export const runtime = "nodejs";

export async function GET() {
  const hasBlob = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
  const maxUploadBytes = hasBlob ? 25 * 1024 * 1024 : 4 * 1024 * 1024;
  const backendUrl = getBackendApiUrl();

  if (backendUrl) {
    try {
      const upstream = await proxyToBackend("/health", { cache: "no-store" });
      const data = await upstream.json();
      return NextResponse.json({
        ...data,
        mode: "proxy",
        hasBlob,
        maxUploadBytes: 25 * 1024 * 1024,
        languagesSupported: SCHEDULED_LANGUAGES.length,
      });
    } catch (err) {
      return NextResponse.json(
        {
          status: "degraded",
          mode: "proxy",
          error: err instanceof Error ? err.message : "Backend unreachable",
          hasBlob,
          maxUploadBytes,
          languagesSupported: SCHEDULED_LANGUAGES.length,
        },
        { status: 502 },
      );
    }
  }

  let dbConnected = false;
  let dbError: string | null = null;
  try {
    await ensureSchema();
    await getPool().query("SELECT 1");
    dbConnected = true;
  } catch (err) {
    dbConnected = false;
    dbError = err instanceof Error ? err.message : "Database connection failed";
  }

  return NextResponse.json({
    status: dbConnected ? "online" : "degraded",
    mode: "serverless",
    dbConnected,
    dbError,
    hasBlob,
    maxUploadBytes,
    languagesSupported: SCHEDULED_LANGUAGES.length,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    sarvamConfigured: Boolean(process.env.SARVAM_API_KEY),
  });
}
