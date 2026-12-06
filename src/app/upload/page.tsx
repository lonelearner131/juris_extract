"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  FileUp,
  Loader2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import type { PipelineTelemetry } from "@/lib/types";

const PIPELINE_STEPS = [
  "Upload & PDF Validation",
  "Digital / Visual OCR Extraction",
  "Multi-Query RAG Chunk Retrieval",
  "Structured LLM Extraction (Gemini 3.5 Flash lite)",
  "Queued for HITL Verification",
];

export default function UploadPage() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [activeStep, setActiveStep] = useState<number>(-1);
  const [error, setError] = useState<string | null>(null);
  const [dbWarning, setDbWarning] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<PipelineTelemetry | null>(null);
  const [maxUploadBytes, setMaxUploadBytes] = useState<number>(4 * 1024 * 1024);
  const [runtimeMode, setRuntimeMode] = useState<string>("serverless");

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((data) => {
        if (typeof data.maxUploadBytes === "number") {
          setMaxUploadBytes(data.maxUploadBytes);
        }
        if (data.mode) setRuntimeMode(data.mode);
        if (data.dbConnected === false && data.dbError) {
          setDbWarning(data.dbError);
        } else {
          setDbWarning(null);
        }
      })
      .catch(() => {});
  }, []);

  const validateAndSetFile = (file: File | null) => {
    setError(null);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      setError("Invalid file format. Please select a .pdf court judgment.");
      return;
    }
    if (file.size === 0) {
      setError("The selected PDF file is empty.");
      return;
    }
    if (file.size > maxUploadBytes) {
      const limitMb = (maxUploadBytes / (1024 * 1024)).toFixed(0);
      setError(
        `File (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds the ${limitMb} MB ${
          runtimeMode === "serverless" ? "standalone Vercel" : "configured"
        } upload limit.`,
      );
      return;
    }
    setSelectedFile(file);
  };

  const handleUpload = async () => {
    if (!selectedFile || uploading) return;
    setUploading(true);
    setError(null);
    setTelemetry(null);
    setActiveStep(0);

    const stepTimers = [
      setTimeout(() => setActiveStep((s) => Math.max(s, 1)), 600),
      setTimeout(() => setActiveStep((s) => Math.max(s, 2)), 1600),
      setTimeout(() => setActiveStep((s) => Math.max(s, 3)), 2800),
    ];

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const res = await fetch("/api/upload-judgment", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      stepTimers.forEach(clearTimeout);

      if (!res.ok || data.status === "error") {
        throw new Error(data.error || data.detail || "Extraction failed.");
      }

      setActiveStep(4);
      if (data.telemetry) {
        setTelemetry(data.telemetry);
      }

      setTimeout(() => {
        router.push(`/review/${encodeURIComponent(data.case_id)}`);
      }, 900);
    } catch (err) {
      stepTimers.forEach(clearTimeout);
      setActiveStep(-1);
      setError(err instanceof Error ? err.message : "Upload failed.");
      setUploading(false);
    }
  };

  const limitMb = (maxUploadBytes / (1024 * 1024)).toFixed(0);

  return (
    <AppShell breadcrumb="Upload Judgment Workbench">
      <div className="mx-auto max-w-4xl px-6 py-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E8F0] pb-4">
          <div>
            <h1 className="text-xl font-semibold text-[#0F172A]">
              Judgment Ingestion Workbench
            </h1>
            <p className="mt-1 text-xs text-[#475569]">
              Upload a digital or scanned court order PDF. Extracted directives enter{" "}
              <code className="rounded bg-[#F1F5F9] px-1 py-0.5 text-[11px]">
                pending_review
              </code>{" "}
              for mandatory Nodal Officer verification.
            </p>
          </div>
          <span className="rounded border border-[#E2E8F0] bg-white px-2.5 py-1 font-mono text-[11px] text-[#475569]">
            Max Size: {limitMb} MB ({runtimeMode})
          </span>
        </div>

        {/* Dropzone */}
        {dbWarning && (
          <div className="mt-6 flex items-start gap-2.5 rounded border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" strokeWidth={1.75} />
            <span>
              <strong>PostgreSQL Unavailable:</strong> {dbWarning}
            </span>
          </div>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            validateAndSetFile(e.dataTransfer.files?.[0] ?? null);
          }}
          onClick={() => !uploading && inputRef.current?.click()}
          className={`mt-6 cursor-pointer rounded-md border-2 border-dashed p-8 text-center transition-colors ${
            dragActive
              ? "border-[#F38020] bg-[#FFF7ED]"
              : "border-[#CBD5E1] bg-white hover:border-[#94A3B8]"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => validateAndSetFile(e.target.files?.[0] ?? null)}
          />
          <FileUp
            className={`mx-auto h-7 w-7 ${
              dragActive ? "text-[#F38020]" : "text-[#64748B]"
            }`}
            strokeWidth={1.75}
          />
          <p className="mt-3 text-sm font-medium text-[#0F172A]">
            Drop judicial order PDF here, or click to browse
          </p>
          <p className="mt-1 font-mono text-xs text-[#64748B]">
            Supports digital text PDFs &amp; scanned image PDFs (auto-OCR fallback)
          </p>

          {selectedFile && (
            <div className="mx-auto mt-4 inline-flex items-center gap-2 rounded border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs text-[#0F172A]">
              <FileText className="h-4 w-4 text-[#F38020]" strokeWidth={1.75} />
              <span className="font-medium">{selectedFile.name}</span>
              <span className="font-mono text-[#64748B]">
                ({(selectedFile.size / 1024).toFixed(1)} KB)
              </span>
            </div>
          )}
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2.5 rounded border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#DC2626]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            disabled={!selectedFile || uploading}
            onClick={handleUpload}
            className="inline-flex items-center gap-2 rounded bg-[#F38020] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#D96B10] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                Running Extraction Pipeline...
              </>
            ) : (
              <>
                <FileUp className="h-4 w-4" strokeWidth={1.75} />
                Run Extraction &amp; Queue for Review
              </>
            )}
          </button>
        </div>

        {/* Pipeline Progress Stepper */}
        <div className="mt-6 rounded-md border border-[#E2E8F0] bg-white p-5">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-[#64748B]">
            Pipeline Execution Telemetry
          </h2>
          <ol className="mt-4 space-y-2.5">
            {PIPELINE_STEPS.map((label, idx) => {
              const done = activeStep > idx || (activeStep === 4 && idx === 4);
              const current = activeStep === idx && activeStep < 4;
              return (
                <li
                  key={label}
                  className={`flex items-center justify-between rounded border px-3.5 py-2.5 text-xs ${
                    done
                      ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                      : current
                        ? "border-[#FDBA74] bg-[#FFF7ED] text-[#0F172A]"
                        : "border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-[11px] font-semibold">
                      0{idx + 1}
                    </span>
                    <span className="font-medium">{label}</span>
                  </div>
                  <div>
                    {done && (
                      <CheckCircle2
                        className="h-4 w-4 text-[#059669]"
                        strokeWidth={1.75}
                      />
                    )}
                    {current && (
                      <Loader2
                        className="h-4 w-4 animate-spin text-[#F38020]"
                        strokeWidth={1.75}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ol>

          {telemetry && (
            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[#E2E8F0] pt-4 font-mono text-[11px] sm:grid-cols-4">
              <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2">
                <span className="text-[#64748B]">OCR Mode</span>
                <p className="mt-0.5 font-semibold text-[#0F172A]">
                  {telemetry.ocr_used ? "Visual OCR" : "Digital Text"}
                </p>
              </div>
              <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2">
                <span className="text-[#64748B]">RAG Chunks</span>
                <p className="mt-0.5 font-semibold tabular-nums text-[#0F172A]">
                  {telemetry.chunks_retrieved} / {telemetry.total_chunks}
                </p>
              </div>
              <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2">
                <span className="text-[#64748B]">Latency</span>
                <p className="mt-0.5 font-semibold tabular-nums text-[#0F172A]">
                  {telemetry.duration_ms} ms
                </p>
              </div>
              <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2">
                <span className="text-[#64748B]">LLM Provider</span>
                <p className="mt-0.5 truncate font-semibold text-[#0F172A]">
                  {telemetry.provider}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
