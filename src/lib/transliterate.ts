// ABOUTME: Transliterates Devanagari, Kannada, Tamil, and Telugu text into Latin phonetics.
// ABOUTME: Enables matching Indian-script STT transcripts against Latin-script customer names.

interface ScriptSpec {
  start: number;
  end: number;
  virama: number;
  anusvara: number;
  visarga: number;
  vowels: Record<number, string>;
  matras: Record<number, string>;
  consonants: Record<number, string>;
}

function buildIndicSpec(
  base: number,
  overrides: {
    vowels?: Record<number, string>;
    matras?: Record<number, string>;
    consonants?: Record<number, string>;
  } = {}
): ScriptSpec {
  const vowels: Record<number, string> = {
    [base + 0x05]: "a",
    [base + 0x06]: "a",
    [base + 0x07]: "i",
    [base + 0x08]: "i",
    [base + 0x09]: "u",
    [base + 0x0a]: "u",
    [base + 0x0b]: "ru",
    [base + 0x0e]: "e",
    [base + 0x0f]: "e",
    [base + 0x10]: "ai",
    [base + 0x12]: "o",
    [base + 0x13]: "o",
    [base + 0x14]: "au",
    ...overrides.vowels,
  };

  const matras: Record<number, string> = {
    [base + 0x3e]: "a",
    [base + 0x3f]: "i",
    [base + 0x40]: "i",
    [base + 0x41]: "u",
    [base + 0x42]: "u",
    [base + 0x43]: "ru",
    [base + 0x46]: "e",
    [base + 0x47]: "e",
    [base + 0x48]: "ai",
    [base + 0x4a]: "o",
    [base + 0x4b]: "o",
    [base + 0x4c]: "au",
    ...overrides.matras,
  };

  const consonants: Record<number, string> = {
    [base + 0x15]: "k",
    [base + 0x16]: "kh",
    [base + 0x17]: "g",
    [base + 0x18]: "gh",
    [base + 0x19]: "ng",
    [base + 0x1a]: "ch",
    [base + 0x1b]: "chh",
    [base + 0x1c]: "j",
    [base + 0x1d]: "jh",
    [base + 0x1e]: "ny",
    [base + 0x1f]: "t",
    [base + 0x20]: "th",
    [base + 0x21]: "d",
    [base + 0x22]: "dh",
    [base + 0x23]: "n",
    [base + 0x24]: "t",
    [base + 0x25]: "th",
    [base + 0x26]: "d",
    [base + 0x27]: "dh",
    [base + 0x28]: "n",
    [base + 0x2a]: "p",
    [base + 0x2b]: "ph",
    [base + 0x2c]: "b",
    [base + 0x2d]: "bh",
    [base + 0x2e]: "m",
    [base + 0x2f]: "y",
    [base + 0x30]: "r",
    [base + 0x31]: "r",
    [base + 0x32]: "l",
    [base + 0x33]: "l",
    [base + 0x34]: "zh",
    [base + 0x35]: "v",
    [base + 0x36]: "sh",
    [base + 0x37]: "sh",
    [base + 0x38]: "s",
    [base + 0x39]: "h",
    ...overrides.consonants,
  };

  return {
    start: base,
    end: base + 0x7f,
    virama: base + 0x4d,
    anusvara: base + 0x02,
    visarga: base + 0x03,
    vowels,
    matras,
    consonants,
  };
}

const SCRIPTS: ScriptSpec[] = [
  // Devanagari (Hindi)
  buildIndicSpec(0x0900, {
    consonants: {
      0x091a: "ch",
      0x0958: "k",
      0x0959: "kh",
      0x095a: "g",
      0x095b: "z",
      0x095c: "d",
      0x095d: "dh",
      0x095e: "f",
    },
  }),
  // Tamil (0x0B80) - Tamil uses 'ச' (0x0B9A) often as 's' and has alveolar 'ன' (0x0BA9)
  buildIndicSpec(0x0b80, {
    consonants: {
      0x0b9a: "s",
      0x0ba3: "n",
      0x0ba9: "n",
      0x0bb1: "r",
    },
  }),
  // Telugu (0x0C00)
  buildIndicSpec(0x0c00),
  // Kannada (0x0C80)
  buildIndicSpec(0x0c80),
];

function findScript(code: number): ScriptSpec | undefined {
  return SCRIPTS.find((s) => code >= s.start && code <= s.end);
}

export function transliterateToLatin(input: string): string {
  const chars = Array.from(input);
  let out = "";

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const code = ch.charCodeAt(0);
    const spec = findScript(code);

    if (!spec) {
      out += ch.toLowerCase();
      continue;
    }

    if (code in spec.vowels) {
      out += spec.vowels[code];
      continue;
    }

    if (code === spec.anusvara) {
      out += "m";
      continue;
    }

    if (code === spec.visarga) {
      out += "h";
      continue;
    }

    if (code in spec.consonants) {
      const baseConsonant = spec.consonants[code];
      const nextCode = i + 1 < chars.length ? chars[i + 1].charCodeAt(0) : -1;

      if (nextCode === spec.virama) {
        out += baseConsonant;
        i += 1;
      } else if (nextCode in spec.matras) {
        out += baseConsonant + spec.matras[nextCode];
        i += 1;
      } else {
        // Inherent 'a' unless at end of word (schwa deletion for Indian names)
        const nextIsWordBoundary =
          nextCode === -1 ||
          chars[i + 1] === " " ||
          !findScript(nextCode);
        out += nextIsWordBoundary ? baseConsonant : `${baseConsonant}a`;
      }
      continue;
    }

    // Skip stray combining marks like nukta/chandrabindu not handled above
  }

  return out.replace(/\s+/g, " ").trim();
}
