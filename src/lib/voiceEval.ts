// ABOUTME: Provides the 32-name Indian customer dataset, presets, and real-audio eval metrics.
// ABOUTME: Computes order-aware word accuracy and separate field/language/noise scores.
import { parseVoiceTranscript } from "@/lib/parser";
import type {
  AudioDiagnostics,
  Customer,
  LanguageCode,
  TransactionType,
} from "@/types/ledger";

export type NoiseCondition = "quiet" | "fan" | "conversation" | "traffic";

export type MicDistance = "15cm" | "30cm" | "50cm" | "1m";

export type EvalProviderMode =
  | "sarvam:transcribe"
  | "sarvam:codemix"
  | "sarvam:translit"
  | "whisper-offline";

export const EVAL_PROVIDER_MODES: EvalProviderMode[] = [
  "sarvam:transcribe",
  "sarvam:codemix",
  "sarvam:translit",
  "whisper-offline",
];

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

export interface PresetEvalCase {
  id: string;
  label: string;
  language: LanguageCode;
  customer: string;
  amount: number;
  type: TransactionType;
  phrase: string;
}

export const PRESET_EVAL_CASES: PresetEvalCase[] = [
  {
    id: "en-credit",
    label: "English — Credit (Ramesh ₹500)",
    language: "en-IN",
    customer: "Ramesh",
    amount: 500,
    type: "credit",
    phrase: "Ramesh 500 rupees credit",
  },
  {
    id: "en-payment",
    label: "English — Payment (Anitha ₹200)",
    language: "en-IN",
    customer: "Anitha",
    amount: 200,
    type: "payment",
    phrase: "Anitha paid 200 rupees",
  },
  {
    id: "hi-credit",
    label: "Hindi — Credit (Kavitha ₹1,000)",
    language: "hi-IN",
    customer: "Kavitha",
    amount: 1000,
    type: "credit",
    phrase: "कविता 1000 रुपये उधार",
  },
  {
    id: "hi-payment",
    label: "Hindi — Payment (Suresh ₹200)",
    language: "hi-IN",
    customer: "Suresh",
    amount: 200,
    type: "payment",
    phrase: "सुरेश ने 200 रुपये दिए",
  },
  {
    id: "kn-credit",
    label: "Kannada — Credit (Lakshmi ₹1,000)",
    language: "kn-IN",
    customer: "Lakshmi",
    amount: 1000,
    type: "credit",
    phrase: "ಲಕ್ಷ್ಮಿ 1000 ರೂಪಾಯಿ",
  },
  {
    id: "kn-payment",
    label: "Kannada — Payment (Ramesha ₹200)",
    language: "kn-IN",
    customer: "Ramesha",
    amount: 200,
    type: "payment",
    phrase: "ರಮೇಶ 200 ರೂಪಾಯಿ ಕೊಟ್ಟರು",
  },
  {
    id: "ta-credit",
    label: "Tamil — Credit (Meena ₹1,000)",
    language: "ta-IN",
    customer: "Meena",
    amount: 1000,
    type: "credit",
    phrase: "மீனா 1000 ரூபாய்",
  },
  {
    id: "ta-payment",
    label: "Tamil — Payment (Karthik ₹200)",
    language: "ta-IN",
    customer: "Karthik",
    amount: 200,
    type: "payment",
    phrase: "கார்த்திக் 200 ரூபாய் கொடுத்தார்",
  },
  {
    id: "te-credit",
    label: "Telugu — Credit (Mahesh ₹1,000)",
    language: "te-IN",
    customer: "Mahesh",
    amount: 1000,
    type: "credit",
    phrase: "మహేష్ 1000 రూపాయలు",
  },
  {
    id: "te-payment",
    label: "Telugu — Payment (Lakshmi ₹200)",
    language: "te-IN",
    customer: "Lakshmi",
    amount: 200,
    type: "payment",
    phrase: "లక్ష్మి 200 రూపాయలు ఇచ్చారు",
  },
];

