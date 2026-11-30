// ABOUTME: Development-only Real Audio Testing Lab for validating offline Whisper accuracy.
// ABOUTME: Records live microphone audio across 5 languages and shop noise conditions locally.
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FlaskConical,
  Loader2,
  Mic,
  Square,
  Trash2,
  XCircle,
} from "lucide-react";
import { OfflineModelSetup } from "@/components/OfflineModelSetup";
import { formatINR } from "@/lib/calculations";
import { SUPPORTED_LANGUAGES } from "@/lib/languages";
import {
  checkOfflineModelStatus,
  startOfflineAudioCapture,
  transcribeAudioSamples,
  type AudioCaptureMeta,
  type OfflineModelStatus,
} from "@/lib/speech";
import {
  transcribeHybrid,
  transcribeSarvamCloudOnly,
  type ProviderPreference,
  type SarvamMode,
} from "@/lib/sttProvider";
import {
  buildDefaultExpectedPhrase,
  buildIndianTestCustomers,
  computeVoiceEvalReport,
  EVAL_PROVIDER_MODES,
  evaluateRealRecording,
  INDIAN_TEST_CUSTOMER_NAMES,
  PRESET_EVAL_CASES,
  TEST_AMOUNTS,
  type EvalProviderMode,
  type MicDistance,
  type NoiseCondition,
  type VoiceEvalRun,
} from "@/lib/voiceEval";
import type { LanguageCode, TransactionType } from "@/types/ledger";

const NOISE_LABELS: Record<NoiseCondition, string> = {
  quiet: "Quiet room",
  fan: "Fan noise",
  conversation: "Background conversation",
  traffic: "Traffic noise",
};

const DISTANCES: MicDistance[] = ["15cm", "30cm", "50cm", "1m"];

