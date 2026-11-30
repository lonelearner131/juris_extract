"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Download,
  Eye,
  FileJson,
  Loader2,
  RotateCcw,
  Search,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { LanguageSelector } from "@/components/LanguageSelector";
import { SourceInspectorDrawer } from "@/components/SourceInspectorDrawer";
import { ActionTypeBadge } from "@/components/StatusBadge";
import { LANGUAGE_MAP } from "@/lib/languages";
import type { DashboardDirective } from "@/lib/types";

function isCriticalTimeline(timeline: string): boolean {
  const lower = (timeline || "").toLowerCase();
  if (lower.includes("immediate") || lower.includes("forthwith") || lower.includes("urgent")) {
    return true;
  }
  const numMatch = lower.match(/(\d+)\s*(day|week)/);
  if (!numMatch) return false;
  const val = parseInt(numMatch[1], 10);
  if (numMatch[2].startsWith("week")) return val <= 4;
  return val <= 30;
}

function escapeCsv(val: string | number | null | undefined): string {
  const s = String(val ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

export default function ExecutiveDashboardPage() {
  const [directives, setDirectives] = useState<DashboardDirective[]>([]);
  const [pendingQueueCount, setPendingQueueCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedDept, setSelectedDept] = useState("ALL");
  const [selectedActionType, setSelectedActionType] = useState("ALL");
  const [selectedCase, setSelectedCase] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [targetLang, setTargetLang] = useState("en-IN");
  const [showOriginal, setShowOriginal] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translationProvider, setTranslationProvider] = useState<string | null>(null);
  const [translatedMap, setTranslatedMap] = useState<
    Record<number, { action: string; department: string }>
  >({});

  const [inspectedDirective, setInspectedDirective] =
    useState<DashboardDirective | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/dashboard-data", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || data.status === "error") {
        throw new Error(data.error || "Failed to load dashboard.");
      }
      setDirectives(data.data || []);
      setPendingQueueCount(data.meta?.pending_review_cases ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Trigger 22-language translation when targetLang changes
  useEffect(() => {
    if (targetLang === "en-IN" || directives.length === 0) {
      setTranslatedMap({});
      setTranslationProvider(null);
      setShowOriginal(false);
      return;
    }

    let cancelled = false;
    async function runTranslate() {
      setTranslating(true);
      setShowOriginal(false);
      try {
        const itemsPayload = directives.flatMap((d) => [
          { item_id: d.id, text: d.compliance_action },
          { item_id: d.id, text: d.responsible_department },
        ]);

        const res = await fetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            target_language: targetLang,
            items: itemsPayload,
          }),
        });
        const data = await res.json();
        if (!res.ok || data.status === "error") {
          throw new Error(data.error || "Translation failed.");
        }
        if (cancelled) return;

        const nextMap: Record<number, { action: string; department: string }> = {};
        directives.forEach((d, idx) => {
          nextMap[d.id] = {
            action: data.translations[idx * 2] ?? d.compliance_action,
            department: data.translations[idx * 2 + 1] ?? d.responsible_department,
          };
        });
        setTranslatedMap(nextMap);
        setTranslationProvider(data.provider || null);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Translation request failed.");
        }
      } finally {
        if (!cancelled) setTranslating(false);
      }
    }
    runTranslate();

    return () => {
      cancelled = true;
    };
  }, [targetLang, directives]);

  const departments = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of directives) {
      const dept = d.responsible_department || "Unspecified";
      counts.set(dept, (counts.get(dept) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [directives]);

  const caseFiles = useMemo(() => {
    const seen = new Map<string, string>();
    for (const d of directives) {
      seen.set(d.case_id, d.case_title || d.filename);
    }
    return Array.from(seen.entries());
  }, [directives]);

  const filteredDirectives = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return directives.filter((d) => {
      if (selectedDept !== "ALL" && d.responsible_department !== selectedDept) {
        return false;
      }
      if (selectedActionType !== "ALL" && d.action_type !== selectedActionType) {
        return false;
      }
      if (selectedCase !== "ALL" && d.case_id !== selectedCase) {
        return false;
      }
      if (q) {
        const translated = translatedMap[d.id];
        const haystack = [
          d.compliance_action,
          d.responsible_department,
          d.case_title,
          d.filename,
          d.verbatim_source_quote,
          translated?.action,
          translated?.department,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    directives,
    selectedDept,
    selectedActionType,
    selectedCase,
    searchQuery,
    translatedMap,
  ]);

  const avgConfidence = useMemo(() => {
    if (directives.length === 0) return 0;
    const sum = directives.reduce((acc, d) => acc + (d.confidence_score || 0), 0);
    return Math.round(sum / directives.length);
  }, [directives]);

  const criticalCount = useMemo(
    () => directives.filter((d) => isCriticalTimeline(d.timeline_days)).length,
    [directives],
  );

  const exportCsv = () => {
    const headers = [
      "ID",
      "Action Type",
      "Compliance Directive",
      "Responsible Department",
      "Timeline",
      "Source Case",
      "Filename",
      "Page",
      "Confidence",
      "Verbatim Quote",
    ];
    const rows = filteredDirectives.map((d) => {
      const display =
        targetLang !== "en-IN" && !showOriginal ? translatedMap[d.id] : null;
      return [
        d.id,
        d.action_type,
        display?.action || d.compliance_action,
        display?.department || d.responsible_department,
        d.timeline_days,
        d.case_title || d.filename,
        d.filename,
        d.page_number,
        `${d.confidence_score}%`,
        d.verbatim_source_quote,
      ]
        .map(escapeCsv)
        .join(",");
    });
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `jurisextract-verified-directives-${targetLang}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportJson = () => {
    const payload = filteredDirectives.map((d) => {
      const display =
        targetLang !== "en-IN" && !showOriginal ? translatedMap[d.id] : null;
      return {
        ...d,
        compliance_action: display?.action || d.compliance_action,
        responsible_department: display?.department || d.responsible_department,
        language: showOriginal ? "en-IN" : targetLang,
      };
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `jurisextract-verified-directives-${targetLang}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeLangInfo = LANGUAGE_MAP.get(targetLang);

  return (
    <AppShell
      breadcrumb="Executive Compliance Dashboard"
      rightSlot={
        <div className="flex items-center gap-2">
          {translating && (
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#F38020]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Translating...
            </span>
          )}
          <LanguageSelector
            value={targetLang}
            onChange={setTargetLang}
            disabled={translating}
          />
        </div>
      }
    >
      <div className="mx-auto max-w-[1440px] space-y-5 px-6 py-6">
        {/* Top KPI Strip */}
        <div className="grid grid-cols-1 overflow-hidden rounded-md border border-[#E2E8F0] bg-white sm:grid-cols-2 lg:grid-cols-4">
          <div className="border-b border-[#E2E8F0] p-4 sm:border-r lg:border-b-0">
            <span className="font-mono text-[11px] uppercase tracking-wide text-[#64748B]">
              Verified Directives
            </span>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#0F172A]">
              {directives.length}
            </p>
            <p className="mt-0.5 text-[11px] text-[#059669]">
              Strictly status = &apos;verified&apos;
            </p>
          </div>

          <div className="border-b border-[#E2E8F0] p-4 lg:border-b-0 lg:border-r">
            <span className="font-mono text-[11px] uppercase tracking-wide text-[#64748B]">
              Pending Review Queue
            </span>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#D97706]">
              {pendingQueueCount}
            </p>
            <Link
              href="/review"
              className="mt-0.5 inline-block text-[11px] font-medium text-[#0051C3] hover:underline"
            >
              Open HITL Gateway →
            </Link>
          </div>

          <div className="border-b border-[#E2E8F0] p-4 sm:border-b-0 sm:border-r">
            <span className="font-mono text-[11px] uppercase tracking-wide text-[#64748B]">
              Critical / Imminent Deadlines
            </span>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#0F172A]">
              {criticalCount}
            </p>
            <p className="mt-0.5 text-[11px] text-[#64748B]">
              ≤ 30 days or immediate orders
            </p>
          </div>

          <div className="p-4">
            <span className="font-mono text-[11px] uppercase tracking-wide text-[#64748B]">
              Departments Tracked
            </span>
            <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-[#0F172A]">
              {departments.length}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-[#64748B]">
              Avg. Confidence: {avgConfidence}%
            </p>
          </div>
        </div>

        {/* Translation Banner when non-English */}
        {targetLang !== "en-IN" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#FDBA74] bg-[#FFF7ED] px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-[#0F172A]">
              <span className="font-semibold">
                Active Localization: {activeLangInfo?.name} ({activeLangInfo?.nativeName})
              </span>
              {translationProvider && (
                <span className="rounded border border-[#FDBA74] bg-white px-2 py-0.5 font-mono text-[10px] text-[#C2410C]">
                  {translationProvider}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowOriginal((s) => !s)}
              className="inline-flex items-center gap-1.5 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A] hover:border-[#F38020]"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
              {showOriginal ? "Show Translated" : "Show Original English"}
            </button>
          </div>
        )}

        {/* Department Summary Chips */}
        {departments.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedDept("ALL")}
              className={`rounded border px-2.5 py-1 text-xs font-medium ${
                selectedDept === "ALL"
                  ? "border-[#F38020] bg-[#FFF7ED] text-[#0F172A]"
                  : "border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1]"
              }`}
            >
              All Departments ({directives.length})
            </button>
            {departments.map(([dept, count]) => (
              <button
                key={dept}
                type="button"
                onClick={() => setSelectedDept(dept)}
                className={`rounded border px-2.5 py-1 text-xs font-medium ${
                  selectedDept === dept
                    ? "border-[#F38020] bg-[#FFF7ED] text-[#0F172A]"
                    : "border-[#E2E8F0] bg-white text-[#475569] hover:border-[#CBD5E1]"
                }`}
              >
                {dept}{" "}
                <span className="ml-1 font-mono text-[11px] tabular-nums text-[#64748B]">
                  {count}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Filter & Export Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#E2E8F0] bg-white p-3">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1 max-w-sm">
              <Search
                className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-[#64748B]"
                strokeWidth={1.75}
              />
              <input
                type="text"
                placeholder="Search directives, departments, quotes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded border border-[#E2E8F0] py-1.5 pl-8 pr-3 text-xs text-[#0F172A] outline-none focus:border-[#0051C3]"
              />
            </div>

            <select
              value={selectedActionType}
              onChange={(e) => setSelectedActionType(e.target.value)}
              className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#0051C3]"
            >
              <option value="ALL">All Action Types</option>
              <option value="Compliance">Compliance</option>
              <option value="Appeal Consideration">Appeal Consideration</option>
              <option value="Policy Review">Policy Review</option>
              <option value="Other">Other</option>
            </select>

            <select
              value={selectedCase}
              onChange={(e) => setSelectedCase(e.target.value)}
              className="max-w-[240px] rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#0051C3]"
            >
              <option value="ALL">All Verified Cases</option>
              {caseFiles.map(([cid, label]) => (
                <option key={cid} value={cid}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={filteredDirectives.length === 0}
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:border-[#F38020] disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5 text-[#F38020]" strokeWidth={1.75} />
              Export CSV
            </button>
            <button
              type="button"
              disabled={filteredDirectives.length === 0}
              onClick={exportJson}
              className="inline-flex items-center gap-1.5 rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:border-[#0051C3] disabled:opacity-40"
            >
              <FileJson className="h-3.5 w-3.5 text-[#0051C3]" strokeWidth={1.75} />
              JSON
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#DC2626]">
            {error}
          </div>
        )}

        {/* Dense Cloudflare-style Data Table */}
        <div className="overflow-hidden rounded-md border border-[#E2E8F0] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
                <tr>
                  <th className="px-3.5 py-2.5">Action Type</th>
                  <th className="px-3.5 py-2.5">Compliance Directive</th>
                  <th className="px-3.5 py-2.5">Responsible Department</th>
                  <th className="px-3.5 py-2.5">Timeline / Deadline</th>
                  <th className="px-3.5 py-2.5">Source Case</th>
                  <th className="px-3.5 py-2.5">Page</th>
                  <th className="px-3.5 py-2.5">Confidence</th>
                  <th className="px-3.5 py-2.5 text-right">Trace</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {loading && (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin text-[#F38020]" />
                    </td>
                  </tr>
                )}

                {!loading && filteredDirectives.length === 0 && (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-12 text-center font-mono text-xs text-[#64748B]"
                    >
                      No verified directives match the current filters.
                    </td>
                  </tr>
                )}

                {!loading &&
                  filteredDirectives.map((d) => {
                    const translated =
                      targetLang !== "en-IN" && !showOriginal
                        ? translatedMap[d.id]
                        : null;
                    return (
                      <tr key={d.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-3.5 py-3 align-top">
                          <ActionTypeBadge type={d.action_type} />
                        </td>
                        <td className="max-w-md px-3.5 py-3 align-top font-medium leading-relaxed text-[#0F172A]">
                          {translated?.action || d.compliance_action}
                        </td>
                        <td className="px-3.5 py-3 align-top text-[#334155]">
                          {translated?.department || d.responsible_department}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-3 align-top font-mono text-[11px] text-[#0F172A]">
                          {d.timeline_days}
                        </td>
                        <td className="max-w-[180px] px-3.5 py-3 align-top">
                          <p className="truncate font-medium text-[#0F172A]">
                            {d.case_title || d.filename}
                          </p>
                          <p className="truncate font-mono text-[10px] text-[#64748B]">
                            {d.filename}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-3 align-top font-mono text-[11px] tabular-nums text-[#475569]">
                          P.{String(d.page_number || 1).padStart(2, "0")}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-3 align-top font-mono text-[11px] tabular-nums text-[#059669]">
                          {d.confidence_score}%
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-3 text-right align-top">
                          <button
                            type="button"
                            onClick={() => setInspectedDirective(d)}
                            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] hover:border-[#F38020] hover:text-[#C2410C]"
                          >
                            <Eye className="h-3.5 w-3.5 text-[#F38020]" strokeWidth={1.75} />
                            Trace
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <SourceInspectorDrawer
        directive={inspectedDirective}
        onClose={() => setInspectedDirective(null)}
      />
    </AppShell>
  );
}
