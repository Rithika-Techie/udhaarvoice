// ABOUTME: Unit tests for multilingual voice transaction parsing across 5 Indian languages.
// ABOUTME: Tests credit/payment detection, numeral normalization, fuzzy matching, and error cases.
import { describe, expect, it } from "vitest";
import { parseVoiceTranscript } from "@/lib/parser";
import type { Customer } from "@/types/ledger";

const customers: Customer[] = [
  {
    id: "c1",
    name: "Ramesh",
    normalizedName: "ramesh",
    createdAt: "2026-11-30T08:00:00.000Z",
    updatedAt: "2026-11-30T08:00:00.000Z",
  },
  {
    id: "c2",
    name: "Lakshmi",
    normalizedName: "lakshmi",
    createdAt: "2026-11-30T08:00:00.000Z",
    updatedAt: "2026-11-30T08:00:00.000Z",
  },
  {
    id: "c3",
    name: "Suresh",
    normalizedName: "suresh",
    createdAt: "2026-11-30T08:00:00.000Z",
    updatedAt: "2026-11-30T08:00:00.000Z",
  },
];

describe("parseVoiceTranscript", () => {
  it("parses English credit phrases", () => {
    const res1 = parseVoiceTranscript("Ramesh 500 rupees.", "en-IN", customers);
    expect(res1.status).toBe("clear");
    expect(res1.type).toBe("credit");
    expect(res1.amount).toBe(500);
    expect(res1.matchedCustomer?.id).toBe("c1");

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

  it("parses Hindi, Kannada, Tamil, and Telugu credit and payment phrases", () => {
    const hi = parseVoiceTranscript("रमेश 500 रुपये।", "hi-IN", customers);
    expect(hi.status).toBe("clear");
    expect(hi.type).toBe("credit");
    expect(hi.amount).toBe(500);
    expect(hi.customerName).toBe("रमेश");

    const hiPay = parseVoiceTranscript("रमेश ने 200 दिए", "hi-IN", customers);
    expect(hiPay.status).toBe("clear");
    expect(hiPay.type).toBe("payment");
    expect(hiPay.amount).toBe(200);

    const kn = parseVoiceTranscript("ರಮೇಶ್ 500 ರೂಪಾಯಿ.", "kn-IN", customers);
    expect(kn.status).toBe("clear");
    expect(kn.type).toBe("credit");
    expect(kn.amount).toBe(500);
    expect(kn.customerName).toBe("ರಮೇಶ್");

    const ta = parseVoiceTranscript("ரமேஷ் 500 ரூபாய்.", "ta-IN", customers);
    expect(ta.status).toBe("clear");
    expect(ta.type).toBe("credit");
    expect(ta.amount).toBe(500);
    expect(ta.customerName).toBe("ரமேஷ்");

    const te = parseVoiceTranscript("రమేష్ 250 రూపాయలు", "te-IN", customers);
    expect(te.status).toBe("clear");
    expect(te.type).toBe("credit");
    expect(te.amount).toBe(250);
    expect(te.customerName).toBe("రమేష్");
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
      ...customers,
      {
        id: "c4",
        name: "Ramesh Kumar",
        normalizedName: "ramesh kumar",
        createdAt: "2026-11-30T08:00:00.000Z",
        updatedAt: "2026-11-30T08:00:00.000Z",
      },
      {
        id: "c5",
        name: "Ramesh Babu",
        normalizedName: "ramesh babu",
        createdAt: "2026-11-30T08:00:00.000Z",
        updatedAt: "2026-11-30T08:00:00.000Z",
      },
    ];

    const res = parseVoiceTranscript("Ramesh 400", "en-IN", similarCustomers);
    expect(res.status).toBe("clear");
    expect(res.matchedCustomer?.id).toBe("c1");

    const partial = parseVoiceTranscript("Rames 400", "en-IN", [
      similarCustomers[3],
      similarCustomers[4],
    ]);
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
  });
});
