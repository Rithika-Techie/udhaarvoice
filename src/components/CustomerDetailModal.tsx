// ABOUTME: Displays a single customer's credit/payment totals and full transaction history.
// ABOUTME: Supports quick credit/payment entry, inline transaction edits, and confirmed deletion.
"use client";

import { useState } from "react";
import {
  Check,
  Pencil,
  Trash2,
  X,
  Plus,
  IndianRupee,
} from "lucide-react";
import { formatINR } from "@/lib/calculations";
import type {
  CustomerSummary,
  Transaction,
  TransactionType,
} from "@/types/ledger";

interface CustomerDetailModalProps {
  summary: CustomerSummary | null;
  transactions: Transaction[];
  onClose: () => void;
  onQuickTransaction: (
    customerName: string,
    type: TransactionType
  ) => void;
  onUpdateTransaction: (
    tx: Transaction,
    updates: { amount: number; type: TransactionType; note?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteTransaction: (txId: string) => Promise<void>;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function CustomerDetailModal({
  summary,
  transactions,
  onClose,
  onQuickTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
}: CustomerDetailModalProps) {
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editType, setEditType] = useState<TransactionType>("credit");
  const [editNote, setEditNote] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!summary) return null;

  const customerTxs = transactions
    .filter((t) => t.customerId === summary.customer.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  function startEdit(tx: Transaction) {
    setEditingTxId(tx.id);
    setEditAmount(String(tx.amount));
    setEditType(tx.type);
    setEditNote(tx.note ?? "");
    setEditError(null);
    setConfirmDeleteId(null);
  }

  async function saveEdit(tx: Transaction) {
    const parsed = Number.parseFloat(editAmount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setEditError("Enter a valid amount greater than ₹0.");
      return;
    }

    const res = await onUpdateTransaction(tx, {
      amount: parsed,
      type: editType,
      note: editNote.trim() || undefined,
    });
    if (!res.ok) {
      setEditError(res.error ?? "Could not update entry.");
      return;
    }
    setEditingTxId(null);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-detail-title"
    >
      <div className="w-full max-w-lg bg-white rounded-t-3xl sm:rounded-2xl shadow-xl border border-slate-200 max-h-[92vh] flex flex-col">
        <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-3">
          <div>
            <h2
              id="customer-detail-title"
              className="text-2xl font-extrabold text-slate-900"
            >
              {summary.customer.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {summary.transactionCount} total entries • Saved on device
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-slate-600 hover:bg-slate-100"
            aria-label="Close customer details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Outstanding Balance
            </p>
            <p
              className={`text-3xl font-extrabold mt-1 ${
                summary.outstandingBalance > 0
                  ? "text-rose-700"
                  : "text-emerald-700"
              }`}
            >
              {formatINR(summary.outstandingBalance)}
            </p>
            <div className="grid grid-cols-2 gap-3 mt-3 pt-3 border-t border-slate-200 text-sm">
              <div>
                <p className="text-xs text-slate-500">Total Credit Given</p>
                <p className="font-bold text-slate-900">
                  {formatINR(summary.totalCredit)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Total Payments</p>
                <p className="font-bold text-emerald-700">
                  {formatINR(summary.totalPayments)}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() =>
                onQuickTransaction(summary.customer.name, "credit")
              }
              className="flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm py-3"
            >
              <Plus className="w-4 h-4" />
              <span>Add Credit</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onQuickTransaction(summary.customer.name, "payment")
              }
              className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm py-3"
            >
              <IndianRupee className="w-4 h-4" />
              <span>Record Payment</span>
            </button>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-extrabold text-slate-800">
              Transaction History
            </h3>
            {customerTxs.length === 0 ? (
              <p className="text-sm text-slate-500 py-4 text-center">
                No transactions recorded for this customer yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {customerTxs.map((tx) => {
                  const isEditing = editingTxId === tx.id;
                  const isDeleting = confirmDeleteId === tx.id;

                  if (isEditing) {
                    return (
                      <li
                        key={tx.id}
                        className="rounded-2xl border-2 border-teal-300 bg-teal-50/40 p-3.5 space-y-2.5"
                      >
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setEditType("credit")}
                            className={`py-2 rounded-xl text-xs font-bold border ${
                              editType === "credit"
                                ? "bg-rose-600 text-white border-rose-600"
                                : "bg-white text-slate-700 border-slate-300"
                            }`}
                          >
                            Credit
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditType("payment")}
                            className={`py-2 rounded-xl text-xs font-bold border ${
                              editType === "payment"
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : "bg-white text-slate-700 border-slate-300"
                            }`}
                          >
                            Payment
                          </button>
                        </div>
                        <input
                          type="number"
                          inputMode="decimal"
                          value={editAmount}
                          onChange={(e) => setEditAmount(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base font-bold"
                          aria-label="Edit amount"
                        />
                        <input
                          type="text"
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          placeholder="Note (optional)"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                          aria-label="Edit note"
                        />
                        {editError && (
                          <p className="text-xs font-semibold text-rose-700">
                            {editError}
                          </p>
                        )}
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => saveEdit(tx)}
                            className="inline-flex items-center gap-1 rounded-xl bg-teal-700 text-white text-xs font-bold px-3 py-2"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Save</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTxId(null)}
                            className="rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold px-3 py-2"
                          >
                            Cancel
                          </button>
                        </div>
                      </li>
                    );
                  }

                  return (
                    <li
                      key={tx.id}
                      className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                                tx.type === "credit"
                                  ? "bg-rose-100 text-rose-800"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              {tx.type === "credit" ? "Credit" : "Payment"}
                            </span>
                            <span className="text-xs text-slate-500">
                              {formatDateTime(tx.createdAt)}
                            </span>
                          </div>
                          {tx.note && (
                            <p className="text-xs text-slate-700 mt-1">
                              {tx.note}
                            </p>
                          )}
                          {tx.rawTranscript && (
                            <p className="text-[11px] text-slate-500 italic mt-0.5">
                              Voice: &ldquo;{tx.rawTranscript}&rdquo;
                            </p>
                          )}
                        </div>

                        <p
                          className={`text-base font-extrabold shrink-0 ${
                            tx.type === "credit"
                              ? "text-rose-700"
                              : "text-emerald-700"
                          }`}
                        >
                          {tx.type === "credit" ? "+" : "-"}
                          {formatINR(tx.amount)}
                        </p>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
                        {isDeleting ? (
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-semibold text-rose-700">
                              Delete this entry?
                            </span>
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteTransaction(tx.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold"
                            >
                              Yes, Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold"
                            >
                              Keep
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startEdit(tx)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 px-2 py-1 rounded-lg hover:bg-slate-100"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(tx.id)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:text-rose-900 px-2 py-1 rounded-lg hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
