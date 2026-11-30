// ABOUTME: Unit tests for offline speech error mapping and model byte size formatting.
// ABOUTME: Verifies model-not-installed, mic permission, no-mic, and empty-speech messages.
import { describe, expect, it } from "vitest";
import { formatBytes, mapSpeechError } from "@/lib/speech";

describe("mapSpeechError", () => {
  it("maps MODEL_NOT_INSTALLED to clear setup instruction", () => {
    const res = mapSpeechError("MODEL_NOT_INSTALLED");
    expect(res.code).toBe("model-not-installed");
    expect(res.message.toLowerCase()).toContain("not installed");
  });

  it("maps NotAllowedError to clear browser permission instruction", () => {
    const res = mapSpeechError("NotAllowedError");
    expect(res.code).toBe("permission-denied");
    expect(res.message.toLowerCase()).toContain("microphone");
  });

  it("maps NO_SPEECH_DETECTED to exact prompt", () => {
    const res = mapSpeechError("NO_SPEECH_DETECTED");
    expect(res.code).toBe("no-speech");
    expect(res.message).toBe("No speech detected. Tap to try again.");
  });

  it("maps NotFoundError to no-mic fallback guidance", () => {
    const res = mapSpeechError("NotFoundError");
    expect(res.code).toBe("no-mic");
    expect(res.message.toLowerCase()).toContain("manual");
  });
});

describe("formatBytes", () => {
  it("formats megabytes cleanly", () => {
    expect(formatBytes(81_200_000)).toBe("77.4 MB");
    expect(formatBytes(0)).toBe("0 B");
  });
});
