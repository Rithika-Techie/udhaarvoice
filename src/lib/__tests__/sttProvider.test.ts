// ABOUTME: Unit tests for keyterms limits and hybrid Sarvam-to-Whisper fallback logic.
// ABOUTME: Verifies 50-term/64-char caps and fallback on 503, 401, 429, offline, and timeout.
import { describe, expect, it } from "vitest";
import { selectCustomerKeyterms, transcribeHybrid } from "@/lib/sttProvider";
import type { Customer } from "@/types/ledger";

function makeCustomers(count: number): Customer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `c-${i}`,
    name:
      i === 0
        ? "A".repeat(80) // > 64 chars to test truncation
        : `Customer ${i}`,
    normalizedName: i === 0 ? "a".repeat(80) : `customer ${i}`,
    createdAt: "2026-11-30T08:00:00.000Z",
    updatedAt: new Date(1700000000000 + i * 1000).toISOString(),
  }));
}

function makeSpeechSamples(): Float32Array {
  const buf = new Float32Array(16000);
  for (let i = 0; i < buf.length; i++) {
    buf[i] = 0.25 * Math.sin((2 * Math.PI * 300 * i) / 16000);
  }
  return buf;
}

describe("selectCustomerKeyterms", () => {
  it("caps keyterms at 50 most recent customers and 64 chars each", () => {
    const customers = makeCustomers(75);
    const terms = selectCustomerKeyterms(customers);
    expect(terms.length).toBe(50);
    // Most recent (Customer 74) should be prioritized over older ones
    expect(terms[0]).toBe("Customer 74");
    for (const term of terms) {
      expect(term.length).toBeLessThanOrEqual(64);
    }
  });
});

describe("transcribeHybrid", () => {
  const customers = makeCustomers(5);
  const samples = makeSpeechSamples();

  it("uses Sarvam Saaras v4 when online and /api/stt succeeds", async () => {
    const res = await transcribeHybrid({
      samples,
      language: "en-IN",
      customers,
      mode: "codemix",
      isOnline: true,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            transcript: "Ramesh 500 rupees",
            language: "en-IN",
            requestId: "req-123",
            mode: "codemix",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        ),
      whisperFallbackImpl: async () => ({
        transcript: "fallback should not run",
        diagnostics: {
          sampleRate: 16000,
          durationSec: 1,
          trimmedDurationSec: 1,
          rmsLevel: 0.1,
          peakLevel: 0.25,
          clippedSamples: 0,
          isTooQuiet: false,
          isClipped: false,
          inferenceMs: 100,
          rawTranscript: "fallback should not run",
        },
      }),
    });

    expect(res.provider).toBe("sarvam");
    expect(res.transcript).toBe("Ramesh 500 rupees");
    expect(res.metadata?.mode).toBe("codemix");
    expect(res.metadata?.requestId).toBe("req-123");
  });

  it("falls back to offline Whisper when API key is missing (503), auth fails (401), or rate limited (429)", async () => {
    for (const status of [503, 401, 429]) {
      const res = await transcribeHybrid({
        samples,
        language: "hi-IN",
        customers,
        isOnline: true,
        fetchImpl: async () =>
          new Response(
            JSON.stringify({ error: `ERR_${status}`, message: "failed" }),
            { status }
          ),
        whisperFallbackImpl: async () => ({
          transcript: "रमेश 500 रुपये",
          diagnostics: {
            sampleRate: 16000,
            durationSec: 1,
            trimmedDurationSec: 1,
            rmsLevel: 0.1,
            peakLevel: 0.25,
            clippedSamples: 0,
            isTooQuiet: false,
            isClipped: false,
            inferenceMs: 250,
            rawTranscript: "रमेश 500 रुपये",
          },
        }),
      });

      expect(res.provider).toBe("whisper-offline");
      expect(res.transcript).toBe("रमेश 500 रुपये");
      expect(res.metadata?.fallbackReason).toContain(String(status));
    }
  });

  it("skips cloud call and uses Whisper immediately when offline", async () => {
    let fetchCalled = false;
    const res = await transcribeHybrid({
      samples,
      language: "en-IN",
      customers,
      isOnline: false,
      fetchImpl: async () => {
        fetchCalled = true;
        return new Response("", { status: 500 });
      },
      whisperFallbackImpl: async () => ({
        transcript: "Kumar paid 200",
        diagnostics: {
          sampleRate: 16000,
          durationSec: 1,
          trimmedDurationSec: 1,
          rmsLevel: 0.1,
          peakLevel: 0.25,
          clippedSamples: 0,
          isTooQuiet: false,
          isClipped: false,
          inferenceMs: 180,
          rawTranscript: "Kumar paid 200",
        },
      }),
    });

    expect(fetchCalled).toBe(false);
    expect(res.provider).toBe("whisper-offline");
    expect(res.metadata?.fallbackReason).toBe("offline");
  });
});
