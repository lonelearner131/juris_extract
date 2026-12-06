import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "@/lib/auth";
import { ensureSchema, getPool } from "@/lib/db";
import { resolveDepartmentId } from "@/lib/departments";
import { getBackendApiUrl, proxyToBackend } from "@/lib/proxy";

export const runtime = "nodejs";

const VerifyItemSchema = z.object({
  action_type: z.string().default("Compliance"),
  compliance_action: z.string().default(""),
  responsible_department: z.string().default("Unspecified"),
  department_id: z.string().nullable().optional(),
  timeline_days: z.string().default("Statutory Period"),
  confidence_score: z.coerce.number().int().min(0).max(100).default(100),
  verbatim_source_quote: z.string().default(""),
  page_number: z.coerce.number().int().min(1).default(1),
  execution_status: z
    .enum(["Pending Action", "In Progress", "Complied", "Appeal Initiated"])
    .optional(),
  department_remarks: z.string().nullable().optional(),
});

const VerifyPayloadSchema = z.object({
  action: z.enum(["verify", "reject"]).default("verify"),
  metadata: z
    .object({
      case_title: z.string().nullable().optional(),
      date_of_order: z.string().nullable().optional(),
      parties_involved: z.string().nullable().optional(),
      summary: z.string().nullable().optional(),
    })
    .optional(),
  final_items: z.array(VerifyItemSchema).default([]),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getServerSession();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (user.role !== "nodal") {
    return NextResponse.json(
      { error: "Only State Nodal Officers can verify or reject orders." },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  const rawBody = await req.json();

  if (getBackendApiUrl()) {
    const payloadWithVerifier = {
      ...rawBody,
      verified_by: user.username,
    };
    const upstream = await proxyToBackend(`/verify-case/${encodeURIComponent(id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payloadWithVerifier),
    });
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: { "Content-Type": "application/json" },
    });
  }

  try {
    const payload = VerifyPayloadSchema.parse(rawBody);
    const targetStatus = payload.action === "verify" ? "verified" : "rejected";

    await ensureSchema();
    const pool = getPool();
    const client = await pool.connect();

    try {
      await client.query("BEGIN");
      const existing = await client.query("SELECT id FROM cases WHERE id = $1", [id]);
      if (existing.rows.length === 0) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: "Case not found." }, { status: 404 });
      }

      const meta = payload.metadata;
      await client.query(
        `
        UPDATE cases
        SET
          status = $1,
          case_title = COALESCE($2, case_title),
          date_of_order = COALESCE($3, date_of_order),
          parties_involved = COALESCE($4, parties_involved),
          summary = COALESCE($5, summary),
          verified_at = CASE WHEN $1 = 'verified' THEN NOW() ELSE NULL END
        WHERE id = $6
        `,
        [
          targetStatus,
          meta?.case_title ?? null,
          meta?.date_of_order ?? null,
          meta?.parties_involved ?? null,
          meta?.summary ?? null,
          id,
        ],
      );

      await client.query("DELETE FROM action_items WHERE case_id = $1", [id]);

      if (targetStatus === "verified") {
        for (const item of payload.final_items) {
          const deptId =
            item.department_id && item.department_id !== "auto"
              ? item.department_id
              : resolveDepartmentId(item.responsible_department);
          await client.query(
            `
            INSERT INTO action_items (
              case_id, action_type, compliance_action, responsible_department, department_id,
              timeline_days, confidence_score, verbatim_source_quote, page_number, status,
              execution_status, department_remarks, verified_by, updated_at
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'verified', $10, $11, $12, NOW())
            `,
            [
              id,
              item.action_type,
              item.compliance_action,
              item.responsible_department,
              deptId,
              item.timeline_days,
              item.confidence_score,
              item.verbatim_source_quote,
              item.page_number,
              item.execution_status || "Pending Action",
              item.department_remarks || "",
              user.username,
            ],
          );
        }
      }

      await client.query("COMMIT");
      return NextResponse.json({
        status: "success",
        case_id: id,
        case_status: targetStatus,
      });
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    return NextResponse.json(
      { status: "error", error: err instanceof Error ? err.message : "Verification failed" },
      { status: 500 },
    );
  }
}
