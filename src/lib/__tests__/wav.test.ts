// ABOUTME: Unit tests for 16kHz mono PCM WAV encoding and header validation.
// ABOUTME: Verifies valid WAV generation and rejection of invalid channels or sample rates.
import { describe, expect, it } from "vitest";
import { encodePcm16Wav, validatePcm16Wav } from "@/lib/wav";

describe("wav", () => {
  it("encodes and validates a 16kHz mono PCM16 WAV buffer", () => {
    const samples = new Float32Array(16000); // 1 second
    samples[100] = 0.5;
    const wav = encodePcm16Wav(samples, 16000);
    const check = validatePcm16Wav(wav);
    expect(check.valid).toBe(true);
    expect(check.sampleRate).toBe(16000);
    expect(check.channels).toBe(1);
    expect(check.durationSec).toBeCloseTo(1.0, 2);
  });

  it("rejects non-RIFF buffers and wrong sample rates", () => {
    const bad = new ArrayBuffer(64);
    expect(validatePcm16Wav(bad).valid).toBe(false);

    const wav44k = encodePcm16Wav(new Float32Array(44100), 44100);
    const check = validatePcm16Wav(wav44k);
    expect(check.valid).toBe(false);
    expect(check.reason).toContain("16000");
  });

  it("rejects empty or too-short audio under 0.1s", () => {
    const tiny = encodePcm16Wav(new Float32Array(400), 16000); // 0.025s
    const check = validatePcm16Wav(tiny);
    expect(check.valid).toBe(false);
  });
});
