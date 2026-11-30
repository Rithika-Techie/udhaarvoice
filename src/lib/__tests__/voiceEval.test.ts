// ABOUTME: Unit tests for the 32-name Indian dataset and voice evaluation report metrics.
// ABOUTME: Verifies separate field, language, and noise-condition accuracy aggregations.
import { describe, expect, it } from "vitest";
import {
  buildIndianTestCustomers,
  computeVoiceEvalReport,
  evaluateRealRecording,
  INDIAN_TEST_CUSTOMER_NAMES,
} from "@/lib/voiceEval";

describe("voiceEval", () => {
  it("contains at least 30 Indian customer names", () => {
    expect(INDIAN_TEST_CUSTOMER_NAMES.length).toBeGreaterThanOrEqual(30);
    const db = buildIndianTestCustomers();
    expect(db.length).toBe(INDIAN_TEST_CUSTOMER_NAMES.length);
  });

  it("evaluates recordings and separates metrics by language and noise", () => {
    const db = buildIndianTestCustomers();
    const run1 = evaluateRealRecording({
      language: "en-IN",
      noiseCondition: "quiet",
      micDistance: "15cm",
      expectedPhrase: "Ramesh 500 rupees",
      expectedCustomer: "Ramesh",
      expectedAmount: 500,
      expectedType: "credit",
      actualTranscript: "Ramesh 500 rupees.",
      customers: db,
    });

    expect(run1.completeMatched).toBe(true);
    expect(run1.nameMatched).toBe(true);
    expect(run1.amountMatched).toBe(true);
    expect(run1.typeMatched).toBe(true);

    const run2 = evaluateRealRecording({
      language: "en-IN",
      noiseCondition: "fan",
      micDistance: "30cm",
      expectedPhrase: "Anitha paid 200",
      expectedCustomer: "Anitha",
      expectedAmount: 200,
      expectedType: "payment",
      actualTranscript: "Aneetha paid 200",
      customers: db,
    });

    // Phonetic match offers Anitha as candidate without silently overwriting
    expect(run2.nameInCandidates).toBe(true);
    expect(run2.amountMatched).toBe(true);
    expect(run2.typeMatched).toBe(true);

    const report = computeVoiceEvalReport([run1, run2]);
    expect(report.overall.total).toBe(2);
    expect(report.overall.amountPct).toBe(100);
    expect(report.byLanguage["en-IN"].total).toBe(2);
    expect(report.byLanguage["hi-IN"].total).toBe(0);
    expect(report.byNoise.quiet.completePct).toBe(100);
  });
});
