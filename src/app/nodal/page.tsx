"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckSquare,
  Download,
  Eye,
  FileJson,
  FileUp,
  Loader2,
  RotateCcw,
  Search,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { LanguageSelector } from "@/components/LanguageSelector";
import { SourceInspectorDrawer } from "@/components/SourceInspectorDrawer";
import { ActionTypeBadge, ExecutionStatusBadge } from "@/components/StatusBadge";
import { DEPARTMENTS, getDepartmentById } from "@/lib/departments";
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

export default function NodalDashboardPage() {
  const [directives, setDirectives] = useState<DashboardDirective[]>([]);
  const [pendingQueueCount, setPendingQueueCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedDeptId, setSelectedDeptId] = useState("ALL");
  const [selectedActionType, setSelectedActionType] = useState("ALL");
  const [selectedExecStatus, setSelectedExecStatus] = useState("ALL");
  const [selectedCase, setSelectedCase] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [targetLang, setTargetLang] = useState("en-IN");
  const [showOriginal, setShowOriginal] = useState(false);
  const [translating, setTranslating] = useState(false);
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
        throw new Error(data.error || "Failed to load State Nodal Officer dashboard.");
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

  useEffect(() => {
    if (targetLang === "en-IN" || directives.length === 0) {
      setTranslatedMap({});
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

  const deptMatrix = useMemo(() => {
    const base = DEPARTMENTS.map((dept) => ({
      id: dept.id,
      name: dept.name,
      shortCode: dept.shortCode,
      total: 0,
      pending: 0,
      inProgress: 0,
      complied: 0,
    }));
    const byId = new Map(base.map((entry) => [entry.id, entry]));
    const unassigned = {
      id: "unassigned",
      name: "Other / Unmapped Authorities",
      shortCode: "OTH",
      total: 0,
      pending: 0,
      inProgress: 0,
      complied: 0,
    };

    for (const d of directives) {
      const target = byId.get(d.department_id || "unassigned") ?? unassigned;
      target.total += 1;
      const exec = d.execution_status || "Pending Action";
      if (exec === "Complied") target.complied += 1;
      else if (exec === "In Progress" || exec === "Appeal Initiated") target.inProgress += 1;
      else target.pending += 1;
    }

    return unassigned.total > 0 ? [...base, unassigned] : base;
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
      if (selectedDeptId !== "ALL" && (d.department_id || "unassigned") !== selectedDeptId) {
        return false;
      }
      if (selectedActionType !== "ALL" && d.action_type !== selectedActionType) {
        return false;
      }
      if (
        selectedExecStatus !== "ALL" &&
        (d.execution_status || "Pending Action") !== selectedExecStatus
      ) {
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
          d.department_remarks,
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
    selectedDeptId,
    selectedActionType,
    selectedExecStatus,
    selectedCase,
    searchQuery,
    translatedMap,
  ]);

  const compliedCount = useMemo(
    () => directives.filter((d) => d.execution_status === "Complied").length,
    [directives],
  );

  const complianceRate = useMemo(() => {
    if (directives.length === 0) return 0;
    return Math.round((compliedCount / directives.length) * 100);
  }, [directives.length, compliedCount]);

  const criticalCount = useMemo(
    () =>
      directives.filter(
        (d) => d.execution_status !== "Complied" && isCriticalTimeline(d.timeline_days),
      ).length,
    [directives],
  );

  const exportCsv = () => {
    const headers = [
      "ID",
      "Action Type",
      "Compliance Directive",
      "Responsible Department",
      "Execution Status",
      "Department Remarks",
      "Timeline",
      "Source Case",
      "Filename",
      "Page",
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
        d.execution_status || "Pending Action",
        d.department_remarks || "",
        d.timeline_days,
        d.case_title || d.filename,
        d.filename,
        d.page_number,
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
    a.download = `karnataka-nodal-directives-${targetLang}.csv`;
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
    a.download = `karnataka-nodal-directives-${targetLang}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeLangInfo = LANGUAGE_MAP.get(targetLang);

  return (
    <AppShell
      breadcrumb="State Nodal Officer Dashboard"
      rightSlot={
        <div className="flex items-center gap-2">
          {translating && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0B3D91]">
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
      <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 lg:px-6">
        {/* Nodal Officer Command Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#D0D7DE] bg-white px-5 py-4">
          <div>
            <h1 className="text-lg font-bold text-[#0B3D91] sm:text-xl">
              State Nodal Officer — Judicial Compliance Command Center
            </h1>
            <p className="mt-0.5 text-xs text-[#475569]">
              Department of Law, Justice &amp; Human Rights · Government of Karnataka (Vidhana Soudha, Bengaluru)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/review"
              className="inline-flex items-center gap-1.5 rounded border border-[#0B3D91] bg-white px-3.5 py-2 text-xs font-semibold text-[#0B3D91] hover:bg-[#EFF6FF]"
            >
              <CheckSquare className="h-3.5 w-3.5" strokeWidth={1.75} />
              Scrutiny Queue ({pendingQueueCount})
            </Link>
            <Link
              href="/upload"
              className="inline-flex items-center gap-1.5 rounded bg-[#0B3D91] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#072A66]"
            >
              <FileUp className="h-3.5 w-3.5" strokeWidth={1.75} />
              Upload Court Order
            </Link>
          </div>
        </div>

        {/* Top KPI Strip */}
        <div className="grid grid-cols-1 overflow-hidden rounded-md border border-[#D0D7DE] bg-white sm:grid-cols-2 lg:grid-cols-4">
          <div className="border-b border-[#D0D7DE] p-4 sm:border-r lg:border-b-0">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
              Verified State Directives
            </span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0B3D91]">
              {directives.length}
            </p>
            <p className="mt-0.5 text-[11px] text-[#15803D]">
              Published &amp; routed to Karnataka Depts
            </p>
          </div>

          <div className="border-b border-[#D0D7DE] p-4 lg:border-b-0 lg:border-r">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
              Orders Pending Scrutiny
            </span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#B45309]">
              {pendingQueueCount}
            </p>
            <Link
              href="/review"
              className="mt-0.5 inline-block text-[11px] font-semibold text-[#0B3D91] hover:underline"
            >
              Open Nodal Scrutiny Queue →
            </Link>
          </div>

          <div className="border-b border-[#D0D7DE] p-4 sm:border-b-0 sm:border-r">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
              Imminent Open Deadlines
            </span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#B91C1C]">
              {criticalCount}
            </p>
            <p className="mt-0.5 text-[11px] text-[#475569]">
              Pending orders due ≤ 30 days / immediate
            </p>
          </div>

          <div className="p-4">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
              Departmental Compliance Rate
            </span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#15803D]">
              {complianceRate}%
            </p>
            <p className="mt-0.5 text-[11px] text-[#475569]">
              {compliedCount} of {directives.length} directives complied
            </p>
          </div>
        </div>

        {/* Karnataka Department Compliance Matrix */}
        <div className="rounded-md border border-[#D0D7DE] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#0B3D91]">
                Karnataka State Department Compliance Overview
              </h2>
              <p className="text-[11px] text-[#475569]">
                Select any department card to filter directives routed to that department.
              </p>
            </div>
            {selectedDeptId !== "ALL" && (
              <button
                type="button"
                onClick={() => setSelectedDeptId("ALL")}
                className="rounded border border-[#CBD5E1] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#0B3D91] hover:bg-[#EFF6FF]"
              >
                Show All Departments
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {deptMatrix.map((dept) => {
              const selected = selectedDeptId === dept.id;
              return (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() =>
                    setSelectedDeptId(selected ? "ALL" : dept.id)
                  }
                  className={`rounded border p-3 text-left transition-colors ${
                    selected
                      ? "border-[#0B3D91] bg-[#EFF6FF] ring-1 ring-[#0B3D91]"
                      : "border-[#D0D7DE] bg-[#F8FAFC] hover:border-[#94A3B8] hover:bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold text-[#0B3D91]">
                      {dept.shortCode}
                    </span>
                    <span className="font-mono text-xs font-bold tabular-nums text-[#0F172A]">
                      {dept.total}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs font-semibold text-[#0F172A]">
                    {dept.name}
                  </p>
                  <div className="mt-2 flex items-center gap-2 font-mono text-[10px] text-[#475569]">
                    <span className="text-[#B45309]">{dept.pending} Pend</span>
                    <span>·</span>
                    <span className="text-[#0B3D91]">{dept.inProgress} Prog</span>
                    <span>·</span>
                    <span className="text-[#15803D]">{dept.complied} Comp</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Translation Banner */}
        {targetLang !== "en-IN" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-xs">
            <span className="font-semibold text-[#0F172A]">
              Active Display Language: {activeLangInfo?.name} ({activeLangInfo?.nativeName})
            </span>
            <button
              type="button"
              onClick={() => setShowOriginal((s) => !s)}
              className="inline-flex items-center gap-1.5 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F172A] hover:border-[#0B3D91]"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
              {showOriginal ? "Show Translated" : "Show Original English"}
            </button>
          </div>
        )}

        {/* Filter & Export Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#D0D7DE] bg-white p-3">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] max-w-sm flex-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-[#64748B]"
                strokeWidth={1.75}
              />
              <input
                type="text"
                placeholder="Search directives, remarks, cases, quotes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded border border-[#D0D7DE] py-1.5 pl-8 pr-3 text-xs text-[#0F172A] outline-none focus:border-[#0B3D91]"
              />
            </div>

            <select
              value={selectedExecStatus}
              onChange={(e) => setSelectedExecStatus(e.target.value)}
              className="rounded border border-[#D0D7DE] bg-[#F8FAFC] px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#0B3D91]"
            >
              <option value="ALL">All Execution Statuses</option>
              <option value="Pending Action">Pending Action</option>
              <option value="In Progress">In Progress</option>
              <option value="Complied">Complied</option>
              <option value="Appeal Initiated">Appeal Initiated</option>
            </select>

            <select
              value={selectedActionType}
              onChange={(e) => setSelectedActionType(e.target.value)}
              className="rounded border border-[#D0D7DE] bg-[#F8FAFC] px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#0B3D91]"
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
              className="max-w-[220px] rounded border border-[#D0D7DE] bg-[#F8FAFC] px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#0B3D91]"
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
              className="inline-flex items-center gap-1.5 rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:border-[#0B3D91] disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5 text-[#0B3D91]" strokeWidth={1.75} />
              Export CSV
            </button>
            <button
              type="button"
              disabled={filteredDirectives.length === 0}
              onClick={exportJson}
              className="inline-flex items-center gap-1.5 rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:border-[#0B3D91] disabled:opacity-40"
            >
              <FileJson className="h-3.5 w-3.5 text-[#0B3D91]" strokeWidth={1.75} />
              JSON
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        {/* Master Directive Register */}
        <div className="overflow-hidden rounded-md border border-[#D0D7DE] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[#D0D7DE] bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-wide text-[#334155]">
                <tr>
                  <th className="px-3.5 py-2.5">Type</th>
                  <th className="px-3.5 py-2.5">Compliance Directive</th>
                  <th className="px-3.5 py-2.5">Assigned Department</th>
                  <th className="px-3.5 py-2.5">Dept. Action Status</th>
                  <th className="px-3.5 py-2.5">Timeline</th>
                  <th className="px-3.5 py-2.5">Source Case</th>
                  <th className="px-3.5 py-2.5 text-right">Order PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {loading && (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin text-[#0B3D91]" />
                    </td>
                  </tr>
                )}

                {!loading && filteredDirectives.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-12 text-center text-xs text-[#64748B]"
                    >
                      No verified directives match the selected filters.
                    </td>
                  </tr>
                )}

                {!loading &&
                  filteredDirectives.map((d) => {
                    const translated =
                      targetLang !== "en-IN" && !showOriginal
                        ? translatedMap[d.id]
                        : null;
                    const deptCfg = getDepartmentById(d.department_id);
                    return (
                      <tr key={d.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-3.5 py-3 align-top">
                          <ActionTypeBadge type={d.action_type} />
                        </td>
                        <td className="max-w-md px-3.5 py-3 align-top font-medium leading-relaxed text-[#0F172A]">
                          {translated?.action || d.compliance_action}
                        </td>
                        <td className="px-3.5 py-3 align-top">
                          <p className="font-semibold text-[#0F172A]">
                            {translated?.department ||
                              deptCfg?.name ||
                              d.responsible_department}
                          </p>
                          {deptCfg && (
                            <span className="font-mono text-[10px] text-[#64748B]">
                              [{deptCfg.shortCode}]
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-3 align-top">
                          <ExecutionStatusBadge status={d.execution_status} />
                          {d.department_remarks && (
                            <p className="mt-1 max-w-[200px] truncate text-[11px] text-[#475569]">
                              {d.department_remarks}
                            </p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-3 align-top font-mono text-[11px] text-[#0F172A]">
                          {d.timeline_days}
                        </td>
                        <td className="max-w-[180px] px-3.5 py-3 align-top">
                          <p className="truncate font-medium text-[#0F172A]">
                            {d.case_title || d.filename}
                          </p>
                          <p className="truncate font-mono text-[10px] text-[#64748B]">
                            Page {String(d.page_number || 1).padStart(2, "0")}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-3 text-right align-top">
                          <button
                            type="button"
                            onClick={() => setInspectedDirective(d)}
                            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0B3D91] hover:border-[#0B3D91] hover:bg-[#EFF6FF]"
                          >
                            <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                            View Order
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
