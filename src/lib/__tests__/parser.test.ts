// ABOUTME: Unit tests for multilingual voice transaction parsing, phonetics, and amounts.
// ABOUTME: Verifies Indian name matching, 50-10000 amounts, item extraction, and safety guards.
import { describe, expect, it } from "vitest";
import { parseVoiceTranscript, phoneticKey } from "@/lib/parser";
import type { Customer } from "@/types/ledger";

const makeCustomer = (id: string, name: string): Customer => ({
  id,
  name,
  normalizedName: name.toLowerCase(),
  createdAt: "2026-11-30T08:00:00.000Z",
  updatedAt: "2026-11-30T08:00:00.000Z",
});

const customers: Customer[] = [
  makeCustomer("c1", "Ramesh"),
  makeCustomer("c2", "Lakshmi"),
  makeCustomer("c3", "Suresh"),
  makeCustomer("c4", "Kumar"),
  makeCustomer("c5", "Venkatesh"),
  makeCustomer("c6", "Ganesh"),
];

describe("phoneticKey", () => {
  it("normalizes Indian phonetic spelling variations", () => {
    expect(phoneticKey("Ramesh")).toBe(phoneticKey("Rameshh"));
    expect(phoneticKey("Kumar")).toBe(phoneticKey("Kumaar"));
    expect(phoneticKey("Lakshmi")).toBe(phoneticKey("Laxmi"));
  });
});

