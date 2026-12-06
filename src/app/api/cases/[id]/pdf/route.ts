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

  const { id } = await context.params;
  if (getBackendApiUrl()) {
    const upstream = await proxyToBackend(`/cases/${encodeURIComponent(id)}/pdf`, {
      cache: "no-store",
    });
    if (!upstream.ok) {
      return NextResponse.json({ error: "PDF not found." }, { status: upstream.status });
    }
    const buf = await upstream.arrayBuffer();
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": upstream.headers.get("Content-Disposition") || "inline",
        "Cache-Control": "private, max-age=3600",
      },
    });
  }

  try {
    await ensureSchema();
    const pool = getPool();
    const res = await pool.query<{
      filename: string | null;
      storage_key: string | null;
      pdf_data: Buffer | null;
    }>("SELECT filename, storage_key, pdf_data FROM cases WHERE id = $1", [id]);

    if (res.rows.length === 0) {
      return NextResponse.json({ error: "Case not found." }, { status: 404 });
    }

    const row = res.rows[0];
    let pdfBytes: ArrayBuffer | Uint8Array | null = row.pdf_data;

    if (!pdfBytes && row.storage_key && /^https?:\/\//i.test(row.storage_key)) {
      const blobRes = await fetch(row.storage_key);
      if (blobRes.ok) {
        pdfBytes = await blobRes.arrayBuffer();
      }
    }

    if (!pdfBytes) {
      return NextResponse.json(
        { error: "PDF binary not found for this case." },
        { status: 404 },
      );
    }

    const body = pdfBytes instanceof Uint8Array ? Buffer.from(pdfBytes) : pdfBytes;
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${row.filename || "judgment.pdf"}"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to stream PDF" },
      { status: 500 },
    );
  }
}
