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
import type { ActionItemRecord, ActionType, CaseRecord } from "@/lib/types";

const PdfHighlightViewer = dynamic(
  () => import("@/components/PdfHighlightViewer").then((m) => m.PdfHighlightViewer),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full min-h-[420px] items-center justify-center rounded border border-[#E2E8F0] bg-[#F8FAFC] font-mono text-xs text-[#64748B]">
        Initializing PDF Source Highlight Engine...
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
          throw new Error(data.error || "Failed to load case.");
        }
        if (!active) return;

        const c: CaseRecord = data.case;
        setCaseInfo(c);
        setCaseTitle(c.case_title || c.filename || "");
        setDateOfOrder(c.date_of_order || "");
        setPartiesInvolved(c.parties_involved || "");
        setSummary(c.summary || "");

        const mapped: EditableItem[] = (data.action_items || []).map(
          (row: ActionItemRecord, idx: number) => ({
            localKey: `item-${row.id ?? idx}`,
            action_type: (row.action_type || "Compliance") as ActionType,
            compliance_action: row.compliance_action || "",
            responsible_department: row.responsible_department || "Unspecified",
            timeline_days: row.timeline_days || "Statutory Period",
            confidence_score: Number(row.confidence_score ?? 85),
            verbatim_source_quote: row.verbatim_source_quote || "",
            page_number: Math.max(1, Number(row.page_number ?? 1)),
          }),
        );
        setItems(mapped);
        setSelectedKey(mapped[0]?.localKey ?? null);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load case.");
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

  const updateItem = (
    localKey: string,
    patch: Partial<EditableItem>,
  ) => {
    setItems((prev) =>
      prev.map((item) =>
        item.localKey === localKey ? { ...item, ...patch } : item,
      ),
    );
  };

  const addManualItem = () => {
    const newKey = `manual-${Date.now()}`;
    const next: EditableItem = {
      localKey: newKey,
      action_type: "Compliance",
      compliance_action: "",
      responsible_department: "Unspecified",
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
      router.push(action === "verify" ? "/dashboard" : "/review");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save changes.");
      setSubmitting(false);
    }
  };

  return (
    <AppShell breadcrumb={`HITL Gateway / ${caseInfo?.filename || caseId}`}>
      {loading ? (
        <div className="flex h-[calc(100vh-3.5rem)] items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#F38020]" />
        </div>
      ) : (
        <div className="flex flex-col lg:h-[calc(100vh-3.5rem)] lg:flex-row">
          {/* Left Pane (45%): Source Highlight Engine */}
          <div className="h-[520px] w-full border-b border-[#E2E8F0] p-3 lg:h-full lg:w-[45%] lg:border-b-0 lg:border-r">
            <PdfHighlightViewer
              pdfUrl={`/api/cases/${encodeURIComponent(caseId)}/pdf`}
              targetPage={selectedItem?.page_number || 1}
              verbatimQuote={selectedItem?.verbatim_source_quote || ""}
            />
          </div>

          {/* Right Pane (55%): Nodal Officer Verification Workbench */}
          <div className="flex w-full flex-1 flex-col overflow-hidden bg-[#F8FAFC] lg:w-[55%]">
            {/* Sticky Action Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white px-5 py-3">
              <div className="flex items-center gap-2.5">
                {caseInfo && <CaseStatusBadge status={caseInfo.status} />}
                <span className="font-mono text-[11px] text-[#64748B]">
                  {caseInfo?.ocr_used ? "Visual OCR" : "Digital PDF"}
                  {caseInfo?.chunks_retrieved
                    ? ` · ${caseInfo.chunks_retrieved} RAG chunks`
                    : ""}
                  {caseInfo?.processing_ms ? ` · ${caseInfo.processing_ms}ms` : ""}
                  {caseInfo?.llm_provider ? ` · ${caseInfo.llm_provider}` : ""}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleSubmit("reject")}
                  className="inline-flex items-center gap-1.5 rounded border border-[#FECACA] bg-[#FEF2F2] px-3 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-[#FEE2E2] disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Reject Case
                </button>
                <button
                  type="button"
                  disabled={submitting || items.length === 0}
                  onClick={() => handleSubmit("verify")}
                  className="inline-flex items-center gap-1.5 rounded bg-[#F38020] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#D96B10] disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  )}
                  Verify &amp; Publish to Dashboard
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {error && (
                <div className="flex items-start gap-2 rounded border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#DC2626]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
                  <span>{error}</span>
                </div>
              )}

              {/* Case Metadata Card */}
              <div className="rounded-md border border-[#E2E8F0] bg-white p-4">
                <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Case Metadata (Editable)
                </h2>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-[#475569]">
                      Case Title
                    </label>
                    <input
                      type="text"
                      value={caseTitle}
                      onChange={(e) => setCaseTitle(e.target.value)}
                      className="mt-1 w-full rounded border border-[#E2E8F0] px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#0051C3]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569]">
                      Date of Order
                    </label>
                    <input
                      type="text"
                      value={dateOfOrder}
                      onChange={(e) => setDateOfOrder(e.target.value)}
                      className="mt-1 w-full rounded border border-[#E2E8F0] px-2.5 py-1.5 font-mono text-xs text-[#0F172A] outline-none focus:border-[#0051C3]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569]">
                      Parties Involved
                    </label>
                    <input
                      type="text"
                      value={partiesInvolved}
                      onChange={(e) => setPartiesInvolved(e.target.value)}
                      className="mt-1 w-full rounded border border-[#E2E8F0] px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#0051C3]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-[#475569]">
                      Case Summary
                    </label>
                    <textarea
                      rows={2}
                      value={summary}
                      onChange={(e) => setSummary(e.target.value)}
                      className="mt-1 w-full rounded border border-[#E2E8F0] px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#0051C3]"
                    />
                  </div>
                </div>
              </div>

              {/* Action Items List */}
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    Extracted Action Directives ({items.length})
                  </h2>
                  <p className="text-[11px] text-[#64748B]">
                    Click any directive row to highlight its verbatim quote in the PDF viewer.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addManualItem}
                  className="inline-flex items-center gap-1.5 rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] hover:border-[#F38020]"
                >
                  <Plus className="h-3.5 w-3.5 text-[#F38020]" strokeWidth={1.75} />
                  Add Directive
                </button>
              </div>

              <div className="space-y-3">
                {items.map((item, idx) => {
                  const isSelected = selectedItem?.localKey === item.localKey;
                  return (
                    <div
                      key={item.localKey}
                      onClick={() => setSelectedKey(item.localKey)}
                      className={`rounded-md border bg-white p-4 transition-colors ${
                        isSelected
                          ? "border-[#F38020] ring-1 ring-[#FDBA74]"
                          : "border-[#E2E8F0] hover:border-[#CBD5E1]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-[#64748B]">
                            #{String(idx + 1).padStart(2, "0")}
                          </span>
                          <select
                            value={item.action_type}
                            onChange={(e) =>
                              updateItem(item.localKey, {
                                action_type: e.target.value as ActionType,
                              })
                            }
                            className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-xs font-medium text-[#0F172A] outline-none focus:border-[#0051C3]"
                          >
                            {ACTION_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                          <span className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] text-[#475569]">
                            <Crosshair className="h-3 w-3 text-[#F38020]" strokeWidth={1.75} />
                            P.{String(item.page_number).padStart(2, "0")}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-[#64748B]">
                            {item.confidence_score}% conf.
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeItem(item.localKey);
                          }}
                          aria-label="Remove directive"
                          className="rounded border border-[#E2E8F0] p-1 text-[#64748B] hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                        </button>
                      </div>

                      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-medium text-[#475569]">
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
                            className="mt-1 w-full rounded border border-[#E2E8F0] px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#0051C3]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-[#475569]">
                            Responsible Department
                          </label>
                          <input
                            type="text"
                            value={item.responsible_department}
                            onChange={(e) =>
                              updateItem(item.localKey, {
                                responsible_department: e.target.value,
                              })
                            }
                            className="mt-1 w-full rounded border border-[#E2E8F0] px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#0051C3]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-[#475569]">
                            Timeline / Deadline
                          </label>
                          <input
                            type="text"
                            value={item.timeline_days}
                            onChange={(e) =>
                              updateItem(item.localKey, {
                                timeline_days: e.target.value,
                              })
                            }
                            className="mt-1 w-full rounded border border-[#E2E8F0] px-2.5 py-1.5 font-mono text-xs text-[#0F172A] outline-none focus:border-[#0051C3]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-[#475569]">
                            Source Page #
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
                            className="mt-1 w-full rounded border border-[#E2E8F0] px-2.5 py-1.5 font-mono text-xs tabular-nums text-[#0F172A] outline-none focus:border-[#0051C3]"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-medium text-[#475569]">
                            Verbatim Source Quote (Source Highlight Anchor)
                          </label>
                          <textarea
                            rows={2}
                            value={item.verbatim_source_quote}
                            onChange={(e) =>
                              updateItem(item.localKey, {
                                verbatim_source_quote: e.target.value,
                              })
                            }
                            className="mt-1 w-full rounded border border-[#FDBA74] bg-[#FFF7ED] px-2.5 py-1.5 font-mono text-[11px] text-[#0F172A] outline-none focus:border-[#F38020]"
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
