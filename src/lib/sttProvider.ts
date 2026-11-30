// ABOUTME: Provides a unified STT provider interface routing between Sarvam and offline Whisper.
// ABOUTME: Enforces 50-keyterm/64-char limits, WAV validation, and automatic offline fallback.
import { conditionAudioForWhisper } from "@/lib/audioConditioning";
import {
  transcribeAudioSamples,
  type TranscriptionWithDiagnostics,
} from "@/lib/speech";
import { encodePcm16Wav, validatePcm16Wav } from "@/lib/wav";
import type { AudioDiagnostics, Customer, LanguageCode } from "@/types/ledger";

export type SarvamMode = "transcribe" | "codemix" | "translit";
export type ProviderPreference = "hybrid" | "offline-only";
export type TranscriptionProvider = "sarvam" | "whisper-offline";

export interface TranscriptionResult {
  transcript: string;
  provider: TranscriptionProvider;
  language?: string;
  durationMs: number;
  error?: string;
  diagnostics?: AudioDiagnostics;
  metadata?: {
    mode?: SarvamMode;
    fallbackReason?: string;
    requestId?: string;
  };
}

const MAX_KEYTERMS = 50;
const MAX_KEYTERM_CHARS = 64;

export function selectCustomerKeyterms(customers: Customer[]): string[] {
  const sorted = [...customers].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  );
  const seen = new Set<string>();
  const keyterms: string[] = [];

  for (const c of sorted) {
    const trimmed = c.name.trim().slice(0, MAX_KEYTERM_CHARS);
    if (trimmed.length < 2) continue;
    const norm = trimmed.toLowerCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    keyterms.push(trimmed);
    if (keyterms.length >= MAX_KEYTERMS) break;
  }

  return keyterms;
}

export interface HybridTranscribeParams {
  samples: Float32Array;
  language: LanguageCode;
  sarvamLanguageCode?: LanguageCode | "unknown";
  customers: Customer[];
  mode?: SarvamMode;
  preference?: ProviderPreference;
  isOnline?: boolean;
  fetchImpl?: typeof fetch;
  whisperFallbackImpl?: (
    samples: Float32Array,
    language: LanguageCode
  ) => Promise<TranscriptionWithDiagnostics>;
}

export async function transcribeSarvamCloudOnly(params: {
  samples: Float32Array;
  language: LanguageCode;
  sarvamLanguageCode?: LanguageCode | "unknown";
  customers: Customer[];
  mode: SarvamMode;
  fetchImpl?: typeof fetch;
}): Promise<TranscriptionResult> {
  const conditioned = conditionAudioForWhisper(params.samples, 16000);
  if (conditioned.isTooQuiet) {
    return {
      transcript: "",
      provider: "sarvam",
      language: params.language,
      durationMs: 0,
      error: "No speech detected (audio too quiet).",
      metadata: { mode: params.mode },
    };
  }

  const isOnline =
    typeof navigator !== "undefined" ? navigator.onLine : true;
  if (!isOnline) {
    return {
      transcript: "",
      provider: "sarvam",
      language: params.language,
      durationMs: 0,
      error: "Browser is offline.",
      metadata: { mode: params.mode },
    };
  }

  const wavBuffer = encodePcm16Wav(conditioned.samples, 16000);
  const wavCheck = validatePcm16Wav(wavBuffer);
  if (!wavCheck.valid) {
    return {
      transcript: "",
      provider: "sarvam",
      language: params.language,
      durationMs: 0,
      error: wavCheck.reason ?? "Invalid WAV audio.",
      metadata: { mode: params.mode },
    };
  }

  const fetchFn = params.fetchImpl ?? fetch;
  const startedAt = Date.now();
  try {
    const form = new FormData();
    form.append(
      "file",
      new Blob([wavBuffer], { type: "audio/wav" }),
      "recording.wav"
    );
    form.append("mode", params.mode);
    form.append("language_code", params.sarvamLanguageCode ?? params.language);
    const keyterms = selectCustomerKeyterms(params.customers);
    if (keyterms.length > 0) {
      form.append("keyterms", JSON.stringify(keyterms));
    }

    const res = await fetchFn("/api/stt", { method: "POST", body: form });
    const durationMs = Date.now() - startedAt;

    if (!res.ok) {
      let errMessage = `HTTP ${res.status}`;
      try {
        const errJson = (await res.json()) as { message?: string; error?: string };
        errMessage = errJson.message ?? errJson.error ?? errMessage;
      } catch {
        // Keep HTTP status message
      }
      return {
        transcript: "",
        provider: "sarvam",
        language: params.language,
        durationMs,
        error: errMessage,
        metadata: { mode: params.mode },
      };
    }

    const data = (await res.json()) as {
      transcript?: string;
      language?: string;
      requestId?: string;
    };
    const transcript = (data.transcript ?? "").trim();
    return {
      transcript,
      provider: "sarvam",
      language: data.language ?? params.language,
      durationMs,
      error: transcript ? undefined : "Empty transcript returned by Sarvam.",
      metadata: { mode: params.mode, requestId: data.requestId },
    };
  } catch (err) {
    return {
      transcript: "",
      provider: "sarvam",
      language: params.language,
      durationMs: Date.now() - startedAt,
      error: err instanceof Error ? err.message : "Network error calling /api/stt",
      metadata: { mode: params.mode },
    };
  }
}

