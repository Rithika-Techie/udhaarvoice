// ABOUTME: Defines core TypeScript types for customers, transactions, voice parsing, and diagnostics.
// ABOUTME: Used across calculation, persistence, speech recognition, and UI modules.

export type LanguageCode = "en-IN" | "hi-IN" | "kn-IN" | "ta-IN" | "te-IN";

export type TransactionType = "credit" | "payment";

export type TransactionSource = "voice" | "manual";

export interface Customer {
  id: string;
  name: string;
  normalizedName: string;
  createdAt: string;
  updatedAt: string;
}

export interface Transaction {
  id: string;
  customerId: string;
  customerName: string;
  type: TransactionType;
  amount: number;
  note?: string;
  rawTranscript?: string;
  language?: LanguageCode;
  source: TransactionSource;
  syncStatus: "local";
  createdAt: string;
  updatedAt: string;
}

export interface CustomerSummary {
  customer: Customer;
  totalCredit: number;
  totalPayments: number;
  outstandingBalance: number;
  lastTransactionAt: string | null;
  transactionCount: number;
}

export interface DashboardStats {
  totalOutstanding: number;
  customersWithPendingBalance: number;
  todayCredit: number;
  todayPayments: number;
}

export type ParseStatus =
  | "clear"
  | "ambiguous_customer"
  | "unclear_name"
  | "unclear_amount"
  | "empty";

export interface CustomerCandidate {
  customer: Customer;
  score: number;
}

export interface ParsedTransactionIntent {
  status: ParseStatus;
  customerName: string;
  matchedCustomer?: Customer;
  candidateCustomers?: Customer[];
  customerCandidates?: CustomerCandidate[];
  customerConfidence: number;
  amount: number | null;
  amountConfidence: "high" | "low";
  type: TransactionType;
  typeConfidence: "high" | "low";
  items?: string;
  rawTranscript: string;
  reason?: string;
}

export interface AudioDiagnostics {
  sampleRate: number;
  durationSec: number;
  trimmedDurationSec: number;
  rmsLevel: number;
  peakLevel: number;
  clippedSamples: number;
  isTooQuiet: boolean;
  isClipped: boolean;
  inferenceMs: number;
  rawTranscript: string;
}
