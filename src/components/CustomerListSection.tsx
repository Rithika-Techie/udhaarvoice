// ABOUTME: Displays searchable customer directory with outstanding balances and add-customer form.
// ABOUTME: Tapping a customer opens their full credit and payment history.
"use client";

import { useState } from "react";
import { Search, UserPlus, ChevronRight } from "lucide-react";
import { formatINR } from "@/lib/calculations";
import type { CustomerSummary } from "@/types/ledger";

interface CustomerListSectionProps {
  summaries: CustomerSummary[];
  onSelectCustomer: (customerId: string) => void;
  onAddCustomer: (name: string) => Promise<{ ok: boolean; error?: string }>;
}

function formatShortDate(iso: string | null): string {
  if (!iso) return "No entries yet";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Recently";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
  }).format(d);
}

export function CustomerListSection({
  summaries,
  onSelectCustomer,
  onAddCustomer,
}: CustomerListSectionProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [addError, setAddError] = useState<string | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filtered = summaries
    .filter((s) =>
      normalizedQuery ? s.customer.normalizedName.includes(normalizedQuery) : true
    )
    .sort((a, b) => b.outstandingBalance - a.outstandingBalance);

  async function handleCreateCustomer(e: React.FormEvent) {
    e.preventDefault();
    setAddError(null);
    const trimmed = newCustomerName.trim();
    if (trimmed.length < 2) {
      setAddError("Enter at least 2 characters.");
      return;
    }
    const res = await onAddCustomer(trimmed);
    if (!res.ok) {
      setAddError(res.error ?? "Could not add customer.");
      return;
    }
    setNewCustomerName("");
    setShowAddForm(false);
  }

  return (
    <section aria-label="Customers" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold text-slate-900">
          Customers ({summaries.length})
        </h2>
        <button
          type="button"
          onClick={() => {
            setShowAddForm((prev) => !prev);
            setAddError(null);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold px-3 py-2"
        >
          <UserPlus className="w-4 h-4" />
          <span>Add Customer</span>
        </button>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleCreateCustomer}
          className="bg-white rounded-2xl border border-teal-200 p-3.5 space-y-2 shadow-xs"
        >
          <label
            htmlFor="new-customer-input"
            className="block text-xs font-bold text-slate-700"
          >
            New Customer Name
          </label>
          <div className="flex gap-2">
            <input
              id="new-customer-input"
              type="text"
              value={newCustomerName}
              onChange={(e) => setNewCustomerName(e.target.value)}
              placeholder="e.g. Mahesh"
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-xl bg-teal-700 text-white font-bold text-sm px-4 py-2"
            >
              Save
            </button>
          </div>
          {addError && (
            <p className="text-xs font-semibold text-rose-700">{addError}</p>
          )}
        </form>
      )}

      <div className="relative">
        <Search
          className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search customer by name..."
          aria-label="Search customer by name"
          className="w-full rounded-2xl bg-white border border-slate-200 pl-10 pr-4 py-3 text-sm text-slate-900 shadow-xs focus:border-teal-700 focus:outline-none"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-600">
          No customers match &ldquo;{searchQuery}&rdquo;.
        </div>
      ) : (
        <ul className="space-y-2">
          {filtered.map((summary) => {
            const hasBalance = summary.outstandingBalance > 0;
            return (
              <li key={summary.customer.id}>
                <button
                  type="button"
                  onClick={() => onSelectCustomer(summary.customer.id)}
                  className="w-full text-left bg-white hover:bg-slate-50 rounded-2xl border border-slate-200 p-4 shadow-xs transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-base text-slate-900 truncate">
                      {summary.customer.name}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Last: {formatShortDate(summary.lastTransactionAt)} •{" "}
                      {summary.transactionCount} entries
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <p
                        className={`text-lg font-extrabold ${
                          hasBalance
                            ? "text-rose-700"
                            : summary.outstandingBalance < 0
                              ? "text-teal-700"
                              : "text-emerald-700"
                        }`}
                      >
                        {formatINR(summary.outstandingBalance)}
                      </p>
                      <p className="text-[11px] font-semibold text-slate-500">
                        {hasBalance
                          ? "Pending"
                          : summary.outstandingBalance < 0
                            ? "Advance"
                            : "Settled"}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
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
