// ABOUTME: Parses multilingual voice transcripts into structured credit, payment, and item intents.
// ABOUTME: Uses Indian phonetic matching, confidence scoring, and strict amount safety guards.
import { transliterateToLatin } from "@/lib/transliterate";
import type {
  Customer,
  CustomerCandidate,
  LanguageCode,
  ParsedTransactionIntent,
  TransactionType,
} from "@/types/ledger";

const DIGIT_SCRIPT_OFFSETS: Array<[number, number]> = [
  [0x0966, 0x096f], // Devanagari ०-९
  [0x0ce6, 0x0cef], // Kannada ೦-೯
  [0x0be6, 0x0bef], // Tamil ௦-௯
  [0x0c66, 0x0c6f], // Telugu ౦-౯
];

const PAYMENT_KEYWORDS = [
  "paid",
  "pay",
  "gave",
  "given",
  "received",
  "returned",
  "return",
  "settled",
  "settle",
  "payment",
  "deposited",
  "diya",
  "diye",
  "jama",
  "vapas",
  "kottaru",
  "koduthar",
  "koduthanga",
  "icharu",
  "दिए",
  "दिया",
  "दे दिए",
  "जमा",
  "वापस",
  "ಚುಕ್ತಾ",
  "ಕೊಟ್ಟರು",
  "ಕೊಟ್ಟಿದ್ದಾರೆ",
  "ಪಾವತಿ",
  "கொடுத்தார்",
  "கொடுத்தாங்க",
  "செலுத்தினார்",
  "வரவு",
  "ఇచ్చారు",
  "చెల్లించారు",
  "జమ",
];

const CREDIT_KEYWORDS = [
  "add",
  "credit",
  "udhaar",
  "udhar",
  "more",
  "took",
  "taken",
  "bought",
  "baki",
  "baaki",
  "लिखो",
  "जोड़ो",
  "उधार",
  "बाकी",
  "ಸೇರಿಸಿ",
  "ಉದ್ರಿ",
  "ಬಾಕಿ",
  "சேர்",
  "கடன்",
  "பாக்கி",
  "చేర్చండి",
  "అప్పు",
  "బాకీ",
];

const FILLER_WORDS = new Set([
  "to",
  "for",
  "from",
  "by",
  "of",
  "the",
  "a",
  "an",
  "in",
  "on",
  "at",
  "and",
  "total",
  "amount",
  "please",
  "account",
  "khata",
  "rupee",
  "rupees",
  "rupaye",
  "rupaiye",
  "rupai",
  "roopai",
  "roopayi",
  "rupayalu",
  "rs",
  "inr",
  "only",
  "ne",
  "ko",
  "se",
  "ka",
  "ki",
  "ke",
  "ji",
  "ने",
  "को",
  "से",
  "का",
  "की",
  "के",
  "में",
  "रुपये",
  "रुपए",
  "रूपये",
  "रूपए",
  "रू",
  "खाते",
  "ರೂಪಾಯಿ",
  "ರೂಪಾಯಿಗಳು",
  "ರೂ",
  "ಗೆ",
  "ರಿಂದ",
  "ரூபாய்",
  "ரூ",
  "க்கு",
  "இருந்து",
  "రూపాయలు",
  "రూ",
  "కు",
  "కి",
  "నుండి",
  ...PAYMENT_KEYWORDS,
  ...CREDIT_KEYWORDS,
]);

const ENGLISH_NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
  thousand: 1000,
  lakh: 100000,
  // Common Hindi / Indic spoken number words (Latinized & native scripts)
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  das: 10,
  bees: 20,
  tees: 30,
  chalis: 40,
  pachas: 50,
  pachaas: 50,
  sau: 100,
  hazar: 1000,
  hazaar: 1000,
  एक: 1,
  दो: 2,
  तीन: 3,
  चार: 4,
  पांच: 5,
  पाँच: 5,
  पचास: 50,
  सौ: 100,
  हजार: 1000,
  हज़ार: 1000,
  ஐம்பது: 50,
  நூறு: 100,
  ஆயிரம்: 1000,
  ಐವತ್ತು: 50,
  ನೂರು: 100,
  ಸಾವಿರ: 1000,
  యాభై: 50,
  వంద: 100,
  వందలు: 100,
  వేయి: 1000,
};

