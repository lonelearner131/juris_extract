"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Database,
  FileSearch,
  FileUp,
  Globe2,
  Layers,
  ShieldCheck,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";

const PIPELINE_STAGES = [
  {
    id: "ingest",
    step: "01",
    title: "PDF Ingestion",
    engine: "PyMuPDF / unpdf",
    summary:
      "Validates uploaded court orders, prevents filename collisions with UUID storage keys, and extracts selectable digital text page-by-page.",
    guarantee: "Exact 1-indexed page_number preserved on every extracted page.",
  },
  {
    id: "ocr",
    step: "02",
    title: "Hybrid Visual OCR",
    engine: "Tesseract / Gemini Vision",
    summary:
      "Automatically detects image-only or scanned pages (<50 digital chars) and triggers 2x DPI Tesseract OCR or serverless Gemini Vision PDF transcription.",
    guarantee: "Seamless fallback without manual pre-processing.",
  },
  {
    id: "rag",
    step: "03",
    title: "Multi-Query RAG",
    engine: "ChromaDB / TF-IDF (200w)",
    summary:
      "Splits pages into 200-word overlapping chunks (30-word overlap) and runs 3 targeted semantic searches for orders, timelines, and nodal departments.",
    guarantee: "Deduplicated [Page N] context blocks minimize token noise.",
  },
  {
    id: "llm",
    step: "04",
    title: "Structured LLM",
    engine: "Gemini Primary / Groq Fallback",
    summary:
      "Enforces strict JSON schema extraction for case metadata, categorized action items, confidence scores (0–100), and word-for-word verbatim quotes.",
    guarantee: "Strict schema validation + automatic provider failover.",
  },
  {
    id: "hitl",
    step: "05",
    title: "HITL Gateway",
    engine: "Split-Pane Source Audit",
    summary:
      "Queues all extractions as pending_review in PostgreSQL. Nodal officers verify quotes against the embedded PDF Source Highlight Engine before publishing.",
    guarantee: "0% unverified data leakage onto executive dashboards.",
  },
  {
    id: "dash",
    step: "06",
    title: "Verified Dashboard",
    engine: "22 Scheduled Languages",
    summary:
      "Publishes verified directives by department and timeline, with cached Sarvam AI + Gemini translations across all 22 Scheduled Indian Languages.",
    guarantee: "Strictly queries WHERE status = 'verified'.",
  },
];

const CAPABILITIES = [
  {
    icon: FileSearch,
    title: "Zero-Hallucination Verbatim Traceability",
    metric: "P.01–P.NN",
    body: "Every extracted compliance directive binds to a verbatim_source_quote and page_number, highlighted directly over the original PDF canvas in amber-orange.",
  },
  {
    icon: ShieldCheck,
    title: "0% Unverified Data Leakage",
    metric: "HITL GATE",
    body: "AI outputs enter PostgreSQL strictly as pending_review. Nothing reaches the Executive Dashboard until a Nodal Officer explicitly verifies or edits and publishes.",
  },
  {
    icon: Globe2,
    title: "All 22 Scheduled Indian Languages",
    metric: "22 + EN",
    body: "Translate verified directives and departments live via Sarvam AI (sarvam-translate:v1) with automatic Gemini fallback and PostgreSQL caching.",
  },
  {
    icon: Layers,
    title: "Dual-Mode Vercel Architecture",
    metric: "HYBRID",
    body: "Run standalone on Vercel serverless (unpdf + TF-IDF + Gemini + Postgres) or connect BACKEND_API_URL to the FastAPI + PyMuPDF + ChromaDB container.",
  },
];

