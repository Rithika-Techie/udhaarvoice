// ABOUTME: Wraps browser Web Speech API for single-utterance tap-to-record recognition.
// ABOUTME: Handles unsupported browsers, mic permissions, empty speech, and network errors.
import type { LanguageCode } from "@/types/ledger";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export type SpeechErrorCode =
  | "unsupported"
  | "permission-denied"
  | "no-speech"
  | "no-mic"
  | "network"
  | "aborted"
  | "unknown";

export interface SpeechSessionCallbacks {
  language: LanguageCode;
  onStart?: () => void;
  onInterimTranscript?: (text: string) => void;
  onFinalTranscript: (text: string) => void;
  onError: (code: SpeechErrorCode, message: string) => void;
  onEnd?: () => void;
}

export function mapSpeechError(error: string): {
  code: SpeechErrorCode;
  message: string;
} {
  switch (error) {
    case "not-allowed":
    case "service-not-allowed":
      return {
        code: "permission-denied",
        message:
          "Microphone access is blocked. Tap the lock/site icon in your browser address bar, allow Microphone, and reload.",
      };
    case "no-speech":
      return {
        code: "no-speech",
        message: "No speech detected. Tap to try again.",
      };
    case "audio-capture":
      return {
        code: "no-mic",
        message:
          "No microphone detected. Check your mic or use the manual entry button below.",
      };
    case "network":
      return {
        code: "network",
        message:
          "Voice recognition needs internet in this browser. You can use manual entry offline.",
      };
    case "aborted":
      return {
        code: "aborted",
        message: "Recording stopped.",
      };
    default:
      return {
        code: "unknown",
        message: "Could not hear clearly. Tap to try again or use manual entry.",
      };
  }
}

export function startSingleSpeechCapture(
  callbacks: SpeechSessionCallbacks
): { stop: () => void; abort: () => void } | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    callbacks.onError(
      "unsupported",
      "Voice recognition is not supported in this browser (works best in Chrome or Edge). Use manual entry below."
    );
    return null;
  }

  const recognition = new Ctor();
  recognition.lang = callbacks.language;
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let finalTranscript = "";
  let deliveredFinal = false;

  recognition.onstart = () => {
    callbacks.onStart?.();
  };

  recognition.onresult = (event) => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      const text = result[0]?.transcript ?? "";
      if (result.isFinal) {
        finalTranscript += ` ${text}`;
      } else {
        interim += text;
      }
    }

    const combined = `${finalTranscript} ${interim}`.trim();
    if (interim && !finalTranscript.trim()) {
      callbacks.onInterimTranscript?.(combined);
    } else if (finalTranscript.trim()) {
      deliveredFinal = true;
      callbacks.onFinalTranscript(finalTranscript.trim());
    }
  };

  recognition.onerror = (event) => {
    const mapped = mapSpeechError(event.error);
    callbacks.onError(mapped.code, mapped.message);
  };

  recognition.onend = () => {
    if (!deliveredFinal && finalTranscript.trim()) {
      deliveredFinal = true;
      callbacks.onFinalTranscript(finalTranscript.trim());
    }
    callbacks.onEnd?.();
  };

  try {
    recognition.start();
  } catch {
    callbacks.onError(
      "unknown",
      "Could not start microphone. Tap again or use manual entry."
    );
    return null;
  }

  return {
    stop: () => recognition.stop(),
    abort: () => recognition.abort(),
  };
}