export function buildDefaultExpectedPhrase(
  language: LanguageCode,
  customer: string,
  amount: string | number,
  type: TransactionType
): string {
  const name = customer.trim() || "Ramesh";
  const amt = String(amount).trim() || "500";
  switch (language) {
    case "hi-IN":
      return type === "payment"
        ? `${name} ने ${amt} रुपये दिए`
        : `${name} ${amt} रुपये उधार`;
    case "kn-IN":
      return type === "payment"
        ? `${name} ${amt} ರೂಪಾಯಿ ಕೊಟ್ಟರು`
        : `${name} ${amt} ರೂಪಾಯಿ`;
    case "ta-IN":
      return type === "payment"
        ? `${name} ${amt} ரூபாய் கொடுத்தார்`
        : `${name} ${amt} ரூபாய்`;
    case "te-IN":
      return type === "payment"
        ? `${name} ${amt} రూపాయలు ఇచ్చారు`
        : `${name} ${amt} రూపాయలు`;
    case "en-IN":
    default:
      return type === "payment"
        ? `${name} paid ${amt} rupees`
        : `${name} ${amt} rupees credit`;
  }
}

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

export type EvalFailureStage =
  | "none"
  | "provider_error"
  | "transcription"
  | "extraction"
  | "matching"
  | "amount"
  | "type";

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
  failureStage?: EvalFailureStage;
  providerMode?: EvalProviderMode;
  durationMs?: number;
  error?: string;
  diagnostics?: AudioDiagnostics;
}

export function computeWordOverlapRate(
  expectedPhrase: string,
  actualTranscript: string
): number {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter(Boolean);

  const exp = norm(expectedPhrase);
  const act = norm(actualTranscript);
  if (exp.length === 0) return 0;
  if (act.length === 0) return 0;

  // Order-aware, duplicate-aware token Levenshtein accuracy (1 - WER)
  const m = exp.length;
  const n = act.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    Array<number>(n + 1).fill(0)
  );
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = exp[i - 1] === act[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }

  const editDist = dp[m][n];
  const denom = Math.max(m, n);
  return Math.max(0, Math.round((1 - editDist / denom) * 100));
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
  providerMode?: EvalProviderMode;
  durationMs?: number;
  error?: string;
  diagnostics?: AudioDiagnostics;
}): VoiceEvalRun {
  if (params.error && !params.actualTranscript.trim()) {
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
      actualTranscript: "",
      parsedCustomer: "",
      candidateNames: [],
      customerConfidence: 0,
      parsedAmount: null,
      amountConfidence: "low",
      parsedType: "credit",
      wordMatchRate: 0,
      nameMatched: false,
      nameInCandidates: false,
      amountMatched: false,
      typeMatched: false,
      completeMatched: false,
      failureStage: "provider_error",
      providerMode: params.providerMode,
      durationMs: params.durationMs,
      error: params.error,
      diagnostics: params.diagnostics,
    };
  }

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

  let failureStage: EvalFailureStage = "none";
  if (!completeMatched) {
    if (!nameInCandidates) {
      const transcriptLower = params.actualTranscript.toLowerCase();
      if (!transcriptLower.includes(expectedNorm)) {
        failureStage = "transcription";
      } else if (!parsedPrimary) {
        failureStage = "extraction";
      } else {
        failureStage = "matching";
      }
    } else if (!nameMatched) {
      failureStage = "matching";
    } else if (!amountMatched) {
      failureStage = "amount";
    } else if (!typeMatched) {
      failureStage = "type";
    }
  }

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
    failureStage,
    providerMode: params.providerMode,
    durationMs: params.durationMs,
    error: params.error,
    diagnostics: params.diagnostics,
  };
}

export interface BucketAccuracy {
  total: number;
  errorCount: number;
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
      errorCount: 0,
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
    errorCount: runs.filter((r) => Boolean(r.error)).length,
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
  byProviderMode: Record<EvalProviderMode, BucketAccuracy>;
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

  const byProviderMode = {} as Record<EvalProviderMode, BucketAccuracy>;
  for (const mode of EVAL_PROVIDER_MODES) {
    byProviderMode[mode] = summarizeBucket(
      runs.filter((r) => r.providerMode === mode)
    );
  }

  return {
    overall: summarizeBucket(runs),
    byLanguage,
    byNoise,
    byProviderMode,
  };
}
