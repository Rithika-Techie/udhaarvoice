// ABOUTME: Implements Indian currency formatting, balance calculations, and payment guards.
// ABOUTME: Computes customer summaries, dashboard totals, and duplicate transaction checks.
import type {
  Customer,
  CustomerSummary,
  DashboardStats,
  Transaction,
  TransactionType,
} from "@/types/ledger";

const DUPLICATE_WINDOW_MS = 15_000;

export function formatINR(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const hasDecimals = Math.round(safeAmount * 100) % 100 !== 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(safeAmount);
}

export function calculateCustomerSummary(
  customer: Customer,
  transactions: Transaction[]
): CustomerSummary {
  const customerTxs = transactions.filter((t) => t.customerId === customer.id);
  let totalCredit = 0;
  let totalPayments = 0;
  let lastTransactionAt: string | null = null;

  for (const tx of customerTxs) {
    if (tx.type === "credit") {
      totalCredit += tx.amount;
    } else {
      totalPayments += tx.amount;
    }
    if (!lastTransactionAt || tx.createdAt > lastTransactionAt) {
      lastTransactionAt = tx.createdAt;
    }
  }

  return {
    customer,
    totalCredit,
    totalPayments,
    outstandingBalance: totalCredit - totalPayments,
    lastTransactionAt,
    transactionCount: customerTxs.length,
  };
}

function isSameLocalDay(isoDate: string, reference: Date): boolean {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return false;
  }
  return (
    parsed.getFullYear() === reference.getFullYear() &&
    parsed.getMonth() === reference.getMonth() &&
    parsed.getDate() === reference.getDate()
  );
}

export function calculateDashboardStats(
  summaries: CustomerSummary[],
  transactions: Transaction[],
  now: Date = new Date()
): DashboardStats {
  let totalOutstanding = 0;
  let customersWithPendingBalance = 0;

  for (const summary of summaries) {
    if (summary.outstandingBalance > 0) {
      totalOutstanding += summary.outstandingBalance;
      customersWithPendingBalance += 1;
    }
  }

  let todayCredit = 0;
  let todayPayments = 0;

  for (const tx of transactions) {
    if (!isSameLocalDay(tx.createdAt, now)) {
      continue;
    }
    if (tx.type === "credit") {
      todayCredit += tx.amount;
    } else {
      todayPayments += tx.amount;
    }
  }

  return {
    totalOutstanding,
    customersWithPendingBalance,
    todayCredit,
    todayPayments,
  };
}

export function validatePaymentAmount(
  currentBalance: number,
  paymentAmount: number,
  allowOverpaymentAdjustment = false
): { valid: boolean; reason?: string } {
  if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
    return { valid: false, reason: "Amount must be greater than zero." };
  }

  if (!allowOverpaymentAdjustment && paymentAmount > currentBalance) {
    return {
      valid: false,
      reason: `Payment (${formatINR(paymentAmount)}) exceeds outstanding balance (${formatINR(currentBalance)}). Enable adjustment to record overpayment.`,
    };
  }

  return { valid: true };
}

export function isPotentialDuplicate(
  existingTransactions: Transaction[],
  candidate: { customerId: string; type: TransactionType; amount: number },
  nowMs: number = Date.now(),
  windowMs: number = DUPLICATE_WINDOW_MS
): boolean {
  return existingTransactions.some((tx) => {
    if (
      tx.customerId !== candidate.customerId ||
      tx.type !== candidate.type ||
      tx.amount !== candidate.amount
    ) {
      return false;
    }
    const txTime = new Date(tx.createdAt).getTime();
    return Math.abs(nowMs - txTime) <= windowMs;
  });
}
