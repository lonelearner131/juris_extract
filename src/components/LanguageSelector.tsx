"use client";

import React from "react";
import { Languages } from "lucide-react";
import { SCHEDULED_LANGUAGES } from "@/lib/languages";

interface LanguageSelectorProps {
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
}

export function LanguageSelector({
  value,
  onChange,
  disabled = false,
}: LanguageSelectorProps) {
  return (
    <div className="inline-flex items-center gap-2 rounded border border-[#D0D7DE] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] focus-within:border-[#0B3D91]">
      <Languages className="h-4 w-4 shrink-0 text-[#0B3D91]" strokeWidth={1.75} />
      <label htmlFor="scheduled-lang-select" className="sr-only">
        Target Scheduled Language
      </label>
      <select
        id="scheduled-lang-select"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="cursor-pointer bg-transparent pr-1 text-xs font-medium text-[#0F172A] outline-none disabled:cursor-not-allowed disabled:opacity-60"
      >
        {SCHEDULED_LANGUAGES.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.name} ({lang.nativeName}) — {lang.code}
          </option>
        ))}
      </select>
    </div>
  );
}
