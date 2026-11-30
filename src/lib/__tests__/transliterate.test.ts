// ABOUTME: Unit tests for Indic-to-Latin transliteration across 4 Indian scripts.
// ABOUTME: Verifies Devanagari, Kannada, Tamil, and Telugu customer names map to Latin phonetics.
import { describe, expect, it } from "vitest";
import { transliterateToLatin } from "@/lib/transliterate";

describe("transliterateToLatin", () => {
  it("transliterates Devanagari customer names", () => {
    expect(transliterateToLatin("रमेश")).toBe("ramesh");
    expect(transliterateToLatin("रमेश कुमार")).toBe("ramesh kumar");
    expect(transliterateToLatin("लक्ष्मी")).toBe("lakshmi");
    expect(transliterateToLatin("सुरेश")).toBe("suresh");
    expect(transliterateToLatin("कुमार")).toBe("kumar");
    expect(transliterateToLatin("मीना")).toBe("mina");
  });

  it("transliterates Kannada customer names", () => {
    expect(transliterateToLatin("ರಮೇಶ್")).toBe("ramesh");
    expect(transliterateToLatin("ರಮೇಶ್ ಕುಮಾರ್")).toBe("ramesh kumar");
    expect(transliterateToLatin("ಲಕ್ಷ್ಮಿ")).toBe("lakshmi");
    expect(transliterateToLatin("ಸುರೇಶ್")).toBe("suresh");
    expect(transliterateToLatin("ಕುಮಾರ್")).toBe("kumar");
    expect(transliterateToLatin("ಮೀನಾ")).toBe("mina");
  });

  it("transliterates Tamil customer names", () => {
    expect(transliterateToLatin("ரமேஷ்")).toBe("ramesh");
    expect(transliterateToLatin("லக்ஷ்மி")).toBe("lakshmi");
    expect(transliterateToLatin("சுரேஷ்")).toBe("suresh");
    expect(transliterateToLatin("குமார்")).toBe("kumar");
    expect(transliterateToLatin("மீனா")).toBe("mina");
  });

  it("transliterates Telugu customer names", () => {
    expect(transliterateToLatin("రమేష్")).toBe("ramesh");
    expect(transliterateToLatin("లక్ష్మి")).toBe("lakshmi");
    expect(transliterateToLatin("సురేష్")).toBe("suresh");
    expect(transliterateToLatin("కుమార్")).toBe("kumar");
    expect(transliterateToLatin("మీనా")).toBe("mina");
  });

  it("preserves ASCII Latin text cleanly", () => {
    expect(transliterateToLatin("Ramesh Kumar")).toBe("ramesh kumar");
  });
});
