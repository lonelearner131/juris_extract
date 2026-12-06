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

const INGESTION_STEPS = [
  "Document Upload & PDF Validation",
  "Text & Scanned Order Digitization",
  "Directive & Timeline Identification",
  "Karnataka Department Mapping",
  "Queued for Nodal Officer Scrutiny",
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
  const [summaryInfo, setSummaryInfo] = useState<PipelineTelemetry | null>(null);
  const [maxUploadBytes, setMaxUploadBytes] = useState<number>(4 * 1024 * 1024);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((data) => {
        if (typeof data.maxUploadBytes === "number") {
          setMaxUploadBytes(data.maxUploadBytes);
        }
        if (data.dbConnected === false && data.dbError) {
          setDbWarning("Portal database service is temporarily unavailable.");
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
      setError("Invalid file format. Please select a .pdf court order document.");
      return;
    }
    if (file.size === 0) {
      setError("The selected PDF file is empty.");
      return;
    }
    if (file.size > maxUploadBytes) {
      const limitMb = (maxUploadBytes / (1024 * 1024)).toFixed(0);
      setError(
        `File (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds the ${limitMb} MB upload limit.`,
      );
      return;
    }
    setSelectedFile(file);
  };

  const handleUpload = async () => {
    if (!selectedFile || uploading) return;
    setUploading(true);
    setError(null);
    setSummaryInfo(null);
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
        throw new Error(data.error || data.detail || "Order processing failed.");
      }

      setActiveStep(4);
      if (data.telemetry) {
        setSummaryInfo(data.telemetry);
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
    <AppShell breadcrumb="Upload Court Order">
      <div className="mx-auto max-w-4xl px-4 py-8 lg:px-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#D0D7DE] pb-4">
          <div>
            <h1 className="text-xl font-bold text-[#0B3D91]">
              Court Order Intake &amp; Digitization
            </h1>
            <p className="mt-1 text-xs text-[#475569]">
              Upload a certified court judgment PDF (digital or scanned). Extracted directives enter
              the State Nodal Officer Scrutiny Queue prior to departmental publication.
            </p>
          </div>
          <span className="rounded border border-[#D0D7DE] bg-white px-2.5 py-1 font-mono text-[11px] text-[#334155]">
            Max File Size: {limitMb} MB
          </span>
        </div>

        {dbWarning && (
          <div className="mt-6 flex items-start gap-2.5 rounded border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" strokeWidth={1.75} />
            <span>{dbWarning}</span>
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
              ? "border-[#0B3D91] bg-[#EFF6FF]"
              : "border-[#CBD5E1] bg-white hover:border-[#0B3D91]"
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
              dragActive ? "text-[#0B3D91]" : "text-[#64748B]"
            }`}
            strokeWidth={1.75}
          />
          <p className="mt-3 text-sm font-semibold text-[#0F172A]">
            Drop certified court order PDF here, or click to browse
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            Supports both digital text PDFs and scanned physical order copies
          </p>

          {selectedFile && (
            <div className="mx-auto mt-4 inline-flex items-center gap-2 rounded border border-[#D0D7DE] bg-[#F8FAFC] px-3 py-1.5 text-xs text-[#0F172A]">
              <FileText className="h-4 w-4 text-[#0B3D91]" strokeWidth={1.75} />
              <span className="font-semibold">{selectedFile.name}</span>
              <span className="font-mono text-[#64748B]">
                ({(selectedFile.size / 1024).toFixed(1)} KB)
              </span>
            </div>
          )}
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2.5 rounded border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#B91C1C]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            disabled={!selectedFile || uploading}
            onClick={handleUpload}
            className="inline-flex items-center gap-2 rounded bg-[#0B3D91] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#072A66] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                Digitizing &amp; Preparing Order...
              </>
            ) : (
              <>
                <FileUp className="h-4 w-4" strokeWidth={1.75} />
                Submit Order for Nodal Scrutiny
              </>
            )}
          </button>
        </div>

        {/* Order Processing Progress */}
        <div className="mt-6 rounded-md border border-[#D0D7DE] bg-white p-5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#0B3D91]">
            Order Intake Progress
          </h2>
          <ol className="mt-4 space-y-2.5">
            {INGESTION_STEPS.map((label, idx) => {
              const done = activeStep > idx || (activeStep === 4 && idx === 4);
              const current = activeStep === idx && activeStep < 4;
              return (
                <li
                  key={label}
                  className={`flex items-center justify-between rounded border px-3.5 py-2.5 text-xs ${
                    done
                      ? "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]"
                      : current
                        ? "border-[#BFDBFE] bg-[#EFF6FF] text-[#0B3D91]"
                        : "border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-[11px] font-bold">
                      0{idx + 1}
                    </span>
                    <span className="font-semibold">{label}</span>
                  </div>
                  <div>
                    {done && (
                      <CheckCircle2
                        className="h-4 w-4 text-[#15803D]"
                        strokeWidth={1.75}
                      />
                    )}
                    {current && (
                      <Loader2
                        className="h-4 w-4 animate-spin text-[#0B3D91]"
                        strokeWidth={1.75}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ol>

          {summaryInfo && (
            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[#E2E8F0] pt-4 text-xs sm:grid-cols-3">
              <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                <span className="text-[11px] text-[#64748B]">Document Format</span>
                <p className="mt-0.5 font-semibold text-[#0F172A]">
                  {summaryInfo.ocr_used ? "Scanned Order Copy" : "Digital Order PDF"}
                </p>
              </div>
              <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                <span className="text-[11px] text-[#64748B]">Pages Processed</span>
                <p className="mt-0.5 font-mono font-semibold tabular-nums text-[#0F172A]">
                  {summaryInfo.total_pages}
                </p>
              </div>
              <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                <span className="text-[11px] text-[#64748B]">Queue Status</span>
                <p className="mt-0.5 font-semibold text-[#B45309]">
                  Pending Nodal Scrutiny
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
