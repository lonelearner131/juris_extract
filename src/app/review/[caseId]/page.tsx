"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Crosshair,
  Loader2,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { CaseStatusBadge } from "@/components/StatusBadge";
import { DEPARTMENTS, getDepartmentById, resolveDepartmentId } from "@/lib/departments";
import type { ActionItemRecord, ActionType, CaseRecord } from "@/lib/types";

const PdfHighlightViewer = dynamic(
  () => import("@/components/PdfHighlightViewer").then((m) => m.PdfHighlightViewer),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full min-h-[420px] items-center justify-center rounded border border-[#D0D7DE] bg-[#F4F6F9] text-xs text-[#64748B]">
        Loading Certified Court Order Document...
      </div>
    ),
  },
);

const ACTION_TYPES: ActionType[] = [
  "Compliance",
  "Appeal Consideration",
  "Policy Review",
  "Other",
];

interface EditableItem {
  localKey: string;
  action_type: ActionType;
  compliance_action: string;
  responsible_department: string;
  department_id: string;
  timeline_days: string;
  confidence_score: number;
  verbatim_source_quote: string;
  page_number: number;
}

export default function CaseVerificationGatewayPage() {
  const params = useParams<{ caseId: string }>();
  const router = useRouter();
  const caseId = params.caseId;

  const [caseInfo, setCaseInfo] = useState<CaseRecord | null>(null);
  const [caseTitle, setCaseTitle] = useState("");
  const [dateOfOrder, setDateOfOrder] = useState("");
  const [partiesInvolved, setPartiesInvolved] = useState("");
  const [summary, setSummary] = useState("");

  const [items, setItems] = useState<EditableItem[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function fetchCase() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/cases/${encodeURIComponent(caseId)}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok || data.status === "error") {
          throw new Error(data.error || "Failed to load court order.");
        }
        if (!active) return;

        const c: CaseRecord = data.case;
        setCaseInfo(c);
        setCaseTitle(c.case_title || c.filename || "");
        setDateOfOrder(c.date_of_order || "");
        setPartiesInvolved(c.parties_involved || "");
        setSummary(c.summary || "");

        const mapped: EditableItem[] = (data.action_items || []).map(
          (row: ActionItemRecord, idx: number) => {
            const deptId =
              row.department_id && row.department_id !== "unassigned"
                ? row.department_id
                : resolveDepartmentId(row.responsible_department);
            return {
              localKey: `item-${row.id ?? idx}`,
              action_type: (row.action_type || "Compliance") as ActionType,
              compliance_action: row.compliance_action || "",
              responsible_department: row.responsible_department || "Unspecified",
              department_id: deptId,
              timeline_days: row.timeline_days || "Statutory Period",
              confidence_score: Number(row.confidence_score ?? 85),
              verbatim_source_quote: row.verbatim_source_quote || "",
              page_number: Math.max(1, Number(row.page_number ?? 1)),
            };
          },
        );
        setItems(mapped);
        setSelectedKey(mapped[0]?.localKey ?? null);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load order.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchCase();
    return () => {
      active = false;
    };
  }, [caseId]);

  const selectedItem =
    items.find((i) => i.localKey === selectedKey) ?? items[0] ?? null;

  const updateItem = (localKey: string, patch: Partial<EditableItem>) => {
    setItems((prev) =>
      prev.map((item) =>
        item.localKey === localKey ? { ...item, ...patch } : item,
      ),
    );
  };

  const addManualItem = () => {
    const newKey = `manual-${Date.now()}`;
    const firstDept = DEPARTMENTS[0];
    const next: EditableItem = {
      localKey: newKey,
      action_type: "Compliance",
      compliance_action: "",
      responsible_department: firstDept?.name || "Unspecified",
      department_id: firstDept?.id || "unassigned",
      timeline_days: "30 days",
      confidence_score: 100,
      verbatim_source_quote: "",
      page_number: selectedItem?.page_number || 1,
    };
    setItems((prev) => [...prev, next]);
    setSelectedKey(newKey);
  };

  const removeItem = (localKey: string) => {
    setItems((prev) => prev.filter((item) => item.localKey !== localKey));
  };

  const handleSubmit = async (action: "verify" | "reject") => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/verify-case/${encodeURIComponent(caseId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          metadata: {
            case_title: caseTitle,
            date_of_order: dateOfOrder,
            parties_involved: partiesInvolved,
            summary,
          },
          final_items:
            action === "verify"
              ? items.map((i) => ({
                  action_type: i.action_type,
                  compliance_action: i.compliance_action,
                  responsible_department: i.responsible_department,
                  department_id: i.department_id,
                  timeline_days: i.timeline_days,
                  confidence_score: i.confidence_score,
                  verbatim_source_quote: i.verbatim_source_quote,
                  page_number: i.page_number,
                }))
              : [],
        }),
      });
      const data = await res.json();
      if (!res.ok || data.status === "error") {
        throw new Error(data.error || "Failed to save verification.");
      }
      router.push(action === "verify" ? "/nodal" : "/review");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save changes.");
      setSubmitting(false);
    }
  };

  return (
    <AppShell breadcrumb={`Nodal Scrutiny / ${caseInfo?.filename || caseId}`}>
      {loading ? (
        <div className="flex h-[calc(100vh-12rem)] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#0B3D91]" />
        </div>
      ) : (
        <div className="mx-auto flex max-w-[1440px] flex-col lg:h-[calc(100vh-10rem)] lg:flex-row">
          {/* Left Pane (45%): Certified PDF Source Viewer */}
          <div className="h-[520px] w-full border-b border-[#D0D7DE] bg-white p-3 lg:h-full lg:w-[45%] lg:border-b-0 lg:border-r">
            <PdfHighlightViewer
              pdfUrl={`/api/cases/${encodeURIComponent(caseId)}/pdf`}
              targetPage={selectedItem?.page_number || 1}
              verbatimQuote={selectedItem?.verbatim_source_quote || ""}
            />
          </div>

          {/* Right Pane (55%): State Nodal Officer Verification Workbench */}
          <div className="flex w-full flex-1 flex-col overflow-hidden bg-[#F4F6F9] lg:w-[55%]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D0D7DE] bg-white px-5 py-3">
              <div className="flex items-center gap-2.5">
                {caseInfo && <CaseStatusBadge status={caseInfo.status} />}
                <span className="text-xs font-medium text-[#475569]">
                  {caseInfo?.ocr_used ? "Scanned Order Copy" : "Digital Order PDF"}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleSubmit("reject")}
                  className="inline-flex items-center gap-1.5 rounded border border-[#FECACA] bg-[#FEF2F2] px-3 py-1.5 text-xs font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Reject Order
                </button>
                <button
                  type="button"
                  disabled={submitting || items.length === 0}
                  onClick={() => handleSubmit("verify")}
                  className="inline-flex items-center gap-1.5 rounded bg-[#15803D] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  )}
                  Verify &amp; Dispatch to Departments
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {error && (
                <div className="flex items-start gap-2 rounded border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#B91C1C]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                  <span>{error}</span>
                </div>
              )}

              {/* Case Metadata Card */}
              <div className="rounded-md border border-[#D0D7DE] bg-white p-4">
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#0B3D91]">
                  Case Particulars (Editable)
                </h2>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-[#334155]">
                      Case Title / Writ Petition Number
                    </label>
                    <input
                      type="text"
                      value={caseTitle}
                      onChange={(e) => setCaseTitle(e.target.value)}
                      className="mt-1 w-full rounded border border-[#D0D7DE] px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#0B3D91]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#334155]">
                      Date of Order
                    </label>
                    <input
                      type="text"
                      value={dateOfOrder}
                      onChange={(e) => setDateOfOrder(e.target.value)}
                      className="mt-1 w-full rounded border border-[#D0D7DE] px-2.5 py-1.5 font-mono text-xs text-[#0F172A] outline-none focus:border-[#0B3D91]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#334155]">
                      Parties Involved
                    </label>
                    <input
                      type="text"
                      value={partiesInvolved}
                      onChange={(e) => setPartiesInvolved(e.target.value)}
                      className="mt-1 w-full rounded border border-[#D0D7DE] px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#0B3D91]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-[#334155]">
                      Order Summary
                    </label>
                    <textarea
                      rows={2}
                      value={summary}
                      onChange={(e) => setSummary(e.target.value)}
                      className="mt-1 w-full rounded border border-[#D0D7DE] px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#0B3D91]"
                    />
                  </div>
                </div>
              </div>

              {/* Directives List */}
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-[#0F172A]">
                    Court Directives &amp; Department Routing ({items.length})
                  </h2>
                  <p className="text-[11px] text-[#475569]">
                    Click any directive card to highlight its exact extract inside the PDF viewer.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addManualItem}
                  className="inline-flex items-center gap-1.5 rounded border border-[#0B3D91] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0B3D91] hover:bg-[#EFF6FF]"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Add Directive
                </button>
              </div>

              <div className="space-y-3">
                {items.map((item, idx) => {
                  const isSelected = selectedItem?.localKey === item.localKey;
                  const mappedDept = getDepartmentById(item.department_id);
                  return (
                    <div
                      key={item.localKey}
                      onClick={() => setSelectedKey(item.localKey)}
                      className={`rounded-md border bg-white p-4 transition-colors ${
                        isSelected
                          ? "border-[#0B3D91] ring-1 ring-[#0B3D91]"
                          : "border-[#D0D7DE] hover:border-[#94A3B8]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-bold text-[#0B3D91]">
                            #{String(idx + 1).padStart(2, "0")}
                          </span>
                          <select
                            value={item.action_type}
                            onChange={(e) =>
                              updateItem(item.localKey, {
                                action_type: e.target.value as ActionType,
                              })
                            }
                            className="rounded border border-[#D0D7DE] bg-[#F8FAFC] px-2 py-1 text-xs font-semibold text-[#0F172A] outline-none focus:border-[#0B3D91]"
                          >
                            {ACTION_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                          <span className="inline-flex items-center gap-1 rounded border border-[#D0D7DE] bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] text-[#334155]">
                            <Crosshair className="h-3 w-3 text-[#0B3D91]" strokeWidth={1.75} />
                            Page {String(item.page_number).padStart(2, "0")}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeItem(item.localKey);
                          }}
                          aria-label="Remove directive"
                          className="rounded border border-[#E2E8F0] p-1 text-[#64748B] hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>

                      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-semibold text-[#334155]">
                            Compliance Action
                          </label>
                          <textarea
                            rows={2}
                            value={item.compliance_action}
                            onChange={(e) =>
                              updateItem(item.localKey, {
                                compliance_action: e.target.value,
                              })
                            }
                            className="mt-1 w-full rounded border border-[#D0D7DE] px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#0B3D91]"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-[#334155]">
                            Route to Karnataka Department Dashboard
                          </label>
                          <select
                            value={mappedDept ? mappedDept.id : "unassigned"}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              const found = getDepartmentById(nextId);
                              updateItem(item.localKey, {
                                department_id: nextId,
                                responsible_department: found
                                  ? found.name
                                  : item.responsible_department,
                              });
                            }}
                            className="mt-1 w-full rounded border border-[#D0D7DE] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#0B3D91]"
                          >
                            {DEPARTMENTS.map((dept) => (
                              <option key={dept.id} value={dept.id}>
                                {dept.name} ({dept.shortCode})
                              </option>
                            ))}
                            <option value="unassigned">
                              Other / Unmapped Authority ({item.responsible_department})
                            </option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-[#334155]">
                            Department Label in Order
                          </label>
                          <input
                            type="text"
                            value={item.responsible_department}
                            onChange={(e) =>
                              updateItem(item.localKey, {
                                responsible_department: e.target.value,
                              })
                            }
                            className="mt-1 w-full rounded border border-[#D0D7DE] px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#0B3D91]"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-[#334155]">
                            Timeline / Statutory Deadline
                          </label>
                          <input
                            type="text"
                            value={item.timeline_days}
                            onChange={(e) =>
                              updateItem(item.localKey, {
                                timeline_days: e.target.value,
                              })
                            }
                            className="mt-1 w-full rounded border border-[#D0D7DE] px-2.5 py-1.5 font-mono text-xs text-[#0F172A] outline-none focus:border-[#0B3D91]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-[#334155]">
                            Order Page #
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={item.page_number}
                            onChange={(e) =>
                              updateItem(item.localKey, {
                                page_number: Math.max(1, parseInt(e.target.value, 10) || 1),
                              })
                            }
                            className="mt-1 w-full rounded border border-[#D0D7DE] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#0F172A] outline-none focus:border-[#0B3D91]"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-semibold text-[#334155]">
                            Exact Order Extract (PDF Highlight Anchor)
                          </label>
                          <textarea
                            rows={2}
                            value={item.verbatim_source_quote}
                            onChange={(e) =>
                              updateItem(item.localKey, {
                                verbatim_source_quote: e.target.value,
                              })
                            }
                            className="mt-1 w-full rounded border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 font-mono text-[11px] text-[#0F172A] outline-none focus:border-[#D97706]"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
