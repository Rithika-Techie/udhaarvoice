// ABOUTME: Runs fully offline in-browser speech recognition using Xenova/whisper-base ONNX.
// ABOUTME: Handles one-time model caching, verification, 16kHz audio capture, and local inference.
import { conditionAudioForWhisper } from "@/lib/audioConditioning";
import { getLanguageConfig } from "@/lib/languages";
import {
  clearModelInstallRecord,
  getModelInstallRecord,
  saveModelInstallRecord,
  type ModelInstallRecord,
} from "@/lib/storage";
import type { AudioDiagnostics, LanguageCode } from "@/types/ledger";

export const OFFLINE_MODEL_ID = "Xenova/whisper-base";
const TRANSFORMERS_CACHE_NAME = "transformers-cache";
const TARGET_SAMPLE_RATE = 16000;

const REQUIRED_MODEL_FILES = new Set([
  "config.json",
  "generation_config.json",
  "preprocessor_config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "vocab.json",
  "merges.txt",
  "normalizer.json",
  "added_tokens.json",
  "special_tokens_map.json",
  "onnx/encoder_model_quantized.onnx",
  "onnx/decoder_model_merged_quantized.onnx",
]);

export type SpeechErrorCode =
  | "unsupported"
  | "model-not-installed"
  | "permission-denied"
  | "no-speech"
  | "no-mic"
  | "network"
  | "aborted"
  | "unknown";

export interface ModelDownloadInfo {
  modelId: string;
  totalBytes: number;
  fileCount: number;
  files: Array<{ path: string; size: number }>;
}

export interface ModelDownloadProgress {
  phase: "downloading" | "verifying" | "ready";
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  currentFile?: string;
}

export interface OfflineModelStatus {
  installed: boolean;
  verified: boolean;
  cachePresent: boolean;
  record: ModelInstallRecord | null;
}

type AsrPipeline = (
  audio: Float32Array,
  options?: {
    language?: string;
    task?: "transcribe" | "translate";
    chunk_length_s?: number;
    no_repeat_ngram_size?: number;
  }
) => Promise<{ text: string } | Array<{ text: string }>>;

