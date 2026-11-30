import { NextResponse } from "next/server";
import { ensureSchema, getPool } from "@/lib/db";
import { getBackendApiUrl, proxyToBackend } from "@/lib/proxy";

export const runtime = "nodejs";

export async function GET() {
  if (getBackendApiUrl()) {
    const upstream = await proxyToBackend("/api/dashboard-data/", {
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

    const itemsRes = await pool.query(
      `
      SELECT
        a.id, a.case_id, a.action_type, a.compliance_action, a.responsible_department,
        a.timeline_days, a.confidence_score, a.verbatim_source_quote, a.page_number, a.status,
        c.filename, c.case_title, c.date_of_order, c.parties_involved, c.verified_at
      FROM action_items a
      JOIN cases c ON a.case_id = c.id
      WHERE a.status = 'verified' AND c.status = 'verified'
      ORDER BY c.verified_at DESC NULLS LAST, a.page_number ASC, a.id ASC
      `,
    );

    const pendingRes = await pool.query<{ pending_count: number }>(
      "SELECT COUNT(*)::int AS pending_count FROM cases WHERE status = 'pending_review'",
    );

    return NextResponse.json({
      status: "success",
      data: itemsRes.rows,
      meta: {
        pending_review_cases: pendingRes.rows[0]?.pending_count ?? 0,
        verified_items_count: itemsRes.rows.length,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        status: "error",
        error: err instanceof Error ? err.message : "Failed to load dashboard data",
      },
      { status: 500 },
    );
  }
}
