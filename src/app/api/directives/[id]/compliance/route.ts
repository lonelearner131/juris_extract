import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/auth";
import { ensureSchema, getPool } from "@/lib/db";
import { resolveDepartmentId } from "@/lib/departments";
import { getBackendApiUrl, proxyToBackend } from "@/lib/proxy";

export const runtime = "nodejs";

const UpdateComplianceSchema = z.object({
  execution_status: z.enum([
    "Pending Action",
    "In Progress",
    "Complied",
    "Appeal Initiated",
  ]),
  department_remarks: z.string().max(1500).default(""),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getServerSession();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { id } = await context.params;
  const itemId = Number.parseInt(id, 10);
  if (!Number.isFinite(itemId) || itemId <= 0) {
    return NextResponse.json({ error: "Invalid directive ID." }, { status: 400 });
  }

  try {
    const body = await req.json();
    const parsed = UpdateComplianceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid compliance status or remarks payload." },
        { status: 400 },
      );
    }

    if (getBackendApiUrl()) {
      const upstream = await proxyToBackend(
        `/api/directives/${encodeURIComponent(String(itemId))}/compliance`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...parsed.data,
            actor_role: user.role,
            actor_department_id: user.departmentId ?? null,
          }),
        },
      );
      const text = await upstream.text();
      return new NextResponse(text, {
        status: upstream.status,
        headers: { "Content-Type": "application/json" },
      });
    }

    await ensureSchema();
    const pool = getPool();

    const existing = await pool.query<{
      id: number;
      department_id: string | null;
      responsible_department: string | null;
      status: string;
    }>(
      "SELECT id, department_id, responsible_department, status FROM action_items WHERE id = $1",
      [itemId],
    );

    if (existing.rows.length === 0) {
      return NextResponse.json({ error: "Directive not found." }, { status: 404 });
    }

    const row = existing.rows[0];
    if (row.status !== "verified") {
      return NextResponse.json(
        { error: "Only verified directives can have departmental compliance updated." },
        { status: 400 },
      );
    }

    const effectiveDeptId =
      row.department_id && row.department_id !== "unassigned"
        ? row.department_id
        : resolveDepartmentId(row.responsible_department);

    if (user.role === "department" && effectiveDeptId !== user.departmentId) {
      return NextResponse.json(
        { error: "You can only update directives assigned to your department." },
        { status: 403 },
      );
    }

    const updated = await pool.query(
      `
      UPDATE action_items
      SET
        execution_status = $1,
        department_remarks = $2,
        department_id = COALESCE(NULLIF(department_id, 'unassigned'), $3),
        compliance_updated_at = NOW(),
        updated_at = NOW()
      WHERE id = $4
      RETURNING id, execution_status, department_remarks, compliance_updated_at, department_id
      `,
      [
        parsed.data.execution_status,
        parsed.data.department_remarks.trim(),
        effectiveDeptId,
        itemId,
      ],
    );

    return NextResponse.json({
      status: "success",
      directive: updated.rows[0],
    });
  } catch (err) {
    return NextResponse.json(
      {
        status: "error",
        error: err instanceof Error ? err.message : "Failed to update compliance status.",
      },
      { status: 500 },
    );
  }
}
