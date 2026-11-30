// ABOUTME: Provides a fast manual transaction entry modal as fallback or quick correction.
// ABOUTME: Supports selecting existing customers, creating new ones, and overpayment guard.
"use client";

import { useState } from "react";
import { X, Check, AlertTriangle } from "lucide-react";
import { formatINR, validatePaymentAmount } from "@/lib/calculations";
import type { CustomerSummary, TransactionType } from "@/types/ledger";

interface ManualEntryModalProps {
  isOpen: boolean;
  summaries: CustomerSummary[];
  initialCustomerName?: string;
  initialAmount?: number | null;
  initialType?: TransactionType;
  initialRawTranscript?: string;
  onClose: () => void;
  onSubmit: (payload: {
    customerName: string;
    amount: number;
    type: TransactionType;
    note?: string;
    rawTranscript?: string;
    allowOverpaymentAdjustment?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export function ManualEntryModal({
  isOpen,
  summaries,
  initialCustomerName = "",
  initialAmount = null,
  initialType = "credit",
  initialRawTranscript,
  onClose,
  onSubmit,
}: ManualEntryModalProps) {
  const [customerName, setCustomerName] = useState(initialCustomerName);
  const [amountInput, setAmountInput] = useState(
    initialAmount && initialAmount > 0 ? String(initialAmount) : ""
  );
  const [type, setType] = useState<TransactionType>(initialType);
  const [note, setNote] = useState("");
  const [allowOverpayment, setAllowOverpayment] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const matchedSummary = summaries.find(
    (s) =>
      s.customer.name.toLowerCase() === customerName.trim().toLowerCase()
  );
  const parsedAmount = Number.parseFloat(amountInput);
  const paymentCheck =
    type === "payment" &&
    matchedSummary &&
    Number.isFinite(parsedAmount) &&
    parsedAmount > 0
      ? validatePaymentAmount(
          matchedSummary.outstandingBalance,
          parsedAmount,
          allowOverpayment
        )
      : { valid: true };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedName = customerName.trim();
    if (trimmedName.length < 2) {
      setError("Please enter a customer name (at least 2 characters).");
      return;
    }

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Please enter a valid amount greater than ₹0.");
      return;
    }

    if (type === "payment" && matchedSummary && !paymentCheck.valid) {
      setError(paymentCheck.reason ?? "Payment exceeds outstanding balance.");
      return;
    }

    setSubmitting(true);
    const result = await onSubmit({
      customerName: trimmedName,
      amount: parsedAmount,
      type,
      note: note.trim() || undefined,
      rawTranscript: initialRawTranscript,
      allowOverpaymentAdjustment: allowOverpayment,
    });
    setSubmitting(false);

    if (!result.ok) {
      setError(result.error ?? "Could not save transaction.");
      return;
    }

    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-entry-title"
    >
      <div className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-xl border border-slate-200 p-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2
            id="manual-entry-title"
            className="text-xl font-bold text-slate-900"
          >
            Manual Entry
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-slate-600 hover:bg-slate-100"
            aria-label="Close manual entry"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setType("credit");
                setError(null);
              }}
              className={`py-3 px-3 rounded-xl font-bold text-sm border-2 transition-colors ${
                type === "credit"
                  ? "bg-rose-50 border-rose-600 text-rose-800"
                  : "bg-slate-50 border-slate-200 text-slate-700"
              }`}
            >
              + Credit (Udhaar)
            </button>
            <button
              type="button"
              onClick={() => {
                setType("payment");
                setError(null);
              }}
              className={`py-3 px-3 rounded-xl font-bold text-sm border-2 transition-colors ${
                type === "payment"
                  ? "bg-emerald-50 border-emerald-600 text-emerald-800"
                  : "bg-slate-50 border-slate-200 text-slate-700"
              }`}
            >
              ✓ Payment Received
            </button>
          </div>

          <div>
            <label
              htmlFor="manual-customer-name"
              className="block text-sm font-semibold text-slate-800 mb-1"
            >
              Customer Name
            </label>
            <input
              id="manual-customer-name"
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="e.g. Ramesh"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-3 text-base text-slate-900 focus:border-teal-700 focus:outline-none"
              autoFocus
            />
            {summaries.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {summaries.slice(0, 6).map((s) => (
                  <button
                    key={s.customer.id}
                    type="button"
                    onClick={() => setCustomerName(s.customer.name)}
                    className={`text-xs px-2.5 py-1.5 rounded-full border font-medium ${
                      customerName.trim().toLowerCase() ===
                      s.customer.normalizedName
                        ? "bg-teal-700 text-white border-teal-700"
                        : "bg-slate-100 text-slate-800 border-slate-200 hover:bg-slate-200"
                    }`}
                  >
                    {s.customer.name} ({formatINR(s.outstandingBalance)})
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="manual-amount"
              className="block text-sm font-semibold text-slate-800 mb-1"
            >
              Amount (₹)
            </label>
            <input
              id="manual-amount"
              type="number"
              inputMode="decimal"
              min="1"
              step="any"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="e.g. 500"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-3 text-xl font-bold text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          {type === "payment" &&
            matchedSummary &&
            Number.isFinite(parsedAmount) &&
            parsedAmount > matchedSummary.outstandingBalance && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs text-amber-900 space-y-2">
                <div className="flex items-start gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>
                    {matchedSummary.customer.name}&apos;s pending balance is{" "}
                    {formatINR(matchedSummary.outstandingBalance)}. Recording{" "}
                    {formatINR(parsedAmount)} will create a negative balance.
                  </span>
                </div>
                <label className="flex items-center gap-2 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowOverpayment}
                    onChange={(e) => setAllowOverpayment(e.target.checked)}
                    className="w-4 h-4 rounded border-amber-400"
                  />
                  <span>Allow as advance / adjustment</span>
                </label>
              </div>
            )}

          <div>
            <label
              htmlFor="manual-note"
              className="block text-sm font-semibold text-slate-800 mb-1"
            >
              Item / Note (Optional)
            </label>
            <input
              id="manual-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Rice and sugar"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          {error && (
            <p className="text-sm font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white font-bold text-base py-3.5 shadow-sm transition-colors"
          >
            <Check className="w-5 h-5" />
            <span>{submitting ? "Saving..." : "Save Entry"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