export default function HomePage() {
  const [activeStageId, setActiveStageId] = useState<string>("llm");
  const activeStage =
    PIPELINE_STAGES.find((s) => s.id === activeStageId) ?? PIPELINE_STAGES[0];

  return (
    <AppShell breadcrumb="System Architecture & Overview">
      {/* Hero */}
      <section className="cf-arch-grid border-b border-[#E2E8F0] bg-white px-6 py-12 lg:px-10 lg:py-16">
        <div className="mx-auto max-w-6xl">
          <div className="inline-flex items-center gap-2 rounded border border-[#FDBA74] bg-[#FFF7ED] px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#C2410C]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#F38020]" />
            Judicial Directive Extraction &amp; Compliance Framework
          </div>

          <h1 className="mt-4 max-w-4xl text-3xl font-semibold tracking-tight text-[#0F172A] sm:text-4xl">
            Deterministic extraction. Verbatim traceability. Zero unverified leakage.
          </h1>

          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#475569] sm:text-base">
            JurisExtract ingests digital and scanned Indian court judgments, retrieves
            directive-dense passages via multi-query RAG, structures compliance tasks
            with exact source quotes, and gates publication through a Nodal Officer
            verification workbench.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded bg-[#F38020] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#D96B10]"
            >
              Open Dashboard
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
            </Link>
            <Link
              href="/upload"
              className="inline-flex items-center gap-2 rounded border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:border-[#94A3B8] hover:bg-[#F8FAFC]"
            >
              <FileUp className="h-4 w-4 text-[#F38020]" strokeWidth={1.75} />
              Upload Judgment PDF
            </Link>
            <Link
              href="/review"
              className="inline-flex items-center gap-2 rounded border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2 text-xs font-medium text-[#475569] transition-colors hover:border-[#CBD5E1] hover:text-[#0F172A]"
            >
              HITL Verification Queue
            </Link>
          </div>
        </div>
      </section>

      {/* Interactive 6-Stage Pipeline Architecture */}
      <section className="px-6 py-10 lg:px-10">
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                Architecture Topology
              </span>
              <h2 className="mt-1 text-lg font-semibold text-[#0F172A]">
                6-Stage Judicial Compliance Pipeline
              </h2>
            </div>
            <span className="font-mono text-xs text-[#64748B]">
              Select any node to inspect stage guarantees
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
            {PIPELINE_STAGES.map((stage, idx) => {
              const selected = stage.id === activeStage.id;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => setActiveStageId(stage.id)}
                  className={`relative flex flex-col justify-between rounded-md border p-3.5 text-left transition-colors ${
                    selected
                      ? "border-[#F38020] bg-[#FFF7ED]"
                      : "border-[#E2E8F0] bg-white hover:border-[#CBD5E1]"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          selected ? "text-[#F38020]" : "text-[#64748B]"
                        }`}
                      >
                        STAGE {stage.step}
                      </span>
                      {idx < PIPELINE_STAGES.length - 1 && (
                        <ArrowRight
                          className="hidden h-3.5 w-3.5 text-[#94A3B8] lg:block"
                          strokeWidth={1.75}
                        />
                      )}
                    </div>
                    <p className="mt-2 text-xs font-semibold text-[#0F172A]">
                      {stage.title}
                    </p>
                  </div>
                  <p className="mt-2 font-mono text-[11px] text-[#475569]">
                    {stage.engine}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Stage Inspector Panel */}
          <div className="rounded-md border border-[#E2E8F0] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
              <div className="flex items-center gap-2.5">
                <span className="rounded border border-[#FDBA74] bg-[#FFF7ED] px-2 py-0.5 font-mono text-xs font-semibold text-[#C2410C]">
                  STAGE {activeStage.step}
                </span>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  {activeStage.title}
                </h3>
              </div>
              <span className="font-mono text-xs text-[#0051C3]">
                {activeStage.engine}
              </span>
            </div>
            <div className="mt-3 grid gap-4 md:grid-cols-3">
              <div className="md:col-span-2">
                <p className="text-xs font-medium uppercase tracking-wide text-[#64748B]">
                  Execution Behavior
                </p>
                <p className="mt-1 text-sm leading-relaxed text-[#334155]">
                  {activeStage.summary}
                </p>
              </div>
              <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <p className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase text-[#059669]">
                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Invariant
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#0F172A]">
                  {activeStage.guarantee}
                </p>
              </div>
            </div>
          </div>

          {/* Capability Grid */}
          <div className="grid grid-cols-1 gap-4 pt-2 md:grid-cols-2">
            {CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <div
                  key={cap.title}
                  className="cf-card-interactive flex flex-col justify-between p-5"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Icon
                          className="h-4 w-4 text-[#F38020]"
                          strokeWidth={1.75}
                        />
                        <h3 className="text-sm font-semibold text-[#0F172A]">
                          {cap.title}
                        </h3>
                      </div>
                      <span className="rounded border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] text-[#475569]">
                        {cap.metric}
                      </span>
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-[#475569]">
                      {cap.body}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Data Integrity Footer Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#E2E8F0] bg-white px-5 py-3.5">
            <div className="flex items-center gap-2.5 text-xs text-[#475569]">
              <Database className="h-4 w-4 text-[#0051C3]" strokeWidth={1.75} />
              <span>
                PostgreSQL Tables:{" "}
                <code className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[11px] text-[#0F172A]">
                  cases
                </code>{" "}
                ·{" "}
                <code className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[11px] text-[#0F172A]">
                  action_items
                </code>{" "}
                ·{" "}
                <code className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[11px] text-[#0F172A]">
                  translations_cache
                </code>
              </span>
            </div>
            <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#64748B]">
              <span>Strict Schema Validation · Zero-Leakage Governance</span>
            </div>
          </div>
        </div>
      </section>
    </AppShell>
  );
}
