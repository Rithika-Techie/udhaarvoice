// ABOUTME: Main client application shell coordinating voice entry, ledger state, and persistence.
// ABOUTME: Connects IndexedDB storage, multilingual parser, calculations, and mobile-first views.
"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  BookOpen,
  Home,
  RotateCcw,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from "lucide-react";
import { CustomerDetailModal } from "@/components/CustomerDetailModal";
import { CustomerListSection } from "@/components/CustomerListSection";
import { DashboardStatsCards } from "@/components/DashboardStatsCards";
import { LanguageSelector } from "@/components/LanguageSelector";
import { ManualEntryModal } from "@/components/ManualEntryModal";
import { RecentTransactionsList } from "@/components/RecentTransactionsList";
import {
  VoiceEntryPanel,
  type LastSavedFeedback,
} from "@/components/VoiceEntryPanel";
import {
  calculateCustomerSummary,
  calculateDashboardStats,
  isPotentialDuplicate,
  validatePaymentAmount,
} from "@/lib/calculations";
import { DEFAULT_LANGUAGE } from "@/lib/languages";
import { parseVoiceTranscript } from "@/lib/parser";
import { playSuccessChime, playWarningTone } from "@/lib/sound";
import {
  deleteTransactionById,
  loadLedgerState,
  resetToDemoData,
  saveCustomer,
  savePreferredLanguage,
  saveTransaction,
  type StorageBackend,
} from "@/lib/storage";
import type {
  Customer,
  CustomerSummary,
  LanguageCode,
  Transaction,
  TransactionSource,
  TransactionType,
} from "@/types/ledger";

type ActiveTab = "home" | "customers";

function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot() {
  return typeof navigator !== "undefined" ? navigator.onLine : true;
}

function getServerOnlineSnapshot() {
  return true;
}

