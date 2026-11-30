import React from "react";

export function CaseStatusBadge({ status }: { status: string }) {
  if (status === "verified") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 font-mono text-[11px] font-medium text-[#059669]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#059669]" />
        VERIFIED
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 font-mono text-[11px] font-medium text-[#DC2626]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
        REJECTED
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 font-mono text-[11px] font-medium text-[#D97706]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" />
      PENDING REVIEW
    </span>
  );
}

export function ActionTypeBadge({ type }: { type: string }) {
  const styles: Record<string, string> = {
    Compliance: "border-[#FDBA74] bg-[#FFF7ED] text-[#C2410C]",
    "Appeal Consideration": "border-[#BFDBFE] bg-[#EFF6FF] text-[#0051C3]",
    "Policy Review": "border-[#CBD5E1] bg-[#F8FAFC] text-[#334155]",
    Other: "border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]",
  };
  const cls = styles[type] ?? styles.Other;

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded border px-2 py-0.5 text-[11px] font-medium ${cls}`}
    >
      {type}
    </span>
  );
}