export function normalizeDigits(input: string): string {
  let result = "";
  for (const ch of input) {
    const code = ch.charCodeAt(0);
    let replaced = ch;
    for (const [start, end] of DIGIT_SCRIPT_OFFSETS) {
      if (code >= start && code <= end) {
        replaced = String(code - start);
        break;
      }
    }
    result += replaced;
  }
  return result;
}

export function phoneticKey(name: string): string {
  return transliterateToLatin(name)
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9]/g, "")
    .replace(/aa+/g, "a")
    .replace(/ee+|ea/g, "i")
    .replace(/oo+|ou/g, "u")
    .replace(/iya/g, "ia")
    .replace(/iy/g, "i")
    .replace(/que\b/g, "k")
    .replace(/g(?=[eiy])/g, "j")
    .replace(/(.)\1+/g, "$1")
    .replace(/ksh/g, "ks")
    .replace(/x/g, "ks")
    .replace(/ph/g, "f")
    .replace(/bh/g, "b")
    .replace(/dh/g, "d")
    .replace(/gh/g, "g")
    .replace(/kh/g, "k")
    .replace(/th/g, "t")
    .replace(/sh/g, "s")
    .replace(/ch/g, "s")
    .replace(/w/g, "v")
    .replace(/z/g, "j")
    .replace(/[cq]/g, "k")
    .replace(/(.)\1+/g, "$1");
}

function extractEnglishWordNumber(
  text: string
): { amount: number; matchedPhrase: string } | null {
  const tokens = text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);

  let current = 0;
  let total = 0;
  let found = false;
  const matchedTokens: string[] = [];

  for (const token of tokens) {
    if (token === "and" && found) {
      matchedTokens.push(token);
      continue;
    }
    if (token in ENGLISH_NUMBER_WORDS) {
      found = true;
      matchedTokens.push(token);
      const val = ENGLISH_NUMBER_WORDS[token];
      if (val === 100) {
        current = (current === 0 ? 1 : current) * 100;
      } else if (val === 1000 || val === 100000) {
        total += (current === 0 ? 1 : current) * val;
        current = 0;
      } else {
        current += val;
      }
    } else if (found) {
      break;
    }
  }

  if (!found) {
    return null;
  }

  const amount = total + current;
  return amount > 0 ? { amount, matchedPhrase: matchedTokens.join(" ") } : null;
}

function extractAmount(normalizedText: string): {
  amount: number | null;
  amountConfidence: "high" | "low";
  textWithoutAmount: string;
} {
  const matches = Array.from(
    normalizedText.matchAll(/(?:₹\s*)?(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d{1,2})?)/g)
  );

  if (matches.length > 1) {
    // Only accept multiple numbers if "total" explicitly precedes the final amount.
    const totalMatch = normalizedText.match(
      /\btotal\s+(?:is\s+|of\s+|rupees\s+)?(?:₹\s*)?(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d{1,2})?)/i
    );
    if (totalMatch) {
      const parsed = Number.parseFloat(totalMatch[1].replace(/,/g, ""));
      if (Number.isFinite(parsed) && parsed > 0) {
        return {
          amount: parsed,
          amountConfidence: "high",
          textWithoutAmount: normalizedText.replace(totalMatch[0], " "),
        };
      }
    }
    return {
      amount: null,
      amountConfidence: "low",
      textWithoutAmount: normalizedText,
    };
  }

  if (matches.length === 1) {
    const rawNum = matches[0][1].replace(/,/g, "");
    const parsed = Number.parseFloat(rawNum);
    if (Number.isFinite(parsed) && parsed > 0) {
      const textWithoutAmount = normalizedText.replace(matches[0][0], " ");
      return {
        amount: parsed,
        amountConfidence: "high",
        textWithoutAmount,
      };
    }
  }

  const wordMatch = extractEnglishWordNumber(normalizedText);
  if (wordMatch) {
    const escaped = wordMatch.matchedPhrase.replace(/\s+/g, "\\s+");
    const textWithoutAmount = normalizedText.replace(new RegExp(escaped, "i"), " ");
    return {
      amount: wordMatch.amount,
      amountConfidence: "high",
      textWithoutAmount,
    };
  }

  return {
    amount: null,
    amountConfidence: "low",
    textWithoutAmount: normalizedText,
  };
}

