// ABOUTME: Renders a mobile-friendly language selector for 5 supported Indian languages.
// ABOUTME: Allows shopkeepers to switch speech recognition language with one tap.
"use client";

import { Languages } from "lucide-react";
import { SUPPORTED_LANGUAGES } from "@/lib/languages";
import type { LanguageCode } from "@/types/ledger";

interface LanguageSelectorProps {
  selected: LanguageCode;
  onChange: (lang: LanguageCode) => void;
}

export function LanguageSelector({
  selected,
  onChange,
}: LanguageSelectorProps) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-xs">
      <div className="flex items-center gap-2 mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
        <Languages className="w-4 h-4 text-teal-700" aria-hidden="true" />
        <span>Voice Language</span>
      </div>
      <div
        className="grid grid-cols-5 gap-1.5"
        role="radiogroup"
        aria-label="Select voice language"
      >
        {SUPPORTED_LANGUAGES.map((lang) => {
          const isSelected = lang.code === selected;
          return (
            <button
              key={lang.code}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => onChange(lang.code)}
              className={`flex flex-col items-center justify-center rounded-xl py-2 px-1 text-center transition-colors border min-h-[52px] ${
                isSelected
                  ? "bg-teal-700 text-white border-teal-800 shadow-xs"
                  : "bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100"
              }`}
            >
              <span className="text-sm font-bold leading-tight">
                {lang.shortLabel}
              </span>
              <span
                className={`text-[11px] leading-tight mt-0.5 truncate max-w-full ${
                  isSelected ? "text-teal-50" : "text-slate-600"
                }`}
              >
                {lang.nativeLabel}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
