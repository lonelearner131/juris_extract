import crypto from "node:crypto";
import { put } from "@vercel/blob";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { ensureSchema, getPool } from "@/lib/db";
import { resolveDepartmentId } from "@/lib/departments";
import { extractActionPlanServerless } from "@/lib/llm-extractor";
import { extractPagesFromPdfBuffer } from "@/lib/pdf-processor";
import { getBackendApiUrl, proxyToBackend } from "@/lib/proxy";
import { chunkPages, multiQueryRagSearch } from "@/lib/rag";

export const runtime = "nodejs";
export const maxDuration = 60;

const STANDALONE_MAX_BYTES = 4 * 1024 * 1024;

function sanitizeFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop() || "judgment.pdf";
  const cleaned = base.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^[._]+|[._]+$/g, "");
  return cleaned || "judgment.pdf";
}

export async function POST(req: NextRequest) {
  const user = await getServerSession();
  if (!user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (user.role !== "nodal") {
    return NextResponse.json(
      { error: "Only State Nodal Officers can upload court orders." },
      { status: 403 },
    );
  }

  const backendUrl = getBackendApiUrl();
  if (backendUrl) {
    const formData = await req.formData();
    const upstream = await proxyToBackend("/upload-judgment/", {
      method: "POST",
      body: formData,
    });
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: { "Content-Type": upstream.headers.get("Content-Type") || "application/json" },
    });
  }

  const startedAt = Date.now();
  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Missing PDF file field." }, { status: 400 });
    }

    const safeName = sanitizeFilename(file.name);
    if (!safeName.toLowerCase().endsWith(".pdf")) {
      return NextResponse.json({ error: "Only PDF files are supported." }, { status: 400 });
    }

    const hasBlob = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
    const arrayBuffer = await file.arrayBuffer();
    const pdfBuffer = Buffer.from(arrayBuffer);

    if (pdfBuffer.length === 0) {
      return NextResponse.json({ error: "Uploaded PDF file is empty." }, { status: 400 });
    }

    if (!hasBlob && pdfBuffer.length > STANDALONE_MAX_BYTES) {
      return NextResponse.json(
        {
          error:
            "File exceeds the 4 MB standalone Vercel upload limit. Configure BLOB_READ_WRITE_TOKEN or BACKEND_API_URL for larger judgments.",
        },
        { status: 413 },
      );
    }

    const { pages, ocrUsed } = await extractPagesFromPdfBuffer(pdfBuffer);
    const chunks = chunkPages(pages, 200, 30);
    if (chunks.length === 0) {
      return NextResponse.json(
        { error: "No readable text could be extracted from this PDF." },
        { status: 422 },
      );
    }

    const { context, chunksRetrieved } = multiQueryRagSearch(chunks, 3);
    const { plan, provider } = await extractActionPlanServerless(context);

    const caseId = crypto.randomUUID();
    let storageKey = `${caseId}_${safeName}`;
    let storedPdfBuffer: Buffer | null = pdfBuffer;

    if (hasBlob) {
      const blob = await put(`judgments/${storageKey}`, pdfBuffer, {
        access: "public",
        contentType: "application/pdf",
      });
      storageKey = blob.url;
      storedPdfBuffer = null;
    }

    const durationMs = Date.now() - startedAt;

    await ensureSchema();
    const pool = getPool();
    const client = await pool.connect();
    const insertedItems = [];

    try {
      await client.query("BEGIN");
      await client.query(
        `
        INSERT INTO cases (
          id, filename, storage_key, pdf_data,
          case_title, date_of_order, parties_involved, summary,
          status, ocr_used, chunks_retrieved, processing_ms, llm_provider
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending_review', $9, $10, $11, $12)
        `,
        [
          caseId,
          safeName,
          storageKey,
          storedPdfBuffer,
          plan.case_title,
          plan.date_of_order,
          plan.parties_involved,
          plan.case_summary,
          ocrUsed,
          chunksRetrieved,
          durationMs,
          provider,
        ],
      );

      for (const item of plan.action_items) {
        const deptId = resolveDepartmentId(item.responsible_department);
        const res = await client.query(
          `
          INSERT INTO action_items (
            case_id, action_type, compliance_action, responsible_department, department_id,
            timeline_days, confidence_score, verbatim_source_quote, page_number, status
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending_review')
          RETURNING id, case_id, action_type, compliance_action, responsible_department, department_id,
                    timeline_days, confidence_score, verbatim_source_quote, page_number, status,
                    execution_status, department_remarks, compliance_updated_at
          `,
          [
            caseId,
            item.action_type,
            item.compliance_action,
            item.responsible_department,
            deptId,
            item.timeline_days,
            item.confidence_score,
            item.verbatim_source_quote,
            item.page_number,
          ],
        );
        insertedItems.push(res.rows[0]);
      }
      await client.query("COMMIT");
    } catch (dbErr) {
      await client.query("ROLLBACK");
      throw dbErr;
    } finally {
      client.release();
    }

    return NextResponse.json({
      status: "success",
      case_id: caseId,
      filename: safeName,
      storage_key: storageKey,
      telemetry: {
        ocr_used: ocrUsed,
        chunks_retrieved: chunksRetrieved,
        total_chunks: chunks.length,
        total_pages: pages.length,
        duration_ms: durationMs,
        provider,
      },
      data: {
        ...plan,
        action_items: insertedItems,
      },
    });
  } catch (err) {
    console.error("Upload processing error:", err);
    return NextResponse.json(
      {
        status: "error",
        error: err instanceof Error ? err.message : "Failed to process judgment PDF.",
      },
      { status: 500 },
    );
  }
}
