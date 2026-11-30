// ABOUTME: Displays the four core shopkeeper dashboard summary cards in large readable text.
// ABOUTME: Shows total pending udhaar, pending customer count, today's credit, and payments.
"use client";

import { formatINR } from "@/lib/calculations";
import type { DashboardStats } from "@/types/ledger";
import { ArrowDownLeft, ArrowUpRight, Users, Wallet } from "lucide-react";

interface DashboardStatsCardsProps {
  stats: DashboardStats;
}

export function DashboardStatsCards({ stats }: DashboardStatsCardsProps) {
  return (
    <section aria-label="Shop summary" className="grid grid-cols-2 gap-3">
      <div className="bg-white rounded-2xl border-2 border-amber-200 p-4 shadow-xs">
        <div className="flex items-center justify-between text-amber-800 mb-1">
          <span className="text-xs font-bold uppercase tracking-wide">
            Total Pending
          </span>
          <Wallet className="w-4 h-4" aria-hidden="true" />
        </div>
        <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          {formatINR(stats.totalOutstanding)}
        </p>
        <p className="text-xs text-slate-600 mt-1">To collect</p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
        <div className="flex items-center justify-between text-slate-700 mb-1">
          <span className="text-xs font-bold uppercase tracking-wide">
            Pending Customers
          </span>
          <Users className="w-4 h-4 text-teal-700" aria-hidden="true" />
        </div>
        <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          {stats.customersWithPendingBalance}
        </p>
        <p className="text-xs text-slate-600 mt-1">With balance &gt; ₹0</p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
        <div className="flex items-center justify-between text-rose-700 mb-1">
          <span className="text-xs font-bold uppercase tracking-wide">
            Today&apos;s Credit
          </span>
          <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
        </div>
        <p className="text-xl sm:text-2xl font-extrabold text-rose-700 tracking-tight">
          {formatINR(stats.todayCredit)}
        </p>
        <p className="text-xs text-slate-600 mt-1">Given today</p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
        <div className="flex items-center justify-between text-emerald-700 mb-1">
          <span className="text-xs font-bold uppercase tracking-wide">
            Today&apos;s Payments
          </span>
          <ArrowDownLeft className="w-4 h-4" aria-hidden="true" />
        </div>
        <p className="text-xl sm:text-2xl font-extrabold text-emerald-700 tracking-tight">
          {formatINR(stats.todayPayments)}
        </p>
        <p className="text-xs text-slate-600 mt-1">Received today</p>
      </div>
    </section>
  );
}