export async function transcribeHybrid(
  params: HybridTranscribeParams
): Promise<TranscriptionResult> {
  const conditioned = conditionAudioForWhisper(params.samples, 16000);
  if (conditioned.isTooQuiet) {
    throw new Error("NO_SPEECH_DETECTED");
  }

  const baseDiagnostics: AudioDiagnostics = {
    sampleRate: 16000,
    durationSec: Number(conditioned.durationSec.toFixed(2)),
    trimmedDurationSec: Number(conditioned.trimmedDurationSec.toFixed(2)),
    rmsLevel: Number(conditioned.rmsLevel.toFixed(4)),
    peakLevel: Number(conditioned.peakLevel.toFixed(4)),
    clippedSamples: conditioned.clippedSamples,
    isTooQuiet: conditioned.isTooQuiet,
    isClipped: conditioned.isClipped,
    inferenceMs: 0,
    rawTranscript: "",
  };

  const isOnline =
    params.isOnline ??
    (typeof navigator !== "undefined" ? navigator.onLine : false);
  const mode: SarvamMode = params.mode ?? "codemix";
  const preference: ProviderPreference = params.preference ?? "hybrid";
  const fetchFn = params.fetchImpl ?? fetch;
  const whisperFn = params.whisperFallbackImpl ?? transcribeAudioSamples;

  let fallbackReason: string | undefined;

  if (isOnline && preference === "hybrid") {
    const wavBuffer = encodePcm16Wav(conditioned.samples, 16000);
    const wavCheck = validatePcm16Wav(wavBuffer);
    if (wavCheck.valid) {
      const startedAt = Date.now();
      try {
        const form = new FormData();
        form.append(
          "file",
          new Blob([wavBuffer], { type: "audio/wav" }),
          "recording.wav"
        );
        form.append("mode", mode);
        form.append(
          "language_code",
          params.sarvamLanguageCode ?? params.language
        );
        const keyterms = selectCustomerKeyterms(params.customers);
        if (keyterms.length > 0) {
          form.append("keyterms", JSON.stringify(keyterms));
        }

        const res = await fetchFn("/api/stt", {
          method: "POST",
          body: form,
        });

        const durationMs = Date.now() - startedAt;
        if (res.ok) {
          const data = (await res.json()) as {
            transcript?: string;
            language?: string;
            requestId?: string;
          };
          const transcript = (data.transcript ?? "").trim();
          if (transcript) {
            return {
              transcript,
              provider: "sarvam",
              language: data.language ?? params.language,
              durationMs,
              diagnostics: {
                ...baseDiagnostics,
                inferenceMs: durationMs,
                rawTranscript: transcript,
              },
              metadata: {
                mode,
                requestId: data.requestId,
              },
            };
          }
          fallbackReason = "sarvam-empty-transcript";
        } else {
          fallbackReason = `sarvam-http-${res.status}`;
        }
      } catch (err) {
        fallbackReason =
          err instanceof Error ? `sarvam-error-${err.message}` : "sarvam-error";
      }
    } else {
      fallbackReason = `wav-invalid-${wavCheck.reason ?? "unknown"}`;
    }
  } else {
    fallbackReason =
      preference === "offline-only" ? "offline-only-selected" : "offline";
  }

  // Fallback to local offline Whisper ONNX
  const whisperResult = await whisperFn(params.samples, params.language);
  return {
    transcript: whisperResult.transcript,
    provider: "whisper-offline",
    language: params.language,
    durationMs: whisperResult.diagnostics.inferenceMs,
    diagnostics: whisperResult.diagnostics,
    metadata: {
      fallbackReason,
    },
  };
}
