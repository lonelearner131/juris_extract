"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FileJson,
  Loader2,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { LanguageSelector } from "@/components/LanguageSelector";
import { SourceInspectorDrawer } from "@/components/SourceInspectorDrawer";
import { ActionTypeBadge, ExecutionStatusBadge } from "@/components/StatusBadge";
import { LANGUAGE_MAP } from "@/lib/languages";
import type { DashboardDirective, ExecutionStatus, SessionUser } from "@/lib/types";

const EXECUTION_STATUS_OPTIONS: ExecutionStatus[] = [
  "Pending Action",
  "In Progress",
  "Complied",
  "Appeal Initiated",
];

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

export default function DepartmentDashboardPage() {
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [directives, setDirectives] = useState<DashboardDirective[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [selectedActionType, setSelectedActionType] = useState("ALL");
  const [selectedExecStatus, setSelectedExecStatus] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const [targetLang, setTargetLang] = useState("en-IN");
  const [showOriginal, setShowOriginal] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translatedMap, setTranslatedMap] = useState<
    Record<number, { action: string; department: string }>
  >({});

  const [inspectedDirective, setInspectedDirective] =
    useState<DashboardDirective | null>(null);

  const [editingDirective, setEditingDirective] =
    useState<DashboardDirective | null>(null);
  const [editStatus, setEditStatus] = useState<ExecutionStatus>("Pending Action");
  const [editRemarks, setEditRemarks] = useState("");
  const [savingUpdate, setSavingUpdate] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sessionRes, dataRes] = await Promise.all([
        fetch("/api/auth/session", { cache: "no-store" }),
        fetch("/api/dashboard-data", { cache: "no-store" }),
      ]);
      const sessionJson = await sessionRes.json();
      if (sessionJson?.user) {
        setSessionUser(sessionJson.user);
      }

      const dataJson = await dataRes.json();
      if (!dataRes.ok || dataJson.status === "error") {
        throw new Error(dataJson.error || "Failed to load department directives.");
      }
      setDirectives(dataJson.data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load department portal.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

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

  const filteredDirectives = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return directives.filter((d) => {
      if (selectedActionType !== "ALL" && d.action_type !== selectedActionType) {
        return false;
      }
      if (
        selectedExecStatus !== "ALL" &&
        (d.execution_status || "Pending Action") !== selectedExecStatus
      ) {
        return false;
      }
      if (q) {
        const translated = translatedMap[d.id];
        const haystack = [
          d.compliance_action,
          d.case_title,
          d.filename,
          d.verbatim_source_quote,
          d.department_remarks,
          translated?.action,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [directives, selectedActionType, selectedExecStatus, searchQuery, translatedMap]);

  const stats = useMemo(() => {
    let pending = 0;
    let inProgress = 0;
    let complied = 0;
    let critical = 0;
    for (const d of directives) {
      const exec = d.execution_status || "Pending Action";
      if (exec === "Complied") complied += 1;
      else if (exec === "In Progress" || exec === "Appeal Initiated") inProgress += 1;
      else pending += 1;

      if (exec !== "Complied" && isCriticalTimeline(d.timeline_days)) {
        critical += 1;
      }
    }
    return { pending, inProgress, complied, critical };
  }, [directives]);

  const openUpdateModal = (d: DashboardDirective) => {
    setEditingDirective(d);
    setEditStatus((d.execution_status as ExecutionStatus) || "Pending Action");
    setEditRemarks(d.department_remarks || "");
    setStatusNotice(null);
  };

  const handleSaveCompliance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDirective) return;
    setSavingUpdate(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/directives/${encodeURIComponent(String(editingDirective.id))}/compliance`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            execution_status: editStatus,
            department_remarks: editRemarks,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok || data.status === "error") {
        throw new Error(data.error || "Failed to update compliance status.");
      }
      setDirectives((prev) =>
        prev.map((item) =>
          item.id === editingDirective.id
            ? {
                ...item,
                execution_status: data.directive.execution_status,
                department_remarks: data.directive.department_remarks,
                compliance_updated_at: data.directive.compliance_updated_at,
              }
            : item,
        ),
      );
      setStatusNotice(
        `Directive #${editingDirective.id} updated to "${data.directive.execution_status}" and synced with State Nodal Officer.`,
      );
      setEditingDirective(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save compliance update.");
    } finally {
      setSavingUpdate(false);
    }
  };

  const exportCsv = () => {
    const headers = [
      "ID",
      "Action Type",
      "Compliance Directive",
      "Execution Status",
      "Department Remarks",
      "Timeline",
      "Source Case",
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
        d.execution_status || "Pending Action",
        d.department_remarks || "",
        d.timeline_days,
        d.case_title || d.filename,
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
    a.download = `karnataka-${sessionUser?.departmentId || "dept"}-directives.csv`;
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
        language: showOriginal ? "en-IN" : targetLang,
      };
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `karnataka-${sessionUser?.departmentId || "dept"}-directives.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeLangInfo = LANGUAGE_MAP.get(targetLang);

  return (
    <AppShell
      breadcrumb={`${sessionUser?.departmentName || "Department"} Compliance Dashboard`}
      initialUser={sessionUser}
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
        {/* Department Masthead Card */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-[#D0D7DE] bg-white px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-[#BFDBFE] bg-[#EFF6FF] text-[#0B3D91]">
              <Building2 className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-[#0B3D91] sm:text-xl">
                  {sessionUser?.departmentName || "Department"} — Compliance Desk
                </h1>
                {sessionUser?.departmentShortCode && (
                  <span className="rounded border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 font-mono text-[10px] font-bold text-[#0B3D91]">
                    {sessionUser.departmentShortCode}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[#475569]">
                {sessionUser
                  ? `${sessionUser.displayName} · ${sessionUser.designation}`
                  : "Government of Karnataka Secretariat Department"}
              </p>
            </div>
          </div>
          <div className="text-right text-xs text-[#475569]">
            <span className="inline-flex items-center gap-1.5 rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#15803D]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Nodal-Verified Directives Only
            </span>
          </div>
        </div>

        {/* Department KPI Strip */}
        <div className="grid grid-cols-1 overflow-hidden rounded-md border border-[#D0D7DE] bg-white sm:grid-cols-2 lg:grid-cols-4">
          <div className="border-b border-[#D0D7DE] p-4 sm:border-r lg:border-b-0">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
              Assigned Directives
            </span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0B3D91]">
              {directives.length}
            </p>
            <p className="mt-0.5 text-[11px] text-[#475569]">
              Routed to your department
            </p>
          </div>

          <div className="border-b border-[#D0D7DE] p-4 lg:border-b-0 lg:border-r">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
              Pending Action
            </span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#B45309]">
              {stats.pending}
            </p>
            <p className="mt-0.5 text-[11px] text-[#475569]">
              Awaiting departmental initiation
            </p>
          </div>

          <div className="border-b border-[#D0D7DE] p-4 sm:border-b-0 sm:border-r">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
              In Progress / Appeal
            </span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0B3D91]">
              {stats.inProgress}
            </p>
            <p className="mt-0.5 text-[11px] text-[#B91C1C]">
              {stats.critical} imminent open deadline(s)
            </p>
          </div>

          <div className="p-4">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
              Complied / Reported
            </span>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#15803D]">
              {stats.complied}
            </p>
            <p className="mt-0.5 text-[11px] text-[#15803D]">
              Synced with State Nodal Officer
            </p>
          </div>
        </div>

        {statusNotice && (
          <div className="flex items-center justify-between rounded-md border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-2.5 text-xs text-[#065F46]">
            <span className="font-medium">{statusNotice}</span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-[#065F46] hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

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
                placeholder="Search department directives, case title, remarks..."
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
              {EXECUTION_STATUS_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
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

        {/* Department Directive Register */}
        <div className="overflow-hidden rounded-md border border-[#D0D7DE] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[#D0D7DE] bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-wide text-[#334155]">
                <tr>
                  <th className="px-3.5 py-2.5">Type</th>
                  <th className="px-3.5 py-2.5">Compliance Directive</th>
                  <th className="px-3.5 py-2.5">Timeline</th>
                  <th className="px-3.5 py-2.5">Source Case</th>
                  <th className="px-3.5 py-2.5">Compliance Status &amp; Remarks</th>
                  <th className="px-3.5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {loading && (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin text-[#0B3D91]" />
                    </td>
                  </tr>
                )}

                {!loading && filteredDirectives.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-12 text-center text-xs text-[#64748B]"
                    >
                      No verified directives are currently assigned to{" "}
                      <strong>{sessionUser?.departmentName || "your department"}</strong>.
                    </td>
                  </tr>
                )}

                {!loading &&
                  filteredDirectives.map((d) => {
                    const translated =
                      targetLang !== "en-IN" && !showOriginal
                        ? translatedMap[d.id]
                        : null;
                    const urgent =
                      d.execution_status !== "Complied" &&
                      isCriticalTimeline(d.timeline_days);
                    return (
                      <tr key={d.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-3.5 py-3 align-top">
                          <ActionTypeBadge type={d.action_type} />
                        </td>
                        <td className="max-w-md px-3.5 py-3 align-top font-medium leading-relaxed text-[#0F172A]">
                          {translated?.action || d.compliance_action}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-3 align-top font-mono text-[11px]">
                          <span
                            className={
                              urgent
                                ? "rounded bg-[#FEF2F2] px-1.5 py-0.5 font-semibold text-[#B91C1C]"
                                : "text-[#0F172A]"
                            }
                          >
                            {d.timeline_days}
                          </span>
                        </td>
                        <td className="max-w-[200px] px-3.5 py-3 align-top">
                          <p className="truncate font-medium text-[#0F172A]">
                            {d.case_title || d.filename}
                          </p>
                          <p className="truncate font-mono text-[10px] text-[#64748B]">
                            Page {String(d.page_number || 1).padStart(2, "0")}
                          </p>
                        </td>
                        <td className="max-w-[240px] px-3.5 py-3 align-top">
                          <ExecutionStatusBadge status={d.execution_status} />
                          {d.department_remarks && (
                            <p className="mt-1 text-[11px] leading-snug text-[#475569]">
                              {d.department_remarks}
                            </p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-3 text-right align-top">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openUpdateModal(d)}
                              className="inline-flex items-center gap-1 rounded bg-[#0B3D91] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#072A66]"
                            >
                              <ClipboardCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                              Update Status
                            </button>
                            <button
                              type="button"
                              onClick={() => setInspectedDirective(d)}
                              className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0B3D91] hover:border-[#0B3D91]"
                            >
                              <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                              View Order
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Compliance Update Modal */}
      {editingDirective && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-[#0F172A]/40"
            onClick={() => !savingUpdate && setEditingDirective(null)}
          />
          <div className="relative z-10 w-full max-w-lg overflow-hidden rounded-md border border-[#D0D7DE] bg-white shadow-xl">
            <div className="gov-kar-ribbon" />
            <div className="flex items-center justify-between border-b border-[#D0D7DE] bg-[#F8FAFC] px-5 py-3.5">
              <div>
                <h2 className="text-sm font-bold text-[#0B3D91]">
                  Update Departmental Compliance Status
                </h2>
                <p className="text-[11px] text-[#475569]">
                  {editingDirective.case_title || editingDirective.filename} · Directive #{editingDirective.id}
                </p>
              </div>
              <button
                type="button"
                disabled={savingUpdate}
                onClick={() => setEditingDirective(null)}
                className="rounded border border-[#D0D7DE] bg-white p-1 text-[#475569]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCompliance} className="space-y-4 p-5">
              <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#0F172A]">
                {editingDirective.compliance_action}
              </div>

              <div>
                <label
                  htmlFor="exec-status-select"
                  className="block text-xs font-semibold text-[#334155]"
                >
                  Compliance Execution Status
                </label>
                <select
                  id="exec-status-select"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as ExecutionStatus)}
                  className="mt-1 w-full rounded border border-[#D0D7DE] bg-white px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#0B3D91]"
                >
                  {EXECUTION_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="dept-remarks-input"
                  className="block text-xs font-semibold text-[#334155]"
                >
                  Official Action Remarks / G.O. / File Reference Number
                </label>
                <textarea
                  id="dept-remarks-input"
                  rows={3}
                  value={editRemarks}
                  onChange={(e) => setEditRemarks(e.target.value)}
                  placeholder="e.g., G.O. No. RD 45 LGP 2026 issued; compliance affidavit filed before Hon'ble High Court of Karnataka."
                  className="mt-1 w-full rounded border border-[#D0D7DE] px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#0B3D91]"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-[#E2E8F0] pt-3">
                <button
                  type="button"
                  disabled={savingUpdate}
                  onClick={() => setEditingDirective(null)}
                  className="rounded border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingUpdate}
                  className="inline-flex items-center gap-1.5 rounded bg-[#0B3D91] px-4 py-2 text-xs font-semibold text-white hover:bg-[#072A66] disabled:opacity-60"
                >
                  {savingUpdate && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save &amp; Sync with Nodal Officer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <SourceInspectorDrawer
        directive={inspectedDirective}
        onClose={() => setInspectedDirective(null)}
      />
    </AppShell>
  );
}
