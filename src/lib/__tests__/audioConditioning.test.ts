// ABOUTME: Unit tests for 16kHz audio VAD silence trimming, normalization, and clipping checks.
// ABOUTME: Verifies quiet/clipped flags and silence trimming without distorting speech frames.
import { describe, expect, it } from "vitest";
import { conditionAudioForWhisper } from "@/lib/audioConditioning";

describe("conditionAudioForWhisper", () => {
  it("trims leading and trailing silence while preserving speech", () => {
    const sampleRate = 16000;
    const total = sampleRate * 2; // 2 seconds
    const buf = new Float32Array(total);

    // Speech burst from 0.6s to 1.2s
    for (let i = Math.floor(0.6 * sampleRate); i < Math.floor(1.2 * sampleRate); i++) {
      buf[i] = 0.25 * Math.sin((2 * Math.PI * 300 * i) / sampleRate);
    }

    const res = conditionAudioForWhisper(buf, sampleRate);
    expect(res.durationSec).toBeCloseTo(2.0, 1);
    expect(res.trimmedDurationSec).toBeLessThan(1.2);
    expect(res.trimmedDurationSec).toBeGreaterThanOrEqual(0.55);
    expect(res.isTooQuiet).toBe(false);
    expect(res.isClipped).toBe(false);
    // Peak should be normalized up toward ~0.75
    expect(res.conditionedPeak).toBeGreaterThan(0.6);
  });

  it("flags clipped audio accurately", () => {
    const buf = new Float32Array(16000);
    for (let i = 0; i < 50; i++) {
      buf[i] = 1.0;
    }
    const res = conditionAudioForWhisper(buf, 16000);
    expect(res.isClipped).toBe(true);
    expect(res.clippedSamples).toBe(50);
  });

  it("flags silent / too-quiet audio", () => {
    const buf = new Float32Array(16000);
    buf.fill(0.0005);
    const res = conditionAudioForWhisper(buf, 16000);
    expect(res.isTooQuiet).toBe(true);
  });
});
