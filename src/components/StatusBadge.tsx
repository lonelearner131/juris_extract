import React from "react";

export function CaseStatusBadge({ status }: { status: string }) {
  if (status === "verified") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#15803D]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#15803D]" />
        VERIFIED
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-[11px] font-semibold text-[#B91C1C]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#B91C1C]" />
        REJECTED
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-semibold text-[#B45309]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" />
      PENDING SCRUTINY
    </span>
  );
}

export function ActionTypeBadge({ type }: { type: string }) {
  const styles: Record<string, string> = {
    Compliance: "border-[#BFDBFE] bg-[#EFF6FF] text-[#0B3D91]",
    "Appeal Consideration": "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]",
    "Policy Review": "border-[#CBD5E1] bg-[#F8FAFC] text-[#334155]",
    Other: "border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]",
  };
  const cls = styles[type] ?? styles.Other;

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded border px-2 py-0.5 text-[11px] font-semibold ${cls}`}
    >
      {type}
    </span>
  );
}

export function ExecutionStatusBadge({ status }: { status?: string | null }) {
  const val = status || "Pending Action";
  if (val === "Complied") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#15803D]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#15803D]" />
        Complied
      </span>
    );
  }
  if (val === "In Progress") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-semibold text-[#0B3D91]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#0B3D91]" />
        In Progress
      </span>
    );
  }
  if (val === "Appeal Initiated") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-[#E9D5FF] bg-[#FAF5FF] px-2 py-0.5 text-[11px] font-semibold text-[#6B21A8]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#7E22CE]" />
        Appeal Initiated
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-semibold text-[#B45309]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" />
      Pending Action
    </span>
  );
}