export function VoiceLabApp() {
  const isDev = process.env.NODE_ENV !== "production";

  const testCustomers = useMemo(() => buildIndianTestCustomers(), []);
  const [modelStatus, setModelStatus] = useState<OfflineModelStatus>({
    installed: false,
    verified: false,
    cachePresent: false,
    record: null,
  });

  const [language, setLanguage] = useState<LanguageCode>("en-IN");
  const [expectedCustomer, setExpectedCustomer] = useState("Ramesh");
  const [expectedAmountInput, setExpectedAmountInput] = useState("500");
  const [expectedType, setExpectedType] = useState<TransactionType>("credit");
  const [useCustomPhrase, setUseCustomPhrase] = useState(false);
  const [customPhrase, setCustomPhrase] = useState("Ramesh 500 rupees credit");
  const [noiseCondition, setNoiseCondition] = useState<NoiseCondition>("quiet");
  const [micDistance, setMicDistance] = useState<MicDistance>("15cm");
  const [providerOption, setProviderOption] = useState<
    | "compare-all-4"
    | "hybrid:codemix"
    | "hybrid:transcribe"
    | "hybrid:translit"
    | "offline-only"
  >("compare-all-4");
  const [lastProviderMeta, setLastProviderMeta] =
    useState<AudioCaptureMeta | null>(null);
  const [latestComparison, setLatestComparison] = useState<VoiceEvalRun[]>([]);
  const lastAudioRef = useRef<Float32Array | null>(null);

  const activeExpectedPhrase = useCustomPhrase
    ? customPhrase
    : buildDefaultExpectedPhrase(
        language,
        expectedCustomer,
        expectedAmountInput,
        expectedType
      );

  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [runs, setRuns] = useState<VoiceEvalRun[]>([]);

  const sessionRef = useRef<{ stop: () => void; abort: () => void } | null>(
    null
  );

  useEffect(() => {
    if (!isDev) return;
    checkOfflineModelStatus().then(setModelStatus);
    return () => {
      sessionRef.current?.abort();
    };
  }, [isDev]);

  const report = useMemo(() => computeVoiceEvalReport(runs), [runs]);

  if (!isDev) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3">
          <h1 className="text-lg font-extrabold text-slate-900">
            Voice Lab Disabled in Production
          </h1>
          <p className="text-sm text-slate-600">
            The Real Audio Testing Module is a development-only tool. Run{" "}
            <code>npm run dev</code> to use it.
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 text-white text-sm font-bold px-4 py-2.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to UdhaarVoice</span>
          </Link>
        </div>
      </main>
    );
  }

  async function runFourWayComparison(
    samples: Float32Array,
    expectedAmount: number
  ) {
    // Keep raw audio in memory only; pass defensive copies so no provider mutates shared samples.
    lastAudioRef.current = new Float32Array(samples);
    const sarvamModes: SarvamMode[] = ["transcribe", "codemix", "translit"];

    const sarvamTasks = sarvamModes.map(async (mode): Promise<VoiceEvalRun> => {
      const modeKey: EvalProviderMode = `sarvam:${mode}`;
      const res = await transcribeSarvamCloudOnly({
        samples: new Float32Array(samples),
        language,
        customers: testCustomers,
        mode,
      });
      return evaluateRealRecording({
        language,
        noiseCondition,
        micDistance,
        expectedPhrase: activeExpectedPhrase,
        expectedCustomer: expectedCustomer.trim(),
        expectedAmount,
        expectedType,
        actualTranscript: res.transcript,
        customers: testCustomers,
        providerMode: modeKey,
        durationMs: res.durationMs,
        error: res.error,
        diagnostics: res.diagnostics,
      });
    });

    const whisperTask = (async (): Promise<VoiceEvalRun> => {
      const startedAt = Date.now();
      try {
        const res = await transcribeAudioSamples(
          new Float32Array(samples),
          language
        );
        return evaluateRealRecording({
          language,
          noiseCondition,
          micDistance,
          expectedPhrase: activeExpectedPhrase,
          expectedCustomer: expectedCustomer.trim(),
          expectedAmount,
          expectedType,
          actualTranscript: res.transcript,
          customers: testCustomers,
          providerMode: "whisper-offline",
          durationMs: res.diagnostics.inferenceMs,
          diagnostics: res.diagnostics,
        });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Offline Whisper failed.";
        return evaluateRealRecording({
          language,
          noiseCondition,
          micDistance,
          expectedPhrase: activeExpectedPhrase,
          expectedCustomer: expectedCustomer.trim(),
          expectedAmount,
          expectedType,
          actualTranscript: "",
          customers: testCustomers,
          providerMode: "whisper-offline",
          durationMs: Date.now() - startedAt,
          error: msg,
        });
      }
    })();

    const settled = await Promise.allSettled([...sarvamTasks, whisperTask]);
    const results: VoiceEvalRun[] = settled.map((item, idx) => {
      if (item.status === "fulfilled") return item.value;
      const fallbackMode: EvalProviderMode =
        idx < 3 ? `sarvam:${sarvamModes[idx]}` : "whisper-offline";
      return evaluateRealRecording({
        language,
        noiseCondition,
        micDistance,
        expectedPhrase: activeExpectedPhrase,
        expectedCustomer: expectedCustomer.trim(),
        expectedAmount,
        expectedType,
        actualTranscript: "",
        customers: testCustomers,
        providerMode: fallbackMode,
        error:
          item.reason instanceof Error ? item.reason.message : "Provider failed",
      });
    });

    setLatestComparison(results);
    setRuns((prev) => [...results, ...prev]);
  }

  function handleRecordTap() {
    if (isProcessing) return;
    if (isListening) {
      sessionRef.current?.stop();
      return;
    }

    const expectedAmount = Number.parseFloat(expectedAmountInput);
    if (!expectedCustomer.trim() || !Number.isFinite(expectedAmount)) {
      setErrorMsg("Enter expected customer name and amount before recording.");
      return;
    }

    setErrorMsg(null);
    const isCompareAll = providerOption === "compare-all-4";
    const isOfflineOnly = providerOption === "offline-only";
    const preference: ProviderPreference = isOfflineOnly
      ? "offline-only"
      : "hybrid";
    const sarvamMode: SarvamMode =
      isOfflineOnly || isCompareAll
        ? "codemix"
        : (providerOption.split(":")[1] as SarvamMode);

    let capturedForComparison: Float32Array | null = null;

    const session = startOfflineAudioCapture({
      language,
      allowWithoutLocalModel: !isOfflineOnly,
      onAudioSamples: isCompareAll
        ? (samples) => {
            capturedForComparison = samples;
          }
        : undefined,
      transcribeOverride: async (samples) => {
        if (isCompareAll) {
          return {
            transcript: "__COMPARE_ALL_4__",
            provider: "compare-all-4",
          };
        }
        return transcribeHybrid({
          samples: new Float32Array(samples),
          language,
          customers: testCustomers,
          mode: sarvamMode,
          preference,
        });
      },
      onStart: () => setIsListening(true),
      onAudioLevel: setAudioLevel,
      onProcessing: () => {
        setIsListening(false);
        setIsProcessing(true);
      },
      onFinalTranscript: async (transcript, diagnostics, meta) => {
        if (isCompareAll && capturedForComparison) {
          await runFourWayComparison(capturedForComparison, expectedAmount);
          setIsProcessing(false);
          return;
        }

        setIsProcessing(false);
        setLastProviderMeta(meta ?? null);
        const singleProviderMode: EvalProviderMode =
          meta?.provider === "sarvam"
            ? (`sarvam:${(meta.metadata?.mode as SarvamMode) ?? sarvamMode}` as EvalProviderMode)
            : "whisper-offline";
        const run = evaluateRealRecording({
          language,
          noiseCondition,
          micDistance,
          expectedPhrase: activeExpectedPhrase,
          expectedCustomer: expectedCustomer.trim(),
          expectedAmount,
          expectedType,
          actualTranscript: transcript,
          customers: testCustomers,
          providerMode: singleProviderMode,
          durationMs: diagnostics?.inferenceMs,
          diagnostics,
        });
        setLatestComparison([run]);
        setRuns((prev) => [run, ...prev]);
      },
      onError: (_code, message) => {
        setIsListening(false);
        setIsProcessing(false);
        setErrorMsg(message);
      },
      onEnd: () => {
        setIsListening(false);
        setIsProcessing(false);
        setAudioLevel(0);
        sessionRef.current = null;
      },
    });
    sessionRef.current = session;
  }

  function handleExportJson() {
    const payload = {
      generatedAt: new Date().toISOString(),
      model: "Xenova/whisper-base (q8 WASM, offline)",
      datasetSize: INDIAN_TEST_CUSTOMER_NAMES.length,
      report,
      runs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `udhaarvoice-real-audio-eval-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const latestRun = runs[0] ?? null;

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      <header className="bg-slate-900 text-white px-4 py-3">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FlaskConical className="w-5 h-5 text-amber-400" />
            <div>
              <h1 className="text-base font-extrabold">
                UdhaarVoice Real Audio Lab (Dev Only)
              </h1>
              <p className="text-xs text-slate-300">
                32-Name Indian Dataset • 100% Local Offline Whisper Testing
              </p>
            </div>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 px-3 py-2 text-xs font-bold"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to App</span>
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-5 space-y-5">
        <OfflineModelSetup
          status={modelStatus}
          onStatusChange={setModelStatus}
        />

        <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-700">
              1. Configure Test Case
            </h2>
            <select
              aria-label="Load preset test case"
              defaultValue=""
              onChange={(e) => {
                const preset = PRESET_EVAL_CASES.find(
                  (p) => p.id === e.target.value
                );
                if (!preset) return;
                setLanguage(preset.language);
                setExpectedCustomer(preset.customer);
                setExpectedAmountInput(String(preset.amount));
                setExpectedType(preset.type);
                setUseCustomPhrase(false);
                setCustomPhrase(preset.phrase);
              }}
              className="rounded-xl border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-900"
            >
              <option value="" disabled>
                Load Preset (Credit / Payment, 5 Languages)...
              </option>
              {PRESET_EVAL_CASES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Language
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} ({l.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Shop Condition
              </label>
              <select
                value={noiseCondition}
                onChange={(e) =>
                  setNoiseCondition(e.target.value as NoiseCondition)
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
              >
                {(Object.keys(NOISE_LABELS) as NoiseCondition[]).map((k) => (
                  <option key={k} value={k}>
                    {NOISE_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Mic Distance
              </label>
              <select
                value={micDistance}
                onChange={(e) => setMicDistance(e.target.value as MicDistance)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
              >
                {DISTANCES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Expected Customer (32-Name DB)
              </label>
              <select
                value={expectedCustomer}
                onChange={(e) => setExpectedCustomer(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold"
              >
                {INDIAN_TEST_CUSTOMER_NAMES.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Expected Amount (₹)
              </label>
              <input
                type="number"
                value={expectedAmountInput}
                onChange={(e) => setExpectedAmountInput(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Expected Type
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setExpectedType("credit")}
                  className={`py-2 rounded-xl text-xs font-bold border ${
                    expectedType === "credit"
                      ? "bg-rose-600 text-white border-rose-600"
                      : "bg-slate-50 text-slate-700 border-slate-300"
                  }`}
                >
                  Credit
                </button>
                <button
                  type="button"
                  onClick={() => setExpectedType("payment")}
                  className={`py-2 rounded-xl text-xs font-bold border ${
                    expectedType === "payment"
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-slate-50 text-slate-700 border-slate-300"
                  }`}
                >
                  Payment
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {TEST_AMOUNTS.map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => setExpectedAmountInput(String(amt))}
                className={`text-xs px-2.5 py-1 rounded-full border font-bold ${
                  expectedAmountInput === String(amt)
                    ? "bg-teal-700 text-white border-teal-700"
                    : "bg-slate-100 text-slate-700 border-slate-200"
                }`}
              >
                {formatINR(amt)}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-[220px]">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Speech Provider &amp; Sarvam Mode
              </label>
              <select
                value={providerOption}
                onChange={(e) =>
                  setProviderOption(
                    e.target.value as
                      | "compare-all-4"
                      | "hybrid:codemix"
                      | "hybrid:transcribe"
                      | "hybrid:translit"
                      | "offline-only"
                  )
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold"
              >
                <option value="compare-all-4">
                  Compare All 4 Modes (Same Audio: Sarvam transcribe, codemix, translit + Whisper)
                </option>
                <option value="hybrid:codemix">
                  Hybrid: Sarvam Saaras v4 (codemix) → Whisper fallback
                </option>
                <option value="hybrid:transcribe">
                  Hybrid: Sarvam Saaras v4 (transcribe) → Whisper fallback
                </option>
                <option value="hybrid:translit">
                  Hybrid: Sarvam Saaras v4 (translit) → Whisper fallback
                </option>
                <option value="offline-only">
                  Offline Only: Whisper Base (q8 WASM)
                </option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-slate-700">
                Expected Spoken Phrase (auto-synced unless Custom)
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useCustomPhrase}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    if (checked) {
                      setCustomPhrase(activeExpectedPhrase);
                    }
                    setUseCustomPhrase(checked);
                  }}
                  className="rounded border-slate-300"
                />
                <span>Custom phrase</span>
              </label>
            </div>
            <input
              type="text"
              value={activeExpectedPhrase}
              readOnly={!useCustomPhrase}
              onChange={(e) => setCustomPhrase(e.target.value)}
              className={`w-full rounded-xl border px-3 py-2 text-sm ${
                useCustomPhrase
                  ? "border-slate-300 bg-white text-slate-900"
                  : "border-slate-200 bg-slate-50 text-slate-700"
              }`}
            />
          </div>

          <div className="flex flex-col items-center pt-2 gap-2">
            <button
              type="button"
              onClick={handleRecordTap}
              disabled={
                (providerOption === "offline-only" && !modelStatus.installed) ||
                isProcessing
              }
              className={`inline-flex items-center gap-2 px-6 py-3.5 rounded-full font-bold text-sm text-white shadow-md ${
                providerOption === "offline-only" && !modelStatus.installed
                  ? "bg-slate-300 text-slate-600 cursor-not-allowed"
                  : isProcessing
                    ? "bg-amber-600"
                    : isListening
                      ? "bg-rose-600"
                      : "bg-teal-700 hover:bg-teal-800"
              }`}
            >
              {isProcessing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isListening ? (
                <Square className="w-4 h-4 fill-current" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
              <span>
                {isProcessing
                  ? "Transcribing locally..."
                  : isListening
                    ? "Stop & Evaluate"
                    : "Record Real Speech"}
              </span>
            </button>

            {isListening && (
              <div className="w-48 h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-rose-600 transition-all duration-75"
                  style={{ width: `${Math.max(8, Math.round(audioLevel * 100))}%` }}
                />
              </div>
            )}

            {errorMsg && (
              <p className="text-xs font-semibold text-rose-700">{errorMsg}</p>
            )}
          </div>
        </section>

        {latestRun && (
          <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-700">
              Latest Recording Comparison
            </h2>
            <div className="text-sm bg-slate-100 rounded-xl p-3 space-y-1">
              <p>
                <strong>Transcript:</strong> &ldquo;
                {latestRun.actualTranscript}&rdquo;
              </p>
              {lastProviderMeta?.provider && (
                <p className="text-xs text-slate-600">
                  <strong>Provider:</strong>{" "}
                  {lastProviderMeta.provider === "sarvam"
                    ? `Sarvam Saaras v4 (${lastProviderMeta.metadata?.mode ?? "codemix"})`
                    : `Whisper Offline (${lastProviderMeta.metadata?.fallbackReason ?? "local"})`}
                  {latestRun.diagnostics?.inferenceMs
                    ? ` • ${latestRun.diagnostics.inferenceMs} ms`
                    : ""}
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="p-2.5 rounded-xl border border-slate-200">
                <span className="text-slate-500 block">Customer</span>
                <span className="font-bold flex items-center gap-1 mt-0.5">
                  {latestRun.nameMatched ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-600" />
                  )}
                  {latestRun.parsedCustomer || "(none)"} (
                  {Math.round(latestRun.customerConfidence * 100)}%)
                </span>
              </div>
              <div className="p-2.5 rounded-xl border border-slate-200">
                <span className="text-slate-500 block">Amount</span>
                <span className="font-bold flex items-center gap-1 mt-0.5">
                  {latestRun.amountMatched ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-600" />
                  )}
                  {latestRun.parsedAmount !== null
                    ? formatINR(latestRun.parsedAmount)
                    : "(none)"}
                </span>
              </div>
              <div className="p-2.5 rounded-xl border border-slate-200">
                <span className="text-slate-500 block">Type</span>
                <span className="font-bold flex items-center gap-1 mt-0.5">
                  {latestRun.typeMatched ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-600" />
                  )}
                  {latestRun.parsedType}
                </span>
              </div>
              <div className="p-2.5 rounded-xl border border-slate-200">
                <span className="text-slate-500 block">Word Overlap</span>
                <span className="font-bold mt-0.5 block">
                  {latestRun.wordMatchRate}%
                </span>
              </div>
            </div>
            {latestRun.candidateNames.length > 0 && (
              <p className="text-xs text-slate-600">
                <strong>Candidate matches:</strong>{" "}
                {latestRun.candidateNames.join(", ")}
              </p>
            )}
          </section>
        )}

        {latestComparison.length > 0 && (
          <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-700">
              Latest Recording Comparison ({latestComparison.length} provider
              {latestComparison.length > 1 ? "s" : ""})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-2 font-bold">Provider / Mode</th>
                    <th className="py-2 px-2 font-bold">Transcript</th>
                    <th className="py-2 px-2 font-bold">Time</th>
                    <th className="py-2 px-2 font-bold">Word</th>
                    <th className="py-2 px-2 font-bold">Name</th>
                    <th className="py-2 px-2 font-bold">Amount</th>
                    <th className="py-2 px-2 font-bold">Type</th>
                    <th className="py-2 pl-2 font-bold">Complete</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {latestComparison.map((row) => (
                    <tr key={row.id} className="align-top">
                      <td className="py-2 pr-2 font-bold text-slate-900 whitespace-nowrap">
                        {row.providerMode ?? "single"}
                      </td>
                      <td className="py-2 px-2 text-slate-800 max-w-[220px]">
                        {row.error ? (
                          <span className="text-rose-700 font-semibold">
                            Error: {row.error}
                          </span>
                        ) : (
                          <span>&ldquo;{row.actualTranscript}&rdquo;</span>
                        )}
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap text-slate-600">
                        {row.durationMs !== undefined
                          ? `${row.durationMs} ms`
                          : "—"}
                      </td>
                      <td className="py-2 px-2 font-semibold">
                        {row.error ? "—" : `${row.wordMatchRate}%`}
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        {row.error ? (
                          "—"
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            {row.nameMatched ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-rose-600" />
                            )}
                            {row.parsedCustomer || "(none)"}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        {row.error ? (
                          "—"
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            {row.amountMatched ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-rose-600" />
                            )}
                            {row.parsedAmount !== null
                              ? formatINR(row.parsedAmount)
                              : "(none)"}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        {row.error ? (
                          "—"
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            {row.typeMatched ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5 text-rose-600" />
                            )}
                            {row.parsedType}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pl-2 whitespace-nowrap font-bold">
                        {row.error ? (
                          <span className="text-rose-700">Failed</span>
                        ) : row.completeMatched ? (
                          <span className="text-emerald-700">PASS</span>
                        ) : (
                          <span className="text-rose-700">FAIL</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-700">
              Honest Real-Audio Report ({report.overall.total} runs)
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                disabled={runs.length === 0}
                className="inline-flex items-center gap-1 rounded-xl bg-teal-700 disabled:opacity-40 text-white text-xs font-bold px-3 py-2"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRuns([]);
                  setLatestComparison([]);
                }}
                disabled={runs.length === 0}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-100 disabled:opacity-40 text-slate-700 text-xs font-bold px-3 py-2"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-xs">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
              <span className="text-slate-500 block">Word Acc</span>
              <span className="text-lg font-extrabold">
                {report.overall.total ? `${report.overall.wordAvgPct}%` : "—"}
              </span>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
              <span className="text-slate-500 block">Name Exact</span>
              <span className="text-lg font-extrabold">
                {report.overall.total ? `${report.overall.namePct}%` : "—"}
              </span>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
              <span className="text-slate-500 block">Name in Candidates</span>
              <span className="text-lg font-extrabold">
                {report.overall.total
                  ? `${report.overall.nameOrCandidatePct}%`
                  : "—"}
              </span>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
              <span className="text-slate-500 block">Amount</span>
              <span className="text-lg font-extrabold">
                {report.overall.total ? `${report.overall.amountPct}%` : "—"}
              </span>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
              <span className="text-slate-500 block">Complete Tx</span>
              <span className="text-lg font-extrabold">
                {report.overall.total ? `${report.overall.completePct}%` : "—"}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <h3 className="font-bold text-slate-700 mb-1.5">
                By Provider &amp; Mode
              </h3>
              <ul className="space-y-1">
                {EVAL_PROVIDER_MODES.map((mode) => {
                  const b = report.byProviderMode[mode];
                  return (
                    <li
                      key={mode}
                      className="flex justify-between bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-200"
                    >
                      <span className="font-semibold">{mode}</span>
                      <span>
                        {b.total === 0
                          ? "Not tested"
                          : `${b.total} runs • Complete ${b.completePct}%${
                              b.errorCount ? ` (${b.errorCount} err)` : ""
                            }`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div>
              <h3 className="font-bold text-slate-700 mb-1.5">By Language</h3>
              <ul className="space-y-1">
                {SUPPORTED_LANGUAGES.map((l) => {
                  const b = report.byLanguage[l.code];
                  return (
                    <li
                      key={l.code}
                      className="flex justify-between bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-200"
                    >
                      <span className="font-semibold">{l.label}</span>
                      <span>
                        {b.total === 0
                          ? "Not tested"
                          : `${b.total} runs • Complete ${b.completePct}%`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div>
              <h3 className="font-bold text-slate-700 mb-1.5">
                By Shop Noise Condition
              </h3>
              <ul className="space-y-1">
                {(Object.keys(NOISE_LABELS) as NoiseCondition[]).map((k) => {
                  const b = report.byNoise[k];
                  return (
                    <li
                      key={k}
                      className="flex justify-between bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-200"
                    >
                      <span className="font-semibold">{NOISE_LABELS[k]}</span>
                      <span>
                        {b.total === 0
                          ? "Not tested"
                          : `${b.total} runs • Complete ${b.completePct}%`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
