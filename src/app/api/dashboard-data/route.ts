import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { ensureSchema, getPool } from "@/lib/db";
import { resolveDepartmentId } from "@/lib/departments";
import { getBackendApiUrl, proxyToBackend } from "@/lib/proxy";
import type { DashboardDirective } from "@/lib/types";

export const runtime = "nodejs";

function normalizeDirective(row: DashboardDirective): DashboardDirective {
  const resolvedDeptId =
    row.department_id && row.department_id !== "unassigned"
      ? row.department_id
      : resolveDepartmentId(row.responsible_department);
  return {
    ...row,
    department_id: resolvedDeptId,
    execution_status: row.execution_status || "Pending Action",
    department_remarks: row.department_remarks || "",
  };
}

export async function GET() {
  const user = await getServerSession();
  if (!user) {
    return NextResponse.json(
      { status: "error", error: "Authentication required." },
      { status: 401 },
    );
  }

  if (getBackendApiUrl()) {
    const upstream = await proxyToBackend("/api/dashboard-data/", {
      cache: "no-store",
    });
    const payload = await upstream.json();
    if (!upstream.ok || payload.status === "error") {
      return NextResponse.json(payload, { status: upstream.status });
    }
    const normalized: DashboardDirective[] = (payload.data || []).map(normalizeDirective);
    const scoped =
      user.role === "department" && user.departmentId
        ? normalized.filter((item) => item.department_id === user.departmentId)
        : normalized;

    return NextResponse.json({
      status: "success",
      data: scoped,
      meta: {
        pending_review_cases:
          user.role === "nodal" ? (payload.meta?.pending_review_cases ?? 0) : 0,
        verified_items_count: scoped.length,
      },
    });
  }

  try {
    await ensureSchema();
    const pool = getPool();

    const itemsRes = await pool.query<DashboardDirective>(
      `
      SELECT
        a.id, a.case_id, a.action_type, a.compliance_action, a.responsible_department,
        a.department_id, a.timeline_days, a.confidence_score, a.verbatim_source_quote,
        a.page_number, a.status, a.execution_status, a.department_remarks,
        a.compliance_updated_at, a.verified_by,
        c.filename, c.case_title, c.date_of_order, c.parties_involved, c.verified_at
      FROM action_items a
      JOIN cases c ON a.case_id = c.id
      WHERE a.status = 'verified' AND c.status = 'verified'
      ORDER BY c.verified_at DESC NULLS LAST, a.page_number ASC, a.id ASC
      `,
    );

    const normalized = itemsRes.rows.map(normalizeDirective);
    const scoped =
      user.role === "department" && user.departmentId
        ? normalized.filter((item) => item.department_id === user.departmentId)
        : normalized;

    let pendingCount = 0;
    if (user.role === "nodal") {
      const pendingRes = await pool.query<{ pending_count: number }>(
        "SELECT COUNT(*)::int AS pending_count FROM cases WHERE status = 'pending_review'",
      );
      pendingCount = pendingRes.rows[0]?.pending_count ?? 0;
    }

    return NextResponse.json({
      status: "success",
      data: scoped,
      meta: {
        pending_review_cases: pendingCount,
        verified_items_count: scoped.length,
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