describe("parseVoiceTranscript", () => {
  it("parses English credit phrases", () => {
    const res1 = parseVoiceTranscript("Ramesh 500 rupees.", "en-IN", customers);
    expect(res1.status).toBe("clear");
    expect(res1.type).toBe("credit");
    expect(res1.amount).toBe(500);
    expect(res1.matchedCustomer?.id).toBe("c1");
    expect(res1.customerConfidence).toBeGreaterThanOrEqual(0.9);

    const res2 = parseVoiceTranscript("Add 300 to Lakshmi", "en-IN", customers);
    expect(res2.status).toBe("clear");
    expect(res2.type).toBe("credit");
    expect(res2.amount).toBe(300);
    expect(res2.matchedCustomer?.id).toBe("c2");

    const res3 = parseVoiceTranscript("Add 100 more to Ramesh", "en-IN", customers);
    expect(res3.status).toBe("clear");
    expect(res3.type).toBe("credit");
    expect(res3.amount).toBe(100);
    expect(res3.matchedCustomer?.id).toBe("c1");

    const res4 = parseVoiceTranscript("At 300 to Lakshmi.", "en-IN", customers);
    expect(res4.status).toBe("clear");
    expect(res4.type).toBe("credit");
    expect(res4.amount).toBe(300);
    expect(res4.matchedCustomer?.id).toBe("c2");
  });

  it("handles trailing Whisper noise tokens like 'Ramesh E' without creating fake customers", () => {
    const res = parseVoiceTranscript("Ramesh E 500 rupees", "en-IN", customers);
    expect(res.status).toBe("clear");
    expect(res.matchedCustomer?.id).toBe("c1");
    expect(res.customerName).toBe("Ramesh");
    expect(res.amount).toBe(500);
  });

  it("distinguishes Ramesh, Ramesh Kumar, and Kumar accurately", () => {
    const db = [
      makeCustomer("c1", "Ramesh"),
      makeCustomer("c2", "Ramesh Kumar"),
      makeCustomer("c3", "Kumar"),
    ];

    const r1 = parseVoiceTranscript("Ramesh 500 rupees credit", "en-IN", db);
    expect(r1.status).toBe("clear");
    expect(r1.matchedCustomer?.id).toBe("c1");

    const r2 = parseVoiceTranscript("Ramesh Kumar 500 rupees", "en-IN", db);
    expect(r2.status).toBe("clear");
    expect(r2.matchedCustomer?.id).toBe("c2");

    const r3 = parseVoiceTranscript("Add 300 rupees to Kumar's account", "en-IN", db);
    expect(r3.status).toBe("clear");
    expect(r3.matchedCustomer?.id).toBe("c3");
    expect(r3.amount).toBe(300);
  });

  it("offers phonetic/fuzzy Indian name candidates without silently converting", () => {
    const r1 = parseVoiceTranscript("Kumaar 200 rupees", "en-IN", customers);
    expect(r1.status).toBe("ambiguous_customer");
    expect(r1.customerName).toBe("Kumaar");
    expect(r1.matchedCustomer).toBeUndefined();
    expect(r1.candidateCustomers?.[0]?.id).toBe("c4");

    const r2 = parseVoiceTranscript("Laxmi paid 500", "en-IN", customers);
    expect(r2.status).toBe("ambiguous_customer");
    expect(r2.customerName).toBe("Laxmi");
    expect(r2.candidateCustomers?.[0]?.id).toBe("c2");
    expect(r2.type).toBe("payment");

    const r3 = parseVoiceTranscript("Venkates 1000", "en-IN", customers);
    expect(r3.status).toBe("ambiguous_customer");
    expect(r3.customerName).toBe("Venkates");
    expect(r3.candidateCustomers?.[0]?.id).toBe("c5");
    expect(r3.amount).toBe(1000);
  });

  it("parses English payment phrases", () => {
    const res1 = parseVoiceTranscript("Ramesh paid 200", "en-IN", customers);
    expect(res1.status).toBe("clear");
    expect(res1.type).toBe("payment");
    expect(res1.amount).toBe(200);
    expect(res1.matchedCustomer?.id).toBe("c1");

    const res2 = parseVoiceTranscript("Lakshmi gave 500 rupees", "en-IN", customers);
    expect(res2.status).toBe("clear");
    expect(res2.type).toBe("payment");
    expect(res2.amount).toBe(500);
    expect(res2.matchedCustomer?.id).toBe("c2");
  });

  it("parses all key rupee amounts from 50 to 10000 accurately", () => {
    const cases: Array<[string, number]> = [
      ["Ramesh 50", 50],
      ["Ramesh 100", 100],
      ["Ramesh 200", 200],
      ["Ramesh 500", 500],
      ["Ramesh 1,000", 1000],
      ["Ramesh 1,500", 1500],
      ["Ramesh 2,000", 2000],
      ["Ramesh 5,000", 5000],
      ["Ramesh 10,000", 10000],
      ["Ramesh fifteen hundred rupees", 1500],
      ["Ramesh one thousand five hundred rupees", 1500],
      ["Ramesh five thousand rupees", 5000],
      ["Ramesh ten thousand rupees", 10000],
    ];

    for (const [phrase, expectedAmount] of cases) {
      const res = parseVoiceTranscript(phrase, "en-IN", customers);
      expect(res.status).toBe("clear");
      expect(res.amount).toBe(expectedAmount);
      expect(res.amountConfidence).toBe("high");
    }
  });

  it("extracts item descriptions when spoken with total", () => {
    const res = parseVoiceTranscript(
      "Ramesh took rice and oil, total 500 rupees, credit.",
      "en-IN",
      customers
    );
    expect(res.status).toBe("clear");
    expect(res.matchedCustomer?.id).toBe("c1");
    expect(res.amount).toBe(500);
    expect(res.type).toBe("credit");
    expect(res.items).toBe("rice and oil");
  });

  it("rejects ambiguous multiple numbers as uncertain amount", () => {
    const res = parseVoiceTranscript("Ramesh 500 5000", "en-IN", customers);
    expect(res.status).toBe("unclear_amount");
    expect(res.amountConfidence).toBe("low");
  });

  it("parses Hindi, Kannada, Tamil, and Telugu credit and payment phrases", () => {
    const hi = parseVoiceTranscript("रमेश 500 रुपये।", "hi-IN", customers);
    expect(hi.status).toBe("ambiguous_customer");
    expect(hi.type).toBe("credit");
    expect(hi.amount).toBe(500);
    expect(hi.customerName).toBe("रमेश");
    expect(hi.candidateCustomers?.[0]?.id).toBe("c1");

    const hiPay = parseVoiceTranscript("रमेश ने 200 दिए", "hi-IN", customers);
    expect(hiPay.status).toBe("ambiguous_customer");
    expect(hiPay.type).toBe("payment");
    expect(hiPay.amount).toBe(200);
    expect(hiPay.candidateCustomers?.[0]?.id).toBe("c1");

    const kn = parseVoiceTranscript("ರಮೇಶ್ 500 ರೂಪಾಯಿ.", "kn-IN", customers);
    expect(kn.status).toBe("ambiguous_customer");
    expect(kn.type).toBe("credit");
    expect(kn.amount).toBe(500);
    expect(kn.customerName).toBe("ರಮೇಶ್");
    expect(kn.candidateCustomers?.[0]?.id).toBe("c1");

    const ta = parseVoiceTranscript("ரமேஷ் 500 ரூபாய்.", "ta-IN", customers);
    expect(ta.status).toBe("ambiguous_customer");
    expect(ta.type).toBe("credit");
    expect(ta.amount).toBe(500);
    expect(ta.customerName).toBe("ரமேஷ்");
    expect(ta.candidateCustomers?.[0]?.id).toBe("c1");

    const te = parseVoiceTranscript("రమేష్ 250 రూపాయలు", "te-IN", customers);
    expect(te.status).toBe("ambiguous_customer");
    expect(te.type).toBe("credit");
    expect(te.amount).toBe(250);
    expect(te.customerName).toBe("రమేష్");
    expect(te.candidateCustomers?.[0]?.id).toBe("c1");
  });

  it("normalizes regional script digits and English number words", () => {
    const hiDigits = parseVoiceTranscript("रमेश ५०० रुपये", "hi-IN", customers);
    expect(hiDigits.amount).toBe(500);

    const words = parseVoiceTranscript("Ramesh five hundred rupees", "en-IN", customers);
    expect(words.status).toBe("clear");
    expect(words.amount).toBe(500);
    expect(words.matchedCustomer?.id).toBe("c1");
  });

  it("allows creating a new customer when name is clear and not yet in list", () => {
    const res = parseVoiceTranscript("Anita 150 rupees", "en-IN", customers);
    expect(res.status).toBe("clear");
    expect(res.matchedCustomer).toBeUndefined();
    expect(res.customerName).toBe("Anita");
    expect(res.amount).toBe(150);
  });

  it("flags ambiguous customers when multiple similar names exist", () => {
    const similarCustomers: Customer[] = [
      makeCustomer("c4", "Ramesh Kumar"),
      makeCustomer("c5", "Ramesh Babu"),
    ];

    const partial = parseVoiceTranscript("Rames 400", "en-IN", similarCustomers);
    expect(partial.status).toBe("ambiguous_customer");
    expect(partial.candidateCustomers?.length).toBe(2);
  });

  it("returns unclear_amount when amount is missing or invalid", () => {
    const res = parseVoiceTranscript("Ramesh rupees", "en-IN", customers);
    expect(res.status).toBe("unclear_amount");
    expect(res.amount).toBeNull();
  });

  it("returns unclear_name when amount is present without a customer name", () => {
    const res = parseVoiceTranscript("Add 500 rupees", "en-IN", customers);
    expect(res.status).toBe("unclear_name");
    expect(res.amount).toBe(500);
  });

  it("returns empty when transcript is blank", () => {
    const res = parseVoiceTranscript("   ", "en-IN", customers);
    expect(res.status).toBe("empty");
    expect(res.typeConfidence).toBe("low");
  });

  it("distinguishes explicit credit/payment keywords from ambiguous type", () => {
    const explicitCredit = parseVoiceTranscript(
      "Ramesh 500 rupees credit",
      "en-IN",
      customers
    );
    expect(explicitCredit.type).toBe("credit");
    expect(explicitCredit.typeConfidence).toBe("high");

    const explicitPayment = parseVoiceTranscript(
      "Ramesh paid 200",
      "en-IN",
      customers
    );
    expect(explicitPayment.type).toBe("payment");
    expect(explicitPayment.typeConfidence).toBe("high");

    const ambiguousType = parseVoiceTranscript(
      "Ramesh 500 rupees",
      "en-IN",
      customers
    );
    expect(ambiguousType.type).toBe("credit");
    expect(ambiguousType.typeConfidence).toBe("low");
  });

  it("matches Indian-script customer transcripts against Latin customer records as candidates", () => {
    const db = [
      makeCustomer("c1", "Ramesh"),
      makeCustomer("c2", "Lakshmi"),
      makeCustomer("c3", "Suresh"),
      makeCustomer("c4", "Kumar"),
      makeCustomer("c5", "Meena"),
      makeCustomer("c6", "Ramesh Kumar"),
      makeCustomer("c7", "Priya"),
    ];

    const knRamesh = parseVoiceTranscript("ರಮೇಶ್ 500 ರೂಪಾಯಿ", "kn-IN", db);
    expect(knRamesh.candidateCustomers?.[0]?.name).toBe("Ramesh");
    expect(knRamesh.amount).toBe(500);

    const knMulti = parseVoiceTranscript("ರಮೇಶ್ ಕುಮಾರ್ 1000 ರೂಪಾಯಿ", "kn-IN", db);
    expect(knMulti.candidateCustomers?.[0]?.name).toBe("Ramesh Kumar");
    expect(knMulti.amount).toBe(1000);

    const taLakshmi = parseVoiceTranscript("லக்ஷ்மி 250 ரூபாய்", "ta-IN", db);
    expect(taLakshmi.candidateCustomers?.[0]?.name).toBe("Lakshmi");

    const hiSuresh = parseVoiceTranscript("सुरेश ने 200 रुपये दिए", "hi-IN", db);
    expect(hiSuresh.candidateCustomers?.[0]?.name).toBe("Suresh");
    expect(hiSuresh.type).toBe("payment");

    const teMeena = parseVoiceTranscript("మీనా 300 రూపాయలు", "te-IN", db);
    expect(teMeena.candidateCustomers?.[0]?.name).toBe("Meena");

    const pia = parseVoiceTranscript("Pia 200 rupees", "en-IN", db);
    expect(pia.candidateCustomers?.[0]?.name).toBe("Priya");

    const wordAnd1 = parseVoiceTranscript(
      "Meena paid one hundred and fifty rupees.",
      "en-IN",
      db
    );
    expect(wordAnd1.matchedCustomer?.name).toBe("Meena");
    expect(wordAnd1.amount).toBe(150);
    expect(wordAnd1.type).toBe("payment");

    const wordAnd2 = parseVoiceTranscript(
      "Lakshmi two hundred and fifty rupees.",
      "en-IN",
      db
    );
    expect(wordAnd2.matchedCustomer?.name).toBe("Lakshmi");
    expect(wordAnd2.amount).toBe(250);
  });

  it("excludes Latinized Indian currency and action words from extracted customer names", () => {
    const db = [
      makeCustomer("c1", "Ramesh"),
      makeCustomer("c2", "Suresh"),
      makeCustomer("c3", "Karthik"),
      makeCustomer("c4", "Deepak"),
    ];

    const hiTranslit = parseVoiceTranscript(
      "Suresh ne 200 rupaye diye",
      "hi-IN",
      db
    );
    expect(hiTranslit.matchedCustomer?.name).toBe("Suresh");
    expect(hiTranslit.amount).toBe(200);
    expect(hiTranslit.type).toBe("payment");

    const taTranslit = parseVoiceTranscript(
      "Karthik 500 roopai koduthar",
      "ta-IN",
      db
    );
    expect(taTranslit.matchedCustomer?.name).toBe("Karthik");
    expect(taTranslit.amount).toBe(500);
    expect(taTranslit.type).toBe("payment");

    const knTranslit = parseVoiceTranscript(
      "Deepak 300 roopayi kottaru",
      "kn-IN",
      db
    );
    expect(knTranslit.matchedCustomer?.name).toBe("Deepak");
    expect(knTranslit.amount).toBe(300);
    expect(knTranslit.type).toBe("payment");
  });

  it("extracts Hindi/Indic spoken number words without leaking them into customer names", () => {
    const db = [makeCustomer("c1", "Ramesh"), makeCustomer("c2", "Meena")];

    const hiWords = parseVoiceTranscript(
      "Ramesh paanch sau rupaye",
      "hi-IN",
      db
    );
    expect(hiWords.matchedCustomer?.name).toBe("Ramesh");
    expect(hiWords.amount).toBe(500);

    const hiNativeWords = parseVoiceTranscript(
      "मीना दो सौ रुपये",
      "hi-IN",
      db
    );
    expect(hiNativeWords.candidateCustomers?.[0]?.name).toBe("Meena");
    expect(hiNativeWords.amount).toBe(200);
  });

  it("does not drop legitimate names that contain short substrings", () => {
    const db = [
      makeCustomer("c1", "Arjun"),
      makeCustomer("c2", "Anitha"),
      makeCustomer("c3", "Venkatesh"),
    ];

    const res = parseVoiceTranscript("Venkatesh 1,500 rupees credit", "en-IN", db);
    expect(res.matchedCustomer?.name).toBe("Venkatesh");
    expect(res.amount).toBe(1500);
    expect(res.type).toBe("credit");
  });

  it("includes homophone customers as candidates instead of short-circuiting on exact match", () => {
    const db = [
      makeCustomer("c1", "Anita"),
      makeCustomer("c2", "Anitha"),
      makeCustomer("c3", "Santosh"),
      makeCustomer("c4", "Santhosh"),
    ];

    const res1 = parseVoiceTranscript("Anita 500 rupees credit", "en-IN", db);
    expect(res1.status).toBe("ambiguous_customer");
    expect(res1.matchedCustomer).toBeUndefined();
    expect(res1.candidateCustomers?.map((c) => c.name)).toEqual([
      "Anita",
      "Anitha",
    ]);

    const res2 = parseVoiceTranscript("Santosh paid 200", "en-IN", db);
    expect(res2.status).toBe("ambiguous_customer");
    expect(res2.candidateCustomers?.map((c) => c.name)).toEqual([
      "Santosh",
      "Santhosh",
    ]);
  });
});
