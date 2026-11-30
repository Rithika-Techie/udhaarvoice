// ABOUTME: Parses multilingual voice transcripts into structured credit or payment intents.
// ABOUTME: Supports English, Hindi, Kannada, Tamil, and Telugu with fuzzy customer matching.
import type {
  Customer,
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
  "please",
  "account",
  "khata",
  "rupee",
  "rupees",
  "rs",
  "inr",
  "only",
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

function extractEnglishWordNumber(
  text: string
): { amount: number; matchedPhrase: string } | null {
  const tokens = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);

  let current = 0;
  let total = 0;
  let found = false;
  const matchedTokens: string[] = [];

  for (const token of tokens) {
    if (token in ENGLISH_NUMBER_WORDS) {
      found = true;
      matchedTokens.push(token);
      const val = ENGLISH_NUMBER_WORDS[token];
      if (val === 100) {
        current = (current === 0 ? 1 : current) * 100;
      } else if (val === 1000) {
        total += (current === 0 ? 1 : current) * 1000;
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
  textWithoutAmount: string;
} {
  const numericMatch = normalizedText.match(/(?:₹\s*)?(\d{1,3}(?:,\d{2,3})+|\d+(?:\.\d{1,2})?)/);
  if (numericMatch) {
    const rawNum = numericMatch[1].replace(/,/g, "");
    const parsed = Number.parseFloat(rawNum);
    if (Number.isFinite(parsed) && parsed > 0) {
      const textWithoutAmount = normalizedText.replace(numericMatch[0], " ");
      return { amount: parsed, textWithoutAmount };
    }
  }

  const wordMatch = extractEnglishWordNumber(normalizedText);
  if (wordMatch) {
    const escaped = wordMatch.matchedPhrase.replace(/\s+/g, "\\s+");
    const textWithoutAmount = normalizedText.replace(new RegExp(escaped, "i"), " ");
    return { amount: wordMatch.amount, textWithoutAmount };
  }

  return { amount: null, textWithoutAmount: normalizedText };
}

function detectTransactionType(text: string): TransactionType {
  const lower = text.toLowerCase();
  for (const kw of PAYMENT_KEYWORDS) {
    if (lower.includes(kw.toLowerCase())) {
      return "payment";
    }
  }
  return "credit";
}

function extractCustomerName(textWithoutAmount: string): string {
  const cleaned = textWithoutAmount
    .replace(/[₹.,।!?|/:;'"()\-]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .filter((word) => !FILLER_WORDS.has(word.toLowerCase()));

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

function matchCustomer(
  extractedName: string,
  customers: Customer[]
): {
  exact?: Customer;
  candidates: Customer[];
} {
  const query = extractedName.trim().toLowerCase();
  if (!query) {
    return { candidates: [] };
  }

  const exact = customers.find((c) => c.normalizedName === query);
  if (exact) {
    return { exact, candidates: [exact] };
  }

  const candidates = customers.filter((c) => {
    const target = c.normalizedName;
    if (target.startsWith(query) || query.startsWith(target)) {
      return true;
    }
    if (target.includes(query)) {
      return true;
    }
    const maxDist = Math.max(1, Math.floor(Math.min(query.length, target.length) / 3));
    return levenshtein(query, target) <= maxDist;
  });

  return { candidates };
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
      amount: null,
      type: "credit",
      rawTranscript,
      reason: "No speech detected. Tap to try again.",
    };
  }

  const normalized = normalizeDigits(trimmed);
  const type = detectTransactionType(normalized);
  const { amount, textWithoutAmount } = extractAmount(normalized);

  if (amount === null) {
    const fallbackName = extractCustomerName(normalized);
    return {
      status: "unclear_amount",
      customerName: fallbackName,
      amount: null,
      type,
      rawTranscript,
      reason: "Could not understand the amount. Please try again or enter manually.",
    };
  }

  const customerName = extractCustomerName(textWithoutAmount);
  if (!customerName || customerName.length < 2) {
    return {
      status: "unclear_name",
      customerName: "",
      amount,
      type,
      rawTranscript,
      reason: "Could not hear the customer name clearly. Please select or type the name.",
    };
  }

  const { exact, candidates } = matchCustomer(customerName, customers);
  if (exact) {
    return {
      status: "clear",
      customerName: exact.name,
      matchedCustomer: exact,
      amount,
      type,
      rawTranscript,
    };
  }

  if (candidates.length === 1) {
    return {
      status: "clear",
      customerName: candidates[0].name,
      matchedCustomer: candidates[0],
      amount,
      type,
      rawTranscript,
    };
  }

  if (candidates.length > 1) {
    return {
      status: "ambiguous_customer",
      customerName,
      candidateCustomers: candidates,
      amount,
      type,
      rawTranscript,
      reason: `Multiple customers match "${customerName}". Tap the right customer.`,
    };
  }

  return {
    status: "clear",
    customerName,
    amount,
    type,
    rawTranscript,
  };
}
