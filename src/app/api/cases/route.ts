import { NextRequest, NextResponse } from "next/server";
import { ensureSchema, getPool } from "@/lib/db";
import { getBackendApiUrl, proxyToBackend } from "@/lib/proxy";

export const runtime = "nodejs";

const ALLOWED_STATUSES = new Set(["pending_review", "verified", "rejected", "all"]);

export async function GET(req: NextRequest) {
  const statusParam = req.nextUrl.searchParams.get("status") || "all";
  const status = ALLOWED_STATUSES.has(statusParam) ? statusParam : "all";

  if (getBackendApiUrl()) {
    const upstream = await proxyToBackend(`/cases?status=${encodeURIComponent(status)}`, {
      cache: "no-store",
    });
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    await ensureSchema();
    const pool = getPool();
    const whereClause = status === "all" ? "" : "WHERE c.status = $1";
    const params = status === "all" ? [] : [status];

    const { rows } = await pool.query(
      `
      SELECT
        c.id, c.filename, c.case_title, c.date_of_order, c.parties_involved,
        c.summary, c.status, c.ocr_used, c.chunks_retrieved, c.processing_ms,
        c.llm_provider, c.created_at, c.verified_at,
        COUNT(a.id)::int AS item_count
      FROM cases c
      LEFT JOIN action_items a ON a.case_id = c.id
      ${whereClause}
      GROUP BY c.id
      ORDER BY c.created_at DESC NULLS LAST
      `,
      params,
    );

    return NextResponse.json({ status: "success", cases: rows });
  } catch (err) {
    return NextResponse.json(
      { status: "error", error: err instanceof Error ? err.message : "Database error" },
      { status: 500 },
    );
  }
}
