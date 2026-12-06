"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, FileUp, Loader2, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CaseStatusBadge } from "@/components/StatusBadge";
import type { CaseRecord } from "@/lib/types";

type TabStatus = "pending_review" | "verified" | "rejected" | "all";

const TABS: Array<{ key: TabStatus; label: string }> = [
  { key: "pending_review", label: "Pending Scrutiny" },
  { key: "verified", label: "Verified & Published" },
  { key: "rejected", label: "Rejected" },
  { key: "all", label: "All Orders" },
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
        throw new Error(data.error || "Failed to load orders.");
      }
      setCases(data.cases || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load scrutiny queue.");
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
    <AppShell breadcrumb="Nodal Officer Scrutiny Queue">
      <div className="mx-auto max-w-[1440px] px-4 py-6 lg:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D0D7DE] pb-4">
          <div>
            <h1 className="text-xl font-bold text-[#0B3D91]">
              Nodal Officer Scrutiny &amp; Verification Queue
            </h1>
            <p className="mt-1 text-xs text-[#475569]">
              Verify extracted directives side-by-side with the certified court order PDF and route
              assignments to the appropriate Karnataka State Department.
            </p>
          </div>
          <Link
            href="/upload"
            className="inline-flex items-center gap-2 rounded bg-[#0B3D91] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#072A66]"
          >
            <FileUp className="h-4 w-4" strokeWidth={1.75} />
            Upload Court Order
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
                className={`rounded border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "border-[#0B3D91] bg-[#EFF6FF] text-[#0B3D91]"
                    : "border-[#D0D7DE] bg-white text-[#475569] hover:border-[#94A3B8]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="mt-4 rounded border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        {/* Queue Table */}
        <div className="mt-4 overflow-hidden rounded-md border border-[#D0D7DE] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[#D0D7DE] bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-wide text-[#334155]">
                <tr>
                  <th className="px-4 py-2.5">Case Title / Order Document</th>
                  <th className="px-4 py-2.5">Order Date</th>
                  <th className="px-4 py-2.5">Directives</th>
                  <th className="px-4 py-2.5">Document Format</th>
                  <th className="px-4 py-2.5">Scrutiny Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {loading && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[#64748B]">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin text-[#0B3D91]" />
                    </td>
                  </tr>
                )}

                {!loading && cases.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-xs text-[#64748B]"
                    >
                      No court orders found in this category.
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
                      <td className="px-4 py-3 text-[11px] text-[#475569]">
                        {c.ocr_used ? "Scanned Order Copy" : "Digital Order PDF"}
                      </td>
                      <td className="px-4 py-3">
                        <CaseStatusBadge status={c.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            href={`/review/${encodeURIComponent(c.id)}`}
                            className="inline-flex items-center gap-1 rounded border border-[#0B3D91] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0B3D91] hover:bg-[#EFF6FF]"
                          >
                            Scrutinize
                            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </Link>
                          <button
                            type="button"
                            disabled={deletingId === c.id}
                            onClick={() => handleDelete(c.id)}
                            aria-label={`Delete ${c.filename}`}
                            className="rounded border border-[#E2E8F0] p-1.5 text-[#64748B] hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#B91C1C] disabled:opacity-40"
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
