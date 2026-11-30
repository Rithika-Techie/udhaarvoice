// ABOUTME: Unit tests for the 32-name Indian dataset, presets, and evaluation metrics.
// ABOUTME: Verifies order-aware word accuracy, payment presets, and language/noise buckets.
import { describe, expect, it } from "vitest";
import {
  buildDefaultExpectedPhrase,
  buildIndianTestCustomers,
  computeVoiceEvalReport,
  computeWordOverlapRate,
  evaluateRealRecording,
  INDIAN_TEST_CUSTOMER_NAMES,
  PRESET_EVAL_CASES,
} from "@/lib/voiceEval";

describe("voiceEval", () => {
  it("contains at least 30 Indian customer names and presets for all 5 languages", () => {
    expect(INDIAN_TEST_CUSTOMER_NAMES.length).toBeGreaterThanOrEqual(30);
    const db = buildIndianTestCustomers();
    expect(db.length).toBe(INDIAN_TEST_CUSTOMER_NAMES.length);

    const langs = new Set(PRESET_EVAL_CASES.map((p) => p.language));
    expect(langs.size).toBe(5);
    expect(PRESET_EVAL_CASES.some((p) => p.type === "payment")).toBe(true);
    expect(PRESET_EVAL_CASES.some((p) => p.type === "credit")).toBe(true);
  });

  it("computes order-aware and duplicate-aware word accuracy", () => {
    expect(computeWordOverlapRate("Ramesh 500 rupees", "Ramesh 500 rupees")).toBe(100);
    // Repeated/extra tokens must lower accuracy instead of staying 100%
    expect(
      computeWordOverlapRate(
        "Ramesh 500 rupees",
        "Ramesh Ramesh 500 500 rupees rupees"
      )
    ).toBeLessThan(100);
    // Reversed word order must score lower than exact order
    expect(
      computeWordOverlapRate("Ramesh paid 200", "200 paid Ramesh")
    ).toBeLessThan(100);
  });

  it("builds synchronized default expected phrases for credit and payment", () => {
    expect(buildDefaultExpectedPhrase("en-IN", "Kumar", 200, "payment")).toBe(
      "Kumar paid 200 rupees"
    );
    expect(buildDefaultExpectedPhrase("en-IN", "Lakshmi", 500, "credit")).toBe(
      "Lakshmi 500 rupees credit"
    );
    expect(buildDefaultExpectedPhrase("hi-IN", "सुरेश", 200, "payment")).toBe(
      "सुरेश ने 200 रुपये दिए"
    );
  });

  it("evaluates credit and payment recordings independently by language and noise", () => {
    const db = buildIndianTestCustomers();
    const run1 = evaluateRealRecording({
      language: "en-IN",
      noiseCondition: "quiet",
      micDistance: "15cm",
      expectedPhrase: "Ramesh 500 rupees credit",
      expectedCustomer: "Ramesh",
      expectedAmount: 500,
      expectedType: "credit",
      actualTranscript: "Ramesh 500 rupees credit.",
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
      expectedPhrase: "Anitha paid 200 rupees",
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
    expect(report.overall.typePct).toBe(100);
    expect(report.byLanguage["en-IN"].total).toBe(2);
    expect(report.byLanguage["hi-IN"].total).toBe(0);
    expect(report.byNoise.quiet.completePct).toBe(100);
  });

  it("aggregates byProviderMode, tracks failed provider runs, and stays backward compatible with legacy records", () => {
    const db = buildIndianTestCustomers();

    const sarvamPass = evaluateRealRecording({
      language: "en-IN",
      noiseCondition: "quiet",
      micDistance: "15cm",
      expectedPhrase: "Ramesh 500 rupees credit",
      expectedCustomer: "Ramesh",
      expectedAmount: 500,
      expectedType: "credit",
      actualTranscript: "Ramesh 500 rupees credit",
      customers: db,
      providerMode: "sarvam:codemix",
      durationMs: 850,
    });

    const sarvamFailed = evaluateRealRecording({
      language: "en-IN",
      noiseCondition: "quiet",
      micDistance: "15cm",
      expectedPhrase: "Ramesh 500 rupees credit",
      expectedCustomer: "Ramesh",
      expectedAmount: 500,
      expectedType: "credit",
      actualTranscript: "",
      customers: db,
      providerMode: "sarvam:transcribe",
      durationMs: 120,
      error: "HTTP 429 rate limit",
    });

    // Legacy record without providerMode / error fields
    const legacyRun = evaluateRealRecording({
      language: "en-IN",
      noiseCondition: "fan",
      micDistance: "30cm",
      expectedPhrase: "Kumar paid 200 rupees",
      expectedCustomer: "Kumar",
      expectedAmount: 200,
      expectedType: "payment",
      actualTranscript: "Kumar paid 200 rupees",
      customers: db,
    });

    const report = computeVoiceEvalReport([sarvamPass, sarvamFailed, legacyRun]);
    expect(report.overall.total).toBe(3);
    expect(report.overall.errorCount).toBe(1);
    expect(report.byProviderMode["sarvam:codemix"].total).toBe(1);
    expect(report.byProviderMode["sarvam:codemix"].completePct).toBe(100);
    expect(report.byProviderMode["sarvam:transcribe"].total).toBe(1);
    expect(report.byProviderMode["sarvam:transcribe"].errorCount).toBe(1);
    expect(report.byProviderMode["sarvam:transcribe"].completePct).toBe(0);
    expect(report.byProviderMode["whisper-offline"].total).toBe(0);
  });
});
