"use client";

import React from "react";
import dynamic from "next/dynamic";
import { FileText, Quote, X } from "lucide-react";
import type { DashboardDirective } from "@/lib/types";
import { ActionTypeBadge } from "./StatusBadge";

const PdfHighlightViewer = dynamic(
  () => import("./PdfHighlightViewer").then((m) => m.PdfHighlightViewer),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-80 items-center justify-center rounded border border-[#E2E8F0] bg-[#F8FAFC] font-mono text-xs text-[#64748B]">
        Initializing PDF Source Highlight Engine...
      </div>
    ),
  },
);

interface SourceInspectorDrawerProps {
  directive: DashboardDirective | null;
  onClose: () => void;
}

export function SourceInspectorDrawer({
  directive,
  onClose,
}: SourceInspectorDrawerProps) {
  if (!directive) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-[#0F172A]/25" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-3xl flex-col border-l border-[#E2E8F0] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileText className="h-4 w-4 shrink-0 text-[#F38020]" strokeWidth={1.75} />
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-[#0F172A]">
                {directive.case_title || directive.filename}
              </h2>
              <p className="font-mono text-[11px] text-[#64748B]">
                {directive.filename} · P.{String(directive.page_number || 1).padStart(2, "0")} ·{" "}
                {directive.confidence_score}% Confidence
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close source inspector"
            className="rounded border border-[#E2E8F0] p-1.5 text-[#475569] hover:bg-[#F8FAFC]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="space-y-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <ActionTypeBadge type={directive.action_type} />
            <span className="rounded border border-[#E2E8F0] bg-white px-2 py-0.5 text-xs font-medium text-[#0F172A]">
              Dept: {directive.responsible_department}
            </span>
            <span className="rounded border border-[#E2E8F0] bg-white px-2 py-0.5 font-mono text-xs text-[#475569]">
              Timeline: {directive.timeline_days}
            </span>
          </div>

          <p className="text-xs font-medium leading-relaxed text-[#0F172A]">
            {directive.compliance_action}
          </p>

          <div className="rounded border border-[#FDBA74] border-l-4 border-l-[#F38020] bg-[#FFF7ED] p-3">
            <div className="mb-1 flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wide text-[#C2410C]">
              <Quote className="h-3.5 w-3.5" strokeWidth={1.75} />
              Verbatim Source Quote (P.{String(directive.page_number || 1).padStart(2, "0")})
            </div>
            <p className="text-xs italic leading-relaxed text-[#0F172A]">
              &ldquo;{directive.verbatim_source_quote || "No verbatim quote stored."}&rdquo;
            </p>
          </div>
        </div>

        <div className="min-h-0 flex-1 p-4">
          <PdfHighlightViewer
            pdfUrl={`/api/cases/${encodeURIComponent(directive.case_id)}/pdf`}
            targetPage={directive.page_number || 1}
            verbatimQuote={directive.verbatim_source_quote || ""}
          />
        </div>
      </aside>
    </div>
  );
}
