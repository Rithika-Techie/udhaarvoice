// ABOUTME: Displays recent credit and payment entries with updated customer balances.
// ABOUTME: Allows tapping any entry to inspect the customer's full account history.
"use client";

import { formatINR } from "@/lib/calculations";
import type { CustomerSummary, Transaction } from "@/types/ledger";
import { Clock, Mic, Keyboard } from "lucide-react";

interface RecentTransactionsListProps {
  transactions: Transaction[];
  summariesByCustomerId: Map<string, CustomerSummary>;
  onSelectCustomer: (customerId: string) => void;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function RecentTransactionsList({
  transactions,
  summariesByCustomerId,
  onSelectCustomer,
}: RecentTransactionsListProps) {
  const recent = transactions.slice(0, 10);

  return (
    <section aria-label="Recent transactions" className="space-y-2.5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
          <Clock className="w-4 h-4 text-teal-700" aria-hidden="true" />
          <span>Recent Entries</span>
        </h2>
        <span className="text-xs font-medium text-slate-500">
          Saved on device
        </span>
      </div>

      {recent.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-600">
          No entries yet. Tap the microphone above to record your first entry.
        </div>
      ) : (
        <ul className="space-y-2">
          {recent.map((tx) => {
            const summary = summariesByCustomerId.get(tx.customerId);
            const balance = summary?.outstandingBalance ?? 0;
            const isCredit = tx.type === "credit";

            return (
              <li key={tx.id}>
                <button
                  type="button"
                  onClick={() => onSelectCustomer(tx.customerId)}
                  className="w-full text-left bg-white hover:bg-slate-50 rounded-2xl border border-slate-200 p-3.5 shadow-xs transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-base text-slate-900 truncate">
                        {tx.customerName}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          isCredit
                            ? "bg-rose-100 text-rose-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {isCredit ? "Credit" : "Paid"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-1 text-xs text-slate-500">
                      {tx.source === "voice" ? (
                        <Mic className="w-3 h-3 text-teal-700" aria-hidden="true" />
                      ) : (
                        <Keyboard className="w-3 h-3 text-slate-500" aria-hidden="true" />
                      )}
                      <span>{formatDateTime(tx.createdAt)}</span>
                      {tx.note && (
                        <span className="truncate">• {tx.note}</span>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p
                      className={`text-base font-extrabold ${
                        isCredit ? "text-rose-700" : "text-emerald-700"
                      }`}
                    >
                      {isCredit ? "+" : "-"}
                      {formatINR(tx.amount)}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Bal:{" "}
                      <span className="font-bold text-slate-900">
                        {formatINR(balance)}
                      </span>
                    </p>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