export function NotebookApp() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [language, setLanguage] = useState<LanguageCode>(DEFAULT_LANGUAGE);
  const [storageBackend, setStorageBackend] =
    useState<StorageBackend>("indexeddb");
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>("home");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const isOnline = useSyncExternalStore(
    subscribeOnline,
    getOnlineSnapshot,
    getServerOnlineSnapshot
  );
  const [confirmReset, setConfirmReset] = useState(false);

  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    null
  );
  const [manualModalState, setManualModalState] = useState<{
    isOpen: boolean;
    customerName?: string;
    amount?: number | null;
    type?: TransactionType;
    rawTranscript?: string;
  }>({ isOpen: false });

  useEffect(() => {
    loadLedgerState()
      .then((state) => {
        setCustomers(state.customers);
        setTransactions(state.transactions);
        setLanguage(state.preferredLanguage);
        setStorageBackend(state.storageBackend);
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  const summaries = useMemo<CustomerSummary[]>(() => {
    return customers.map((customer) =>
      calculateCustomerSummary(customer, transactions)
    );
  }, [customers, transactions]);

  const summariesByCustomerId = useMemo(() => {
    const map = new Map<string, CustomerSummary>();
    for (const s of summaries) {
      map.set(s.customer.id, s);
    }
    return map;
  }, [summaries]);

  const dashboardStats = useMemo(
    () => calculateDashboardStats(summaries, transactions),
    [summaries, transactions]
  );

  const selectedSummary = selectedCustomerId
    ? summariesByCustomerId.get(selectedCustomerId) ?? null
    : null;

  async function handleLanguageChange(nextLang: LanguageCode) {
    setLanguage(nextLang);
    await savePreferredLanguage(nextLang);
  }

  async function ensureCustomer(name: string): Promise<{
    customer: Customer;
    isNew: boolean;
  }> {
    const normalized = name.trim().toLowerCase();
    const existing = customers.find((c) => c.normalizedName === normalized);
    if (existing) {
      return { customer: existing, isNew: false };
    }

    const now = new Date().toISOString();
    const created: Customer = {
      id: createId("cust"),
      name: name.trim(),
      normalizedName: normalized,
      createdAt: now,
      updatedAt: now,
    };
    await saveCustomer(created);
    setCustomers((prev) => [...prev, created]);
    return { customer: created, isNew: true };
  }

  async function commitTransaction(params: {
    customer: Customer;
    isNewCustomer: boolean;
    type: TransactionType;
    amount: number;
    source: TransactionSource;
    note?: string;
    rawTranscript?: string;
  }): Promise<LastSavedFeedback> {
    const now = new Date().toISOString();
    const tx: Transaction = {
      id: createId("tx"),
      customerId: params.customer.id,
      customerName: params.customer.name,
      type: params.type,
      amount: params.amount,
      note: params.note,
      rawTranscript: params.rawTranscript,
      language: params.source === "voice" ? language : undefined,
      source: params.source,
      syncStatus: "local",
      createdAt: now,
      updatedAt: now,
    };

    await saveTransaction(tx);
    const updatedCustomer: Customer = {
      ...params.customer,
      updatedAt: now,
    };
    await saveCustomer(updatedCustomer);

    const nextTransactions = [tx, ...transactions];
    setTransactions(nextTransactions);
    setCustomers((prev) =>
      prev.map((c) => (c.id === updatedCustomer.id ? updatedCustomer : c))
    );

    const summary = calculateCustomerSummary(updatedCustomer, nextTransactions);
    playSuccessChime(soundEnabled);

    return {
      transaction: tx,
      updatedBalance: summary.outstandingBalance,
      isNewCustomer: params.isNewCustomer,
    };
  }

  async function handleVoiceTranscript(transcript: string) {
    const intent = parseVoiceTranscript(transcript, language, customers);

    if (intent.status === "empty") {
      playWarningTone(soundEnabled);
      return { errorMessage: intent.reason ?? "No speech detected. Tap to try again." };
    }

    if (intent.status !== "clear" || intent.amount === null) {
      playWarningTone(soundEnabled);
      return { intent };
    }

    const matched = intent.matchedCustomer;
    if (
      matched &&
      isPotentialDuplicate(transactions, {
        customerId: matched.id,
        type: intent.type,
        amount: intent.amount,
      })
    ) {
      playWarningTone(soundEnabled);
      return {
        duplicateCandidate: {
          customerName: matched.name,
          amount: intent.amount,
          type: intent.type,
          rawTranscript: intent.rawTranscript,
        },
      };
    }

    if (intent.type === "payment") {
      const existingSummary = matched
        ? summariesByCustomerId.get(matched.id)
        : undefined;
      const currentBalance = existingSummary?.outstandingBalance ?? 0;
      const check = validatePaymentAmount(currentBalance, intent.amount, false);
      if (!check.valid) {
        playWarningTone(soundEnabled);
        return {
          overpaymentCandidate: {
            customerName: matched ? matched.name : intent.customerName,
            amount: intent.amount,
            currentBalance,
            rawTranscript: intent.rawTranscript,
          },
        };
      }
    }

    const { customer, isNew } = matched
      ? { customer: matched, isNew: false }
      : await ensureCustomer(intent.customerName);

    const autoSaved = await commitTransaction({
      customer,
      isNewCustomer: isNew,
      type: intent.type,
      amount: intent.amount,
      source: "voice",
      rawTranscript: intent.rawTranscript,
    });

    return { autoSaved };
  }

  async function handleManualSubmit(payload: {
    customerName: string;
    amount: number;
    type: TransactionType;
    note?: string;
    rawTranscript?: string;
    allowOverpaymentAdjustment?: boolean;
  }): Promise<{ ok: boolean; error?: string }> {
    const existing = customers.find(
      (c) => c.normalizedName === payload.customerName.trim().toLowerCase()
    );
    if (payload.type === "payment" && existing) {
      const currentBalance =
        summariesByCustomerId.get(existing.id)?.outstandingBalance ?? 0;
      const check = validatePaymentAmount(
        currentBalance,
        payload.amount,
        payload.allowOverpaymentAdjustment
      );
      if (!check.valid) {
        return { ok: false, error: check.reason };
      }
    }

    const { customer, isNew } = await ensureCustomer(payload.customerName);
    await commitTransaction({
      customer,
      isNewCustomer: isNew,
      type: payload.type,
      amount: payload.amount,
      source: "manual",
      note: payload.note,
      rawTranscript: payload.rawTranscript,
    });
    return { ok: true };
  }

  async function handleAddCustomer(
    name: string
  ): Promise<{ ok: boolean; error?: string }> {
    const normalized = name.trim().toLowerCase();
    if (customers.some((c) => c.normalizedName === normalized)) {
      return { ok: false, error: "Customer already exists." };
    }
    await ensureCustomer(name);
    return { ok: true };
  }

  async function handleUpdateTransaction(
    tx: Transaction,
    updates: { amount: number; type: TransactionType; note?: string }
  ): Promise<{ ok: boolean; error?: string }> {
    const updated: Transaction = {
      ...tx,
      amount: updates.amount,
      type: updates.type,
      note: updates.note,
      updatedAt: new Date().toISOString(),
    };
    await saveTransaction(updated);
    setTransactions((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    return { ok: true };
  }

  async function handleDeleteTransaction(txId: string) {
    await deleteTransactionById(txId);
    setTransactions((prev) => prev.filter((t) => t.id !== txId));
  }

  async function handleResetDemo() {
    const fresh = await resetToDemoData();
    setCustomers(fresh.customers);
    setTransactions(fresh.transactions);
    setSelectedCustomerId(null);
    setConfirmReset(false);
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 pb-20">
      <header className="sticky top-0 z-30 bg-teal-800 text-white shadow-sm">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-700 flex items-center justify-center border border-teal-600">
              <BookOpen className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold leading-tight">
                UdhaarVoice
              </h1>
              <p className="text-[11px] text-teal-100 flex items-center gap-1">
                {isOnline ? (
                  <Wifi className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <WifiOff className="w-3 h-3 text-amber-300" aria-hidden="true" />
                )}
                <span>
                  {isOnline ? "Online" : "Offline"} • Saved locally (
                  {storageBackend === "indexeddb" ? "IndexedDB" : "Local"})
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className="p-2 rounded-xl bg-teal-700/80 hover:bg-teal-700 text-white"
              aria-label={soundEnabled ? "Mute sound" : "Unmute sound"}
              title={soundEnabled ? "Sound on" : "Sound off"}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
            </button>

            {confirmReset ? (
              <div className="flex items-center gap-1 bg-teal-900 rounded-xl px-2 py-1">
                <button
                  type="button"
                  onClick={handleResetDemo}
                  className="text-xs font-bold text-amber-300 px-1.5 py-0.5"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="text-xs text-teal-200 px-1"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-teal-700/80 hover:bg-teal-700 text-xs font-bold"
                title="Reset demo data"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Reset Demo</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-4 space-y-4">
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm font-semibold text-slate-600">
            Loading your credit notebook...
          </div>
        ) : activeTab === "home" ? (
          <>
            <LanguageSelector
              selected={language}
              onChange={handleLanguageChange}
            />

            <VoiceEntryPanel
              language={language}
              customers={customers}
              onTranscriptCaptured={handleVoiceTranscript}
              onResolveAmbiguousCustomer={async (
                customer,
                amount,
                type,
                rawTranscript
              ) => {
                await commitTransaction({
                  customer,
                  isNewCustomer: false,
                  type,
                  amount,
                  source: "voice",
                  rawTranscript,
                });
              }}
              onForceSaveDuplicate={async (candidate) => {
                const { customer, isNew } = await ensureCustomer(
                  candidate.customerName
                );
                await commitTransaction({
                  customer,
                  isNewCustomer: isNew,
                  type: candidate.type,
                  amount: candidate.amount,
                  source: "voice",
                  rawTranscript: candidate.rawTranscript,
                });
              }}
              onConfirmOverpayment={async (candidate) => {
                const { customer, isNew } = await ensureCustomer(
                  candidate.customerName
                );
                await commitTransaction({
                  customer,
                  isNewCustomer: isNew,
                  type: "payment",
                  amount: candidate.amount,
                  source: "voice",
                  note: "Advance payment adjustment",
                  rawTranscript: candidate.rawTranscript,
                });
              }}
              onOpenManualEntry={(prefill) =>
                setManualModalState({
                  isOpen: true,
                  customerName: prefill?.customerName ?? "",
                  amount: prefill?.amount ?? null,
                  type: prefill?.type ?? "credit",
                  rawTranscript: prefill?.rawTranscript,
                })
              }
            />

            <DashboardStatsCards stats={dashboardStats} />

            <RecentTransactionsList
              transactions={transactions}
              summariesByCustomerId={summariesByCustomerId}
              onSelectCustomer={(id) => setSelectedCustomerId(id)}
            />
          </>
        ) : (
          <CustomerListSection
            summaries={summaries}
            onSelectCustomer={(id) => setSelectedCustomerId(id)}
            onAddCustomer={handleAddCustomer}
          />
        )}
      </main>

      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 shadow-lg"
      >
        <div className="max-w-2xl mx-auto grid grid-cols-2">
          <button
            type="button"
            onClick={() => setActiveTab("home")}
            className={`flex flex-col items-center justify-center py-2.5 text-xs font-bold transition-colors ${
              activeTab === "home"
                ? "text-teal-800 bg-teal-50/70"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Home className="w-5 h-5 mb-0.5" />
            <span>Home &amp; Voice</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("customers")}
            className={`flex flex-col items-center justify-center py-2.5 text-xs font-bold transition-colors ${
              activeTab === "customers"
                ? "text-teal-800 bg-teal-50/70"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Users className="w-5 h-5 mb-0.5" />
            <span>Customers ({customers.length})</span>
          </button>
        </div>
      </nav>

      {manualModalState.isOpen && (
        <ManualEntryModal
          isOpen={manualModalState.isOpen}
          summaries={summaries}
          initialCustomerName={manualModalState.customerName}
          initialAmount={manualModalState.amount}
          initialType={manualModalState.type}
          initialRawTranscript={manualModalState.rawTranscript}
          onClose={() => setManualModalState({ isOpen: false })}
          onSubmit={handleManualSubmit}
        />
      )}

      <CustomerDetailModal
        summary={selectedSummary}
        transactions={transactions}
        onClose={() => setSelectedCustomerId(null)}
        onQuickTransaction={(customerName, type) => {
          setSelectedCustomerId(null);
          setManualModalState({
            isOpen: true,
            customerName,
            type,
          });
        }}
        onUpdateTransaction={handleUpdateTransaction}
        onDeleteTransaction={handleDeleteTransaction}
      />
    </div>
  );
}
