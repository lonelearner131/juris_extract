import { del } from "@vercel/blob";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { ensureSchema, getPool } from "@/lib/db";
import { getBackendApiUrl, proxyToBackend } from "@/lib/proxy";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getServerSession();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (user.role !== "nodal") {
    return NextResponse.json(
      { error: "Only State Nodal Officers can inspect case records." },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  if (getBackendApiUrl()) {
    const upstream = await proxyToBackend(`/cases/${encodeURIComponent(id)}`, {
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
    const caseRes = await pool.query(
      `
      SELECT
        id, filename, storage_key, case_title, date_of_order, parties_involved,
        summary, status, ocr_used, chunks_retrieved, processing_ms, llm_provider,
        created_at, verified_at
      FROM cases
      WHERE id = $1
      `,
      [id],
    );

    if (caseRes.rows.length === 0) {
      return NextResponse.json({ error: "Case not found." }, { status: 404 });
    }

    const itemsRes = await pool.query(
      `
      SELECT
        id, case_id, action_type, compliance_action, responsible_department, department_id,
        timeline_days, confidence_score, verbatim_source_quote, page_number, status,
        execution_status, department_remarks, compliance_updated_at, verified_by, updated_at
      FROM action_items
      WHERE case_id = $1
      ORDER BY page_number ASC, id ASC
      `,
      [id],
    );

    return NextResponse.json({
      status: "success",
      case: caseRes.rows[0],
      action_items: itemsRes.rows,
    });
  } catch (err) {
    return NextResponse.json(
      { status: "error", error: err instanceof Error ? err.message : "Failed to load case" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getServerSession();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (user.role !== "nodal") {
    return NextResponse.json(
      { error: "Only State Nodal Officers can delete case records." },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  if (getBackendApiUrl()) {
    const upstream = await proxyToBackend(`/cases/${encodeURIComponent(id)}`, {
      method: "DELETE",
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
    const res = await pool.query<{ storage_key: string | null }>(
      "DELETE FROM cases WHERE id = $1 RETURNING storage_key",
      [id],
    );

    if (res.rows.length === 0) {
      return NextResponse.json({ error: "Case not found." }, { status: 404 });
    }

    const storageKey = res.rows[0].storage_key;
    if (storageKey && /^https?:\/\//i.test(storageKey) && process.env.BLOB_READ_WRITE_TOKEN) {
      try {
        await del(storageKey);
      } catch {
        // Non-fatal blob cleanup failure
      }
    }

    return NextResponse.json({ status: "success", deleted_case_id: id });
  } catch (err) {
    return NextResponse.json(
      { status: "error", error: err instanceof Error ? err.message : "Failed to delete case" },
      { status: 500 },
    );
  }
}
