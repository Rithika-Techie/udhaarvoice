// ABOUTME: Unit tests for Web Speech API error mapping to shopkeeper-friendly messages.
// ABOUTME: Ensures permission denied, empty speech, and offline network errors map clearly.
import { describe, expect, it } from "vitest";
import { mapSpeechError } from "@/lib/speech";

describe("mapSpeechError", () => {
  it("maps permission denied to clear browser instruction", () => {
    const res = mapSpeechError("not-allowed");
    expect(res.code).toBe("permission-denied");
    expect(res.message.toLowerCase()).toContain("microphone");
  });

  it("maps no-speech to exact prompt", () => {
    const res = mapSpeechError("no-speech");
    expect(res.code).toBe("no-speech");
    expect(res.message).toBe("No speech detected. Tap to try again.");
  });

  it("maps network error to offline manual fallback guidance", () => {
    const res = mapSpeechError("network");
    expect(res.code).toBe("network");
    expect(res.message.toLowerCase()).toContain("manual");
  });
});