function detectTransactionType(text: string): {
  type: TransactionType;
  typeConfidence: "high" | "low";
} {
  const lower = text.toLowerCase();
  for (const kw of PAYMENT_KEYWORDS) {
    if (lower.includes(kw.toLowerCase())) {
      return { type: "payment", typeConfidence: "high" };
    }
  }
  for (const kw of CREDIT_KEYWORDS) {
    if (lower.includes(kw.toLowerCase())) {
      return { type: "credit", typeConfidence: "high" };
    }
  }
  return { type: "credit", typeConfidence: "low" };
}

function extractItemsAndTrimText(text: string): {
  items?: string;
  textWithoutItems: string;
} {
  // Pattern: "<name> took/bought <items>, total ..."
  const tookMatch = text.match(
    /\b(?:took|bought)\s+([^,.\d]+?)(?:,|\btotal\b|\bcredit\b|\bpaid\b|\brupees?\b|$)/i
  );
  if (!tookMatch) {
    return { textWithoutItems: text };
  }

  const rawItems = tookMatch[1]
    .replace(/\b(?:rupees?|rs|credit|udhaar|total)\b/gi, "")
    .trim();

  if (rawItems.length < 2) {
    return { textWithoutItems: text };
  }

  return {
    items: rawItems,
    textWithoutItems: text.replace(tookMatch[0], " "),
  };
}