let cachedPipeline: AsrPipeline | null = null;
let pipelineLoadPromise: Promise<AsrPipeline> | null = null;

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(idx >= 2 ? 1 : 0)} ${units[idx]}`;
}

export function isAudioCaptureSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== "undefined" &&
    typeof AudioContext !== "undefined"
  );
}

export async function verifyModelCachePresent(): Promise<{
  present: boolean;
  cachedBytes: number;
  cachedCount: number;
}> {
  if (typeof window === "undefined" || typeof caches === "undefined") {
    return { present: false, cachedBytes: 0, cachedCount: 0 };
  }

  try {
    const cache = await caches.open(TRANSFORMERS_CACHE_NAME);
    const keys = await cache.keys();
    const modelEntries = keys.filter((req) =>
      req.url.includes(OFFLINE_MODEL_ID)
    );

    const hasEncoder = modelEntries.some((req) =>
      req.url.includes("encoder_model_quantized.onnx")
    );
    const hasDecoder = modelEntries.some((req) =>
      req.url.includes("decoder_model_merged_quantized.onnx")
    );

    let cachedBytes = 0;
    for (const req of modelEntries) {
      const res = await cache.match(req);
      if (res) {
        const lenHeader = res.headers.get("content-length");
        if (lenHeader) {
          cachedBytes += Number.parseInt(lenHeader, 10) || 0;
        }
      }
    }

    return {
      present: hasEncoder && hasDecoder,
      cachedBytes,
      cachedCount: modelEntries.length,
    };
  } catch {
    return { present: false, cachedBytes: 0, cachedCount: 0 };
  }
}

export async function checkOfflineModelStatus(): Promise<OfflineModelStatus> {
  const [record, cacheInfo] = await Promise.all([
    getModelInstallRecord(),
    verifyModelCachePresent(),
  ]);

  const installed = Boolean(record?.verified && cacheInfo.present);
  return {
    installed,
    verified: Boolean(record?.verified),
    cachePresent: cacheInfo.present,
    record,
  };
}

export async function fetchModelDownloadInfo(): Promise<ModelDownloadInfo> {
  const res = await fetch(
    `https://huggingface.co/api/models/${OFFLINE_MODEL_ID}/tree/main?recursive=true`
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch model file sizes (${res.status}).`);
  }
  const tree = (await res.json()) as Array<{
    type: string;
    path: string;
    size?: number;
  }>;

  const files = tree
    .filter((entry) => entry.type === "file" && REQUIRED_MODEL_FILES.has(entry.path))
    .map((entry) => ({
      path: entry.path,
      size: entry.size ?? 0,
    }));

  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  return {
    modelId: OFFLINE_MODEL_ID,
    totalBytes,
    fileCount: files.length,
    files,
  };
}

async function getTransformersModule(allowRemote: boolean) {
  const transformers = await import("@huggingface/transformers");
  // When loading from the verified browser cache (allowRemote=false),
  // allowLocalModels must be true so Transformers.js permits local_files_only: true.
  transformers.env.allowLocalModels = !allowRemote;
  transformers.env.allowRemoteModels = allowRemote;
  transformers.env.useBrowserCache = true;
  if (transformers.env.backends?.onnx?.wasm) {
    transformers.env.backends.onnx.wasm.wasmPaths = "/ort/";
  }
  return transformers;
}

export async function installOfflineModel(
  onProgress: (progress: ModelDownloadProgress) => void
): Promise<ModelInstallRecord> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new Error(
      "Internet connection is required for the one-time model download."
    );
  }

  let knownTotalBytes = 0;
  let expectedFileCount = REQUIRED_MODEL_FILES.size;

  try {
    const info = await fetchModelDownloadInfo();
    knownTotalBytes = info.totalBytes;
    expectedFileCount = info.fileCount;
  } catch {
    // Fall back to byte totals reported by progress_callback if tree API fails.
  }

  const fileTotals = new Map<string, number>();
  const fileLoaded = new Map<string, number>();

  const transformers = await getTransformersModule(true);
  const pipelineFactory = transformers.pipeline as unknown as (
    task: string,
    model: string,
    options: Record<string, unknown>
  ) => Promise<AsrPipeline>;

  const pipe = await pipelineFactory(
    "automatic-speech-recognition",
    OFFLINE_MODEL_ID,
    {
      dtype: "q8",
      device: "wasm",
      progress_callback: (event: {
        status?: string;
        file?: string;
        loaded?: number;
        total?: number;
      }) => {
        if (!event.file) return;
        if (typeof event.total === "number" && event.total > 0) {
          fileTotals.set(event.file, event.total);
        }
        if (typeof event.loaded === "number") {
          fileLoaded.set(event.file, event.loaded);
        }
        if (event.status === "done") {
          const totalForFile = fileTotals.get(event.file) ?? 0;
          if (totalForFile > 0) {
            fileLoaded.set(event.file, totalForFile);
          }
        }

        const loadedSum = Array.from(fileLoaded.values()).reduce(
          (a, b) => a + b,
          0
        );
        const reportedTotalSum = Array.from(fileTotals.values()).reduce(
          (a, b) => a + b,
          0
        );
        const totalBytes = Math.max(knownTotalBytes, reportedTotalSum);
        const percent =
          totalBytes > 0
            ? Math.min(99, Math.round((loadedSum / totalBytes) * 100))
            : 0;

        onProgress({
          phase: "downloading",
          percent,
          loadedBytes: loadedSum,
          totalBytes,
          currentFile: event.file,
        });
      },
    }
  );

  onProgress({
    phase: "verifying",
    percent: 99,
    loadedBytes: knownTotalBytes,
    totalBytes: knownTotalBytes,
  });

  // Verify the downloaded ONNX model actually executes locally in WASM.
  await pipe(new Float32Array(TARGET_SAMPLE_RATE / 5), {
    language: "english",
    task: "transcribe",
  });

  // Lock down remote downloads once verified so inference never hits the network.
  transformers.env.allowRemoteModels = false;
  cachedPipeline = pipe;

  let persistentStorageGranted = false;
  if (typeof navigator !== "undefined" && navigator.storage?.persist) {
    try {
      persistentStorageGranted = await navigator.storage.persist();
    } catch {
      persistentStorageGranted = false;
    }
  }

  const cacheInfo = await verifyModelCachePresent();
  const finalBytes = Math.max(
    knownTotalBytes,
    cacheInfo.cachedBytes,
    Array.from(fileTotals.values()).reduce((a, b) => a + b, 0)
  );

  const record: ModelInstallRecord = {
    modelId: OFFLINE_MODEL_ID,
    installedAt: new Date().toISOString(),
    verified: true,
    totalBytes: finalBytes,
    fileCount: Math.max(expectedFileCount, cacheInfo.cachedCount),
    persistentStorageGranted,
  };

  await saveModelInstallRecord(record);

  onProgress({
    phase: "ready",
    percent: 100,
    loadedBytes: finalBytes,
    totalBytes: finalBytes,
  });

  return record;
}

export async function removeOfflineModel(): Promise<void> {
  cachedPipeline = null;
  pipelineLoadPromise = null;
  await clearModelInstallRecord();
  if (typeof caches !== "undefined") {
    const cache = await caches.open(TRANSFORMERS_CACHE_NAME);
    const keys = await cache.keys();
    await Promise.all(
      keys
        .filter((req) => req.url.includes(OFFLINE_MODEL_ID))
        .map((req) => cache.delete(req))
    );
  }
}

async function ensureOfflinePipelineLoaded(): Promise<AsrPipeline> {
  if (cachedPipeline) {
    return cachedPipeline;
  }
  if (pipelineLoadPromise) {
    return pipelineLoadPromise;
  }

  pipelineLoadPromise = (async () => {
    const status = await checkOfflineModelStatus();
    if (!status.installed) {
      throw new Error("MODEL_NOT_INSTALLED");
    }

    const transformers = await getTransformersModule(false);
    const pipelineFactory = transformers.pipeline as unknown as (
      task: string,
      model: string,
      options: Record<string, unknown>
    ) => Promise<AsrPipeline>;

    const pipe = await pipelineFactory(
      "automatic-speech-recognition",
      OFFLINE_MODEL_ID,
      {
        dtype: "q8",
        device: "wasm",
        local_files_only: true,
      }
    );

    cachedPipeline = pipe;
    return pipe;
  })();

  try {
    return await pipelineLoadPromise;
  } finally {
    pipelineLoadPromise = null;
  }
}

export interface TranscriptionWithDiagnostics {
  transcript: string;
  diagnostics: AudioDiagnostics;
}

export async function transcribeAudioSamples(
  samples: Float32Array,
  language: LanguageCode
): Promise<TranscriptionWithDiagnostics> {
  const conditioned = conditionAudioForWhisper(samples, TARGET_SAMPLE_RATE);
  if (conditioned.isTooQuiet) {
    throw new Error("NO_SPEECH_DETECTED");
  }

  const startMs = performance.now();
  const pipe = await ensureOfflinePipelineLoaded();
  const langConfig = getLanguageConfig(language);
  const output = await pipe(conditioned.samples, {
    language: langConfig.whisperLanguage,
    task: "transcribe",
    no_repeat_ngram_size: 3,
  });
  const inferenceMs = Math.round(performance.now() - startMs);

  const text = (
    Array.isArray(output)
      ? output.map((o) => o.text).join(" ")
      : output.text
  ).trim();

  return {
    transcript: text,
    diagnostics: {
      sampleRate: TARGET_SAMPLE_RATE,
      durationSec: Number(conditioned.durationSec.toFixed(2)),
      trimmedDurationSec: Number(conditioned.trimmedDurationSec.toFixed(2)),
      rmsLevel: Number(conditioned.rmsLevel.toFixed(4)),
      peakLevel: Number(conditioned.peakLevel.toFixed(4)),
      clippedSamples: conditioned.clippedSamples,
      isTooQuiet: conditioned.isTooQuiet,
      isClipped: conditioned.isClipped,
      inferenceMs,
      rawTranscript: text,
    },
  };
}

export function mapSpeechError(error: string): {
  code: SpeechErrorCode;
  message: string;
} {
  switch (error) {
    case "MODEL_NOT_INSTALLED":
      return {
        code: "model-not-installed",
        message:
          "Offline voice model is not installed yet. Download it once above (needs internet) or use Manual Entry.",
      };
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "not-allowed":
      return {
        code: "permission-denied",
        message:
          "Microphone access is blocked. Allow Microphone permission in your browser settings and try again.",
      };
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "audio-capture":
      return {
        code: "no-mic",
        message:
          "No microphone detected. Connect a microphone or use Manual Entry below.",
      };
    case "NO_SPEECH_DETECTED":
    case "no-speech":
      return {
        code: "no-speech",
        message: "No speech detected. Tap to try again.",
      };
    case "aborted":
      return {
        code: "aborted",
        message: "Recording stopped.",
      };
    default:
      return {
        code: "unknown",
        message:
          "Could not process voice recording. Tap to try again or use Manual Entry.",
      };
  }
}

export interface OfflineAudioSession {
  stop: () => void;
  abort: () => void;
}

async function decodeBlobTo16kMono(blob: Blob): Promise<Float32Array> {
  const arrayBuffer = await blob.arrayBuffer();
  const audioCtx = new AudioContext();
  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuffer);
    const targetLength = Math.max(
      1,
      Math.ceil(decoded.duration * TARGET_SAMPLE_RATE)
    );
    const offlineCtx = new OfflineAudioContext(
      1,
      targetLength,
      TARGET_SAMPLE_RATE
    );
    const source = offlineCtx.createBufferSource();
    source.buffer = decoded;
    source.connect(offlineCtx.destination);
    source.start(0);
    const rendered = await offlineCtx.startRendering();
    return rendered.getChannelData(0);
  } finally {
    await audioCtx.close();
  }
}

export interface AudioCaptureMeta {
  provider?: string;
  metadata?: {
    mode?: string;
    fallbackReason?: string;
    requestId?: string;
  };
}

export interface AudioCaptureCallbacks {
  language: LanguageCode;
  allowWithoutLocalModel?: boolean;
  onAudioSamples?: (samples: Float32Array) => void;
  transcribeOverride?: (samples: Float32Array) => Promise<{
    transcript: string;
    diagnostics?: AudioDiagnostics;
    provider?: string;
    metadata?: AudioCaptureMeta["metadata"];
  }>;
  onStart?: () => void;
  onAudioLevel?: (level: number) => void;
  onProcessing?: () => void;
  onFinalTranscript: (
    text: string,
    diagnostics?: AudioDiagnostics,
    meta?: AudioCaptureMeta
  ) => void;
  onError: (code: SpeechErrorCode, message: string) => void;
  onEnd?: () => void;
}

export function startOfflineAudioCapture(
  callbacks: AudioCaptureCallbacks
): OfflineAudioSession | null {
  if (!isAudioCaptureSupported()) {
    callbacks.onError(
      "unsupported",
      "Microphone recording is not supported in this browser. Use Manual Entry below."
    );
    return null;
  }

  let mediaRecorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let meterCtx: AudioContext | null = null;
  let meterTimer: ReturnType<typeof setInterval> | null = null;
  let aborted = false;
  let autoStopTimer: ReturnType<typeof setTimeout> | null = null;
  const chunks: BlobPart[] = [];

  const cleanupStream = () => {
    if (autoStopTimer) {
      clearTimeout(autoStopTimer);
      autoStopTimer = null;
    }
    if (meterTimer) {
      clearInterval(meterTimer);
      meterTimer = null;
    }
    if (meterCtx) {
      void meterCtx.close().catch(() => {});
      meterCtx = null;
    }
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      stream = null;
    }
    callbacks.onAudioLevel?.(0);
  };

  (async () => {
    try {
      if (!callbacks.allowWithoutLocalModel) {
        const status = await checkOfflineModelStatus();
        if (!status.installed) {
          const mapped = mapSpeechError("MODEL_NOT_INSTALLED");
          callbacks.onError(mapped.code, mapped.message);
          callbacks.onEnd?.();
          return;
        }
      }

      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      if (aborted) {
        cleanupStream();
        return;
      }

      if (callbacks.onAudioLevel) {
        try {
          meterCtx = new AudioContext();
          const source = meterCtx.createMediaStreamSource(stream);
          const analyser = meterCtx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          meterTimer = setInterval(() => {
            analyser.getByteTimeDomainData(dataArray);
            let sumSq = 0;
            for (let i = 0; i < dataArray.length; i++) {
              const norm = (dataArray[i] - 128) / 128;
              sumSq += norm * norm;
            }
            const rms = Math.sqrt(sumSq / dataArray.length);
            callbacks.onAudioLevel?.(Math.min(1, rms * 4));
          }, 80);
        } catch {
          // Ignore audio level meter errors on restricted devices.
        }
      }

      mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunks.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        cleanupStream();
        if (aborted) {
          callbacks.onEnd?.();
          return;
        }

        let stage = "decode_16k_mono";
        try {
          callbacks.onProcessing?.();
          const blob = new Blob(chunks, {
            type: mediaRecorder?.mimeType || "audio/webm",
          });
          const samples = await decodeBlobTo16kMono(blob);
          callbacks.onAudioSamples?.(new Float32Array(samples));
          stage = callbacks.transcribeOverride
            ? "transcribe_hybrid"
            : "transcribe_offline";
          const result = callbacks.transcribeOverride
            ? await callbacks.transcribeOverride(samples)
            : await transcribeAudioSamples(samples, callbacks.language);
          if (!result.transcript) {
            const mapped = mapSpeechError("NO_SPEECH_DETECTED");
            callbacks.onError(mapped.code, mapped.message);
          } else {
            const meta: AudioCaptureMeta | undefined =
              "provider" in result
                ? {
                    provider: result.provider,
                    metadata: result.metadata,
                  }
                : undefined;
            callbacks.onFinalTranscript(
              result.transcript,
              result.diagnostics,
              meta
            );
          }
        } catch (err) {
          const key =
            err instanceof Error ? err.message : "unknown";
          const mapped = mapSpeechError(key);
          if (process.env.NODE_ENV !== "production") {
            console.error(`[UdhaarVoice speech error at ${stage}]`, err);
            if (mapped.code === "unknown") {
              callbacks.onError(
                mapped.code,
                `${mapped.message} (${stage}: ${key})`
              );
              return;
            }
          }
          callbacks.onError(mapped.code, mapped.message);
        } finally {
          callbacks.onEnd?.();
        }
      };

      mediaRecorder.start();
      callbacks.onStart?.();

      // Cap single-transaction recording at 10 seconds to avoid accidental chatter.
      autoStopTimer = setTimeout(() => {
        if (mediaRecorder && mediaRecorder.state === "recording") {
          mediaRecorder.stop();
        }
      }, 10_000);
    } catch (err) {
      cleanupStream();
      const errName = err instanceof Error ? err.name : "unknown";
      const mapped = mapSpeechError(errName);
      callbacks.onError(mapped.code, mapped.message);
      callbacks.onEnd?.();
    }
  })();

  return {
    stop: () => {
      if (mediaRecorder && mediaRecorder.state === "recording") {
        mediaRecorder.stop();
      }
    },
    abort: () => {
      aborted = true;
      if (mediaRecorder && mediaRecorder.state === "recording") {
        mediaRecorder.stop();
      }
      cleanupStream();
    },
  };
}
