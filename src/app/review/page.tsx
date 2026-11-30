"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, FileUp, Loader2, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CaseStatusBadge } from "@/components/StatusBadge";
import type { CaseRecord } from "@/lib/types";

type TabStatus = "pending_review" | "verified" | "rejected" | "all";

const TABS: Array<{ key: TabStatus; label: string }> = [
  { key: "pending_review", label: "Pending Review" },
  { key: "verified", label: "Verified" },
  { key: "rejected", label: "Rejected" },
  { key: "all", label: "All Cases" },
];

export default function ReviewQueuePage() {
  const [activeTab, setActiveTab] = useState<TabStatus>("pending_review");
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadCases = useCallback(async (status: TabStatus) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/cases?status=${status}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || data.status === "error") {
        throw new Error(data.error || "Failed to load cases.");
      }
      setCases(data.cases || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load queue.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCases(activeTab);
  }, [activeTab, loadCases]);

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/cases/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setCases((prev) => prev.filter((c) => c.id !== id));
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <AppShell breadcrumb="HITL Verification Queue">
      <div className="mx-auto max-w-6xl px-6 py-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E8F0] pb-4">
          <div>
            <h1 className="text-xl font-semibold text-[#0F172A]">
              HITL Verification Queue
            </h1>
            <p className="mt-1 text-xs text-[#475569]">
              Audit AI-extracted action items side-by-side with the PDF Source Highlight
              Engine before publishing to the Executive Dashboard.
            </p>
          </div>
          <Link
            href="/upload"
            className="inline-flex items-center gap-2 rounded bg-[#F38020] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#D96B10]"
          >
            <FileUp className="h-4 w-4" strokeWidth={1.75} />
            Upload New Judgment
          </Link>
        </div>

        {/* Filter Tabs */}
        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {TABS.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`rounded border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-[#F38020] bg-[#FFF7ED] text-[#0F172A]"
                    : "border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="mt-4 rounded border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#DC2626]">
            {error}
          </div>
        )}

        {/* Queue Table */}
        <div className="mt-4 overflow-hidden rounded-md border border-[#E2E8F0] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
                <tr>
                  <th className="px-4 py-2.5">Case Title / Source PDF</th>
                  <th className="px-4 py-2.5">Order Date</th>
                  <th className="px-4 py-2.5">Directives</th>
                  <th className="px-4 py-2.5">Pipeline Telemetry</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {loading && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[#64748B]">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin text-[#F38020]" />
                    </td>
                  </tr>
                )}

                {!loading && cases.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center font-mono text-xs text-[#64748B]"
                    >
                      No cases found in status &ldquo;{activeTab}&rdquo;.
                    </td>
                  </tr>
                )}

                {!loading &&
                  cases.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F8FAFC]">
                      <td className="max-w-xs px-4 py-3">
                        <p className="truncate font-semibold text-[#0F172A]">
                          {c.case_title || c.filename}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-[#64748B]">
                          {c.filename}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-[#475569]">
                        {c.date_of_order || "—"}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-[#0F172A]">
                        {c.item_count ?? 0}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-[#64748B]">
                        <span>{c.ocr_used ? "OCR" : "Digital"}</span>
                        {c.processing_ms ? ` · ${c.processing_ms}ms` : ""}
                        {c.llm_provider ? ` · ${c.llm_provider}` : ""}
                      </td>
                      <td className="px-4 py-3">
                        <CaseStatusBadge status={c.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            href={`/review/${encodeURIComponent(c.id)}`}
                            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] hover:border-[#F38020] hover:text-[#C2410C]"
                          >
                            Review
                            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </Link>
                          <button
                            type="button"
                            disabled={deletingId === c.id}
                            onClick={() => handleDelete(c.id)}
                            aria-label={`Delete ${c.filename}`}
                            className="rounded border border-[#E2E8F0] p-1.5 text-[#64748B] hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#DC2626] disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
