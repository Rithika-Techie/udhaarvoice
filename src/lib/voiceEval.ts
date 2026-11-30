// ABOUTME: Provides the 32-name Indian customer dataset and real-audio evaluation metrics.
// ABOUTME: Computes separate accuracy scores by field, language, and shop noise condition.
import { parseVoiceTranscript } from "@/lib/parser";
import type {
  AudioDiagnostics,
  Customer,
  LanguageCode,
  TransactionType,
} from "@/types/ledger";

export type NoiseCondition = "quiet" | "fan" | "conversation" | "traffic";

export type MicDistance = "15cm" | "30cm" | "50cm" | "1m";

export const INDIAN_TEST_CUSTOMER_NAMES: string[] = [
  "Ramesh",
  "Ramesh Kumar",
  "Ramesha",
  "Kumar",
  "Kumari",
  "Suresh",
  "Naresh",
  "Lakshmi",
  "Lakshman",
  "Kavitha",
  "Savitha",
  "Shankar",
  "Shekhar",
  "Deepak",
  "Deepika",
  "Priya",
  "Divya",
  "Arjun",
  "Aravind",
  "Meena",
  "Meenakshi",
  "Karthik",
  "Karthikeyan",
  "Mahesh",
  "Rajesh",
  "Venkatesh",
  "Venkatesan",
  "Anitha",
  "Anita",
  "Ganesh",
  "Dinesh",
  "Santosh",
];

export const TEST_AMOUNTS: number[] = [
  50, 100, 200, 500, 1000, 1500, 2000, 5000, 10000,
];

export function buildIndianTestCustomers(): Customer[] {
  const now = "2026-11-30T08:00:00.000Z";
  return INDIAN_TEST_CUSTOMER_NAMES.map((name, idx) => ({
    id: `test-cust-${idx + 1}`,
    name,
    normalizedName: name.toLowerCase(),
    createdAt: now,
    updatedAt: now,
  }));
}

export interface VoiceEvalRun {
  id: string;
  recordedAt: string;
  language: LanguageCode;
  noiseCondition: NoiseCondition;
  micDistance: MicDistance;
  expectedPhrase: string;
  expectedCustomer: string;
  expectedAmount: number;
  expectedType: TransactionType;
  actualTranscript: string;
  parsedCustomer: string;
  candidateNames: string[];
  customerConfidence: number;
  parsedAmount: number | null;
  amountConfidence: "high" | "low";
  parsedType: TransactionType;
  wordMatchRate: number;
  nameMatched: boolean;
  nameInCandidates: boolean;
  amountMatched: boolean;
  typeMatched: boolean;
  completeMatched: boolean;
  diagnostics?: AudioDiagnostics;
}

export function computeWordOverlapRate(
  expectedPhrase: string,
  actualTranscript: string
): number {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter(Boolean);

  const exp = norm(expectedPhrase);
  const act = norm(actualTranscript);
  if (exp.length === 0) return 0;

  const actSet = new Set(act);
  let hits = 0;
  for (const w of exp) {
    if (actSet.has(w)) hits += 1;
  }
  return Math.round((hits / exp.length) * 100);
}

export function evaluateRealRecording(params: {
  language: LanguageCode;
  noiseCondition: NoiseCondition;
  micDistance: MicDistance;
  expectedPhrase: string;
  expectedCustomer: string;
  expectedAmount: number;
  expectedType: TransactionType;
  actualTranscript: string;
  customers: Customer[];
  diagnostics?: AudioDiagnostics;
}): VoiceEvalRun {
  const parsed = parseVoiceTranscript(
    params.actualTranscript,
    params.language,
    params.customers
  );

  const expectedNorm = params.expectedCustomer.trim().toLowerCase();
  const parsedPrimary = (
    parsed.matchedCustomer?.name ?? parsed.customerName
  ).trim();
  const candidateNames =
    parsed.customerCandidates?.map((c) => c.customer.name) ?? [];

  const nameMatched = parsedPrimary.toLowerCase() === expectedNorm;
  const nameInCandidates =
    nameMatched ||
    candidateNames.some((n) => n.toLowerCase() === expectedNorm);
  const amountMatched = parsed.amount === params.expectedAmount;
  const typeMatched = parsed.type === params.expectedType;
  const completeMatched =
    nameMatched &&
    amountMatched &&
    typeMatched &&
    parsed.status === "clear";

  return {
    id: `eval-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    recordedAt: new Date().toISOString(),
    language: params.language,
    noiseCondition: params.noiseCondition,
    micDistance: params.micDistance,
    expectedPhrase: params.expectedPhrase,
    expectedCustomer: params.expectedCustomer,
    expectedAmount: params.expectedAmount,
    expectedType: params.expectedType,
    actualTranscript: params.actualTranscript,
    parsedCustomer: parsedPrimary,
    candidateNames,
    customerConfidence: parsed.customerConfidence,
    parsedAmount: parsed.amount,
    amountConfidence: parsed.amountConfidence,
    parsedType: parsed.type,
    wordMatchRate: computeWordOverlapRate(
      params.expectedPhrase || `${params.expectedCustomer} ${params.expectedAmount}`,
      params.actualTranscript
    ),
    nameMatched,
    nameInCandidates,
    amountMatched,
    typeMatched,
    completeMatched,
    diagnostics: params.diagnostics,
  };
}

export interface BucketAccuracy {
  total: number;
  wordAvgPct: number;
  namePct: number;
  nameOrCandidatePct: number;
  amountPct: number;
  typePct: number;
  completePct: number;
}

function summarizeBucket(runs: VoiceEvalRun[]): BucketAccuracy {
  if (runs.length === 0) {
    return {
      total: 0,
      wordAvgPct: 0,
      namePct: 0,
      nameOrCandidatePct: 0,
      amountPct: 0,
      typePct: 0,
      completePct: 0,
    };
  }
  const pct = (count: number) => Math.round((count / runs.length) * 100);
  const wordSum = runs.reduce((acc, r) => acc + r.wordMatchRate, 0);
  return {
    total: runs.length,
    wordAvgPct: Math.round(wordSum / runs.length),
    namePct: pct(runs.filter((r) => r.nameMatched).length),
    nameOrCandidatePct: pct(runs.filter((r) => r.nameInCandidates).length),
    amountPct: pct(runs.filter((r) => r.amountMatched).length),
    typePct: pct(runs.filter((r) => r.typeMatched).length),
    completePct: pct(runs.filter((r) => r.completeMatched).length),
  };
}

export interface VoiceEvalSummaryReport {
  overall: BucketAccuracy;
  byLanguage: Record<LanguageCode, BucketAccuracy>;
  byNoise: Record<NoiseCondition, BucketAccuracy>;
}

export function computeVoiceEvalReport(
  runs: VoiceEvalRun[]
): VoiceEvalSummaryReport {
  const languages: LanguageCode[] = [
    "en-IN",
    "hi-IN",
    "kn-IN",
    "ta-IN",
    "te-IN",
  ];
  const noises: NoiseCondition[] = [
    "quiet",
    "fan",
    "conversation",
    "traffic",
  ];

  const byLanguage = {} as Record<LanguageCode, BucketAccuracy>;
  for (const lang of languages) {
    byLanguage[lang] = summarizeBucket(runs.filter((r) => r.language === lang));
  }

  const byNoise = {} as Record<NoiseCondition, BucketAccuracy>;
  for (const noise of noises) {
    byNoise[noise] = summarizeBucket(
      runs.filter((r) => r.noiseCondition === noise)
    );
  }

  return {
    overall: summarizeBucket(runs),
    byLanguage,
    byNoise,
  };
}
