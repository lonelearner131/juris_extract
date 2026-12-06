"use client";

import React from "react";
import dynamic from "next/dynamic";
import { FileText, Quote, X } from "lucide-react";
import type { DashboardDirective } from "@/lib/types";
import { ActionTypeBadge, ExecutionStatusBadge } from "./StatusBadge";

const PdfHighlightViewer = dynamic(
  () => import("./PdfHighlightViewer").then((m) => m.PdfHighlightViewer),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-80 items-center justify-center rounded border border-[#D0D7DE] bg-[#F4F6F9] text-xs text-[#64748B]">
        Loading Certified Court Order Document...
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
      <div className="fixed inset-0 bg-[#0F172A]/35" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-3xl flex-col border-l border-[#D0D7DE] bg-white shadow-xl">
        <div className="gov-kar-ribbon" />
        <div className="flex items-center justify-between border-b border-[#D0D7DE] bg-[#F8FAFC] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <FileText className="h-4 w-4 shrink-0 text-[#0B3D91]" strokeWidth={1.75} />
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-[#0F172A]">
                {directive.case_title || directive.filename}
              </h2>
              <p className="font-mono text-[11px] text-[#64748B]">
                {directive.filename} · Page {String(directive.page_number || 1).padStart(2, "0")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close document viewer"
            className="rounded border border-[#D0D7DE] bg-white p-1.5 text-[#334155] hover:bg-[#F1F5F9]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="space-y-3 border-b border-[#D0D7DE] bg-[#F4F6F9] px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <ActionTypeBadge type={directive.action_type} />
            <ExecutionStatusBadge status={directive.execution_status} />
            <span className="rounded border border-[#D0D7DE] bg-white px-2 py-0.5 text-xs font-medium text-[#0F172A]">
              Dept: {directive.responsible_department}
            </span>
            <span className="rounded border border-[#D0D7DE] bg-white px-2 py-0.5 font-mono text-xs text-[#334155]">
              Timeline: {directive.timeline_days}
            </span>
          </div>

          <p className="text-xs font-medium leading-relaxed text-[#0F172A]">
            {directive.compliance_action}
          </p>

          {directive.department_remarks && (
            <div className="rounded border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 text-xs text-[#0B3D91]">
              <span className="font-semibold">Department Remarks: </span>
              {directive.department_remarks}
            </div>
          )}

          <div className="rounded border border-[#FDE68A] border-l-4 border-l-[#D97706] bg-[#FFFBEB] p-3">
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#B45309]">
              <Quote className="h-3.5 w-3.5" strokeWidth={1.75} />
              Relevant Court Order Extract (Page {String(directive.page_number || 1).padStart(2, "0")})
            </div>
            <p className="text-xs italic leading-relaxed text-[#0F172A]">
              &ldquo;{directive.verbatim_source_quote || "No extract recorded."}&rdquo;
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