function extractCustomerName(textWithoutAmount: string): string {
  const cleaned = textWithoutAmount
    .replace(/['’]s\b/gi, "")
    .replace(/[₹.,।!?|/:;'"()\-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .filter((word) => !FILLER_WORDS.has(word.toLowerCase()));

  // Strip stray trailing single-letter Whisper noise tokens (e.g. "Ramesh E")
  while (cleaned.length > 1 && /^[a-z]$/i.test(cleaned[cleaned.length - 1])) {
    cleaned.pop();
  }

  if (cleaned.length === 0) {
    return "";
  }

  return cleaned
    .map((part) => {
      if (/^[a-z]/i.test(part)) {
        return part.charAt(0).toUpperCase() + part.slice(1);
      }
      return part;
    })
    .join(" ")
    .trim();
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    Array<number>(n + 1).fill(0)
  );
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }
  return dp[m][n];
}

function scoreSingleToken(query: string, target: string): number {
  if (query === target) return 1.0;

  const qPhonetic = phoneticKey(query);
  const tPhonetic = phoneticKey(target);
  if (qPhonetic && qPhonetic === tPhonetic) return 0.94;

  const maxLen = Math.max(query.length, target.length);
  const editRatio = 1 - levenshtein(query, target) / maxLen;
  const phoneticRatio =
    qPhonetic && tPhonetic
      ? 1 -
        levenshtein(qPhonetic, tPhonetic) /
          Math.max(qPhonetic.length, tPhonetic.length)
      : 0;

  let prefixBonus = 0;
  if (target.startsWith(query) || query.startsWith(target)) {
    const minLen = Math.min(query.length, target.length);
    if (minLen >= 3) {
      prefixBonus = 0.12;
    }
  }

  return Math.min(0.92, Math.max(editRatio, phoneticRatio) + prefixBonus);
}

function scoreCustomerMatch(query: string, target: string): number {
  const fullScore = scoreSingleToken(query, target);
  const queryTokens = query.split(/\s+/).filter(Boolean);
  const targetTokens = target.split(/\s+/).filter(Boolean);

  if (queryTokens.length === 1 && targetTokens.length > 1) {
    const firstTokenScore = scoreSingleToken(query, targetTokens[0]) * 0.88;
    return Math.max(fullScore, firstTokenScore);
  }

  if (queryTokens.length > 1 && targetTokens.length === 1) {
    const bestTokenScore = Math.max(
      ...queryTokens.map((qt) => scoreSingleToken(qt, targetTokens[0]))
    );
    // Slight penalty for extra tokens so exact multi-word DB names still rank higher
    return Math.max(fullScore, bestTokenScore * 0.85);
  }

  return fullScore;
}

function matchCustomersWithConfidence(
  extractedName: string,
  customers: Customer[]
): {
  exact?: Customer;
  candidates: CustomerCandidate[];
} {
  const query = extractedName.trim().toLowerCase();
  if (!query) {
    return { candidates: [] };
  }

  const exact = customers.find((c) => c.normalizedName === query);

  const scored = customers
    .map((customer) => ({
      customer,
      score:
        exact && customer.id === exact.id
          ? 1.0
          : scoreCustomerMatch(query, customer.normalizedName),
    }))
    .filter((item) => item.score >= 0.72)
    .sort((a, b) => b.score - a.score);

  return { exact, candidates: scored };
}

export function parseVoiceTranscript(
  rawTranscript: string,
  _language: LanguageCode,
  customers: Customer[]
): ParsedTransactionIntent {
  const trimmed = rawTranscript.trim();
  if (!trimmed) {
    return {
      status: "empty",
      customerName: "",
      customerConfidence: 0,
      amount: null,
      amountConfidence: "low",
      type: "credit",
      typeConfidence: "low",
      rawTranscript,
      reason: "No speech detected. Tap to try again.",
    };
  }

  const normalized = normalizeDigits(trimmed);
  const { type, typeConfidence } = detectTransactionType(normalized);
  const { items, textWithoutItems } = extractItemsAndTrimText(normalized);
  const { amount, amountConfidence, textWithoutAmount } =
    extractAmount(textWithoutItems);

  if (amount === null || amountConfidence === "low") {
    const fallbackName = extractCustomerName(textWithoutItems);
    return {
      status: "unclear_amount",
      customerName: fallbackName,
      customerConfidence: fallbackName ? 0.5 : 0,
      amount: null,
      amountConfidence: "low",
      type,
      typeConfidence,
      items,
      rawTranscript,
      reason:
        "Could not verify the exact rupee amount. Please try again or enter manually.",
    };
  }

  const customerName = extractCustomerName(textWithoutAmount);
  if (!customerName || customerName.length < 2) {
    return {
      status: "unclear_name",
      customerName: "",
      customerConfidence: 0,
      amount,
      amountConfidence,
      type,
      typeConfidence,
      items,
      rawTranscript,
      reason:
        "Could not hear the customer name clearly. Please select or type the name.",
    };
  }

  const { exact, candidates } = matchCustomersWithConfidence(
    customerName,
    customers
  );

  const hasHighSimilarityCompetitor =
    exact !== undefined &&
    candidates.some((c) => c.customer.id !== exact.id && c.score >= 0.94);

  if (exact && !hasHighSimilarityCompetitor) {
    return {
      status: "clear",
      customerName: exact.name,
      matchedCustomer: exact,
      customerCandidates: candidates,
      customerConfidence: 1.0,
      amount,
      amountConfidence,
      type,
      typeConfidence,
      items,
      rawTranscript,
    };
  }

  if (candidates.length > 0) {
    return {
      status: "ambiguous_customer",
      customerName,
      candidateCustomers: candidates.map((c) => c.customer),
      customerCandidates: candidates,
      customerConfidence: candidates[0].score,
      amount,
      amountConfidence,
      type,
      typeConfidence,
      items,
      rawTranscript,
      reason:
        candidates.length === 1
          ? `Did you mean "${candidates[0].customer.name}"? Tap to confirm or keep "${customerName}".`
          : `Multiple customers match "${customerName}". Tap the right customer.`,
    };
  }

  return {
    status: "clear",
    customerName,
    customerConfidence: 0.75,
    amount,
    amountConfidence,
    type,
    typeConfidence,
    items,
    rawTranscript,
  };
}
