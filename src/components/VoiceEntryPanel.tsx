// ABOUTME: Renders the primary tap-to-record offline microphone workflow for shopkeepers.
// ABOUTME: Integrates first-time Whisper model setup, local transcription, and manual fallback.
"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Keyboard,
  Loader2,
  Mic,
  Square,
  Volume2,
} from "lucide-react";
import { OfflineModelSetup } from "@/components/OfflineModelSetup";
import { formatINR } from "@/lib/calculations";
import { getLanguageConfig } from "@/lib/languages";
import {
  checkOfflineModelStatus,
  isAudioCaptureSupported,
  startOfflineAudioCapture,
  type OfflineModelStatus,
  type SpeechErrorCode,
} from "@/lib/speech";
import type {
  Customer,
  LanguageCode,
  ParsedTransactionIntent,
  Transaction,
  TransactionType,
} from "@/types/ledger";

export interface LastSavedFeedback {
  transaction: Transaction;
  updatedBalance: number;
  isNewCustomer: boolean;
}

interface VoiceEntryPanelProps {
  language: LanguageCode;
  customers: Customer[];
  onTranscriptCaptured: (transcript: string) => Promise<{
    autoSaved?: LastSavedFeedback;
    intent?: ParsedTransactionIntent;
    errorMessage?: string;
    duplicateCandidate?: {
      customerName: string;
      amount: number;
      type: TransactionType;
      rawTranscript: string;
    };
    overpaymentCandidate?: {
      customerName: string;
      amount: number;
      currentBalance: number;
      rawTranscript: string;
    };
  }>;
  onResolveAmbiguousCustomer: (
    customer: Customer,
    amount: number,
    type: TransactionType,
    rawTranscript: string
  ) => Promise<void>;
  onForceSaveDuplicate: (candidate: {
    customerName: string;
    amount: number;
    type: TransactionType;
    rawTranscript: string;
  }) => Promise<void>;
  onConfirmOverpayment: (candidate: {
    customerName: string;
    amount: number;
    rawTranscript: string;
  }) => Promise<void>;
  onOpenManualEntry: (prefill?: {
    customerName?: string;
    amount?: number | null;
    type?: TransactionType;
    rawTranscript?: string;
  }) => void;
}

const noopSubscribe = () => () => {};
const getAudioSupportSnapshot = () => isAudioCaptureSupported();
const getServerAudioSupportSnapshot = () => true;

export function VoiceEntryPanel({
  language,
  onTranscriptCaptured,
  onResolveAmbiguousCustomer,
  onForceSaveDuplicate,
  onConfirmOverpayment,
  onOpenManualEntry,
}: VoiceEntryPanelProps) {
  const audioSupported = useSyncExternalStore(
    noopSubscribe,
    getAudioSupportSnapshot,
    getServerAudioSupportSnapshot
  );

  const [modelStatus, setModelStatus] = useState<OfflineModelStatus>({
    installed: false,
    verified: false,
    cachePresent: false,
    record: null,
  });
  const [checkingModel, setCheckingModel] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [recognizedText, setRecognizedText] = useState("");
  const [lastSaved, setLastSaved] = useState<LastSavedFeedback | null>(null);
  const [errorBanner, setErrorBanner] = useState<{
    code?: SpeechErrorCode;
    message: string;
  } | null>(null);
  const [pendingIntent, setPendingIntent] =
    useState<ParsedTransactionIntent | null>(null);
  const [duplicatePrompt, setDuplicatePrompt] = useState<{
    customerName: string;
    amount: number;
    type: TransactionType;
    rawTranscript: string;
  } | null>(null);
  const [overpaymentPrompt, setOverpaymentPrompt] = useState<{
    customerName: string;
    amount: number;
    currentBalance: number;
    rawTranscript: string;
  } | null>(null);

  const activeSessionRef = useRef<{ stop: () => void; abort: () => void } | null>(
    null
  );

  useEffect(() => {
    checkOfflineModelStatus()
      .then((status) => setModelStatus(status))
      .finally(() => setCheckingModel(false));

    return () => {
      activeSessionRef.current?.abort();
    };
  }, []);

  const langConfig = getLanguageConfig(language);

  function clearTransientPrompts() {
    setErrorBanner(null);
    setPendingIntent(null);
    setDuplicatePrompt(null);
    setOverpaymentPrompt(null);
  }

  function handleMicTap() {
    if (isProcessing) return;

    if (isListening) {
      activeSessionRef.current?.stop();
      return;
    }

    if (!modelStatus.installed) {
      setErrorBanner({
        code: "model-not-installed",
        message:
          "Download the offline voice model above first (one-time setup), or use Manual Entry below.",
      });
      return;
    }

    clearTransientPrompts();
    setRecognizedText("");

    const session = startOfflineAudioCapture({
      language,
      onStart: () => {
        setIsListening(true);
      },
      onProcessing: () => {
        setIsListening(false);
        setIsProcessing(true);
      },
      onFinalTranscript: async (finalText) => {
        setRecognizedText(finalText);
        setIsProcessing(false);
        const result = await onTranscriptCaptured(finalText);

        if (result.autoSaved) {
          setLastSaved(result.autoSaved);
          return;
        }
        if (result.duplicateCandidate) {
          setDuplicatePrompt(result.duplicateCandidate);
          return;
        }
        if (result.overpaymentCandidate) {
          setOverpaymentPrompt(result.overpaymentCandidate);
          return;
        }
        if (result.intent) {
          setPendingIntent(result.intent);
          return;
        }
        if (result.errorMessage) {
          setErrorBanner({ message: result.errorMessage });
        }
      },
      onError: (code, message) => {
        setIsListening(false);
        setIsProcessing(false);
        if (code !== "aborted") {
          setErrorBanner({ code, message });
        }
      },
      onEnd: () => {
        setIsListening(false);
        setIsProcessing(false);
        activeSessionRef.current = null;
      },
    });

    activeSessionRef.current = session;
  }

  const micDisabled = !audioSupported || isProcessing;

  return (
    <section
      aria-label="Quick voice entry"
      className="bg-white rounded-3xl border-2 border-teal-200 p-5 shadow-sm space-y-4"
    >
      {!checkingModel && (
        <OfflineModelSetup
          status={modelStatus}
          onStatusChange={setModelStatus}
        />
      )}

      <div className="flex flex-col items-center text-center">
        <p className="text-xs font-bold uppercase tracking-wider text-teal-800 mb-1">
          Tap Mic &amp; Speak Once (Offline)
        </p>
        <p className="text-sm text-slate-600 mb-4">
          Example:{" "}
          <span className="font-semibold text-slate-900">
            &ldquo;{langConfig.creditExample}&rdquo;
          </span>{" "}
          or{" "}
          <span className="font-semibold text-slate-900">
            &ldquo;{langConfig.paymentExample}&rdquo;
          </span>
        </p>

        <button
          type="button"
          onClick={handleMicTap}
          disabled={micDisabled}
          aria-label={
            isListening
              ? "Stop voice recording"
              : isProcessing
                ? "Recognizing speech offline"
                : "Tap to record voice transaction"
          }
          className={`relative flex items-center justify-center w-28 h-28 rounded-full shadow-lg transition-transform active:scale-95 focus:outline-none focus:ring-4 ${
            !audioSupported || !modelStatus.installed
              ? "bg-slate-200 text-slate-500"
              : isProcessing
                ? "bg-amber-600 text-white cursor-wait"
                : isListening
                  ? "bg-rose-600 hover:bg-rose-700 text-white focus:ring-rose-200"
                  : "bg-teal-700 hover:bg-teal-800 text-white focus:ring-teal-200"
          }`}
        >
          {isProcessing ? (
            <Loader2 className="w-10 h-10 animate-spin" />
          ) : isListening ? (
            <Square className="w-10 h-10 fill-current" />
          ) : (
            <Mic className="w-12 h-12" />
          )}
        </button>

        <p className="mt-3 text-sm font-bold text-slate-800">
          {!audioSupported
            ? "Microphone recording not supported in this browser"
            : !modelStatus.installed
              ? "Install offline model above to enable voice"
              : isProcessing
                ? "Understanding speech locally..."
                : isListening
                  ? "Listening... Tap to stop & save"
                  : "Tap microphone to record"}
        </p>

        {recognizedText && (
          <div className="mt-3 w-full rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-800 flex items-center justify-center gap-2">
            <Volume2 className="w-4 h-4 text-teal-700 shrink-0" />
            <span className="italic">&ldquo;{recognizedText}&rdquo;</span>
          </div>
        )}
      </div>

      {lastSaved &&
        !isListening &&
        !isProcessing &&
        !errorBanner &&
        !pendingIntent && (
          <div
            role="status"
            className="rounded-2xl bg-emerald-50 border border-emerald-300 p-3.5 text-emerald-950"
          >
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="flex-1 text-left">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-base">
                    {lastSaved.transaction.customerName}
                  </span>
                  <span
                    className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                      lastSaved.transaction.type === "credit"
                        ? "bg-rose-100 text-rose-800"
                        : "bg-emerald-200 text-emerald-900"
                    }`}
                  >
                    {lastSaved.transaction.type === "credit"
                      ? `+ ${formatINR(lastSaved.transaction.amount)} Credit`
                      : `- ${formatINR(lastSaved.transaction.amount)} Paid`}
                  </span>
                </div>
                <p className="text-xs text-emerald-800 mt-1">
                  Updated balance:{" "}
                  <span className="font-bold">
                    {formatINR(lastSaved.updatedBalance)}
                  </span>
                  {lastSaved.isNewCustomer ? " • New customer added" : ""}
                </p>
              </div>
            </div>
          </div>
        )}

      {errorBanner && (
        <div
          role="alert"
          className="rounded-2xl bg-rose-50 border border-rose-300 p-3.5 text-rose-950 text-left"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
            <div className="space-y-2 flex-1">
              <p className="text-sm font-semibold">{errorBanner.message}</p>
              <button
                type="button"
                onClick={() => onOpenManualEntry()}
                className="text-xs font-bold text-rose-900 underline"
              >
                Enter manually instead
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingIntent && pendingIntent.status === "ambiguous_customer" && (
        <div className="rounded-2xl bg-amber-50 border border-amber-300 p-3.5 text-left space-y-2">
          <p className="text-sm font-bold text-amber-950">
            Which customer for {formatINR(pendingIntent.amount ?? 0)} (
            {pendingIntent.type})?
          </p>
          <div className="flex flex-wrap gap-2">
            {pendingIntent.candidateCustomers?.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={async () => {
                  await onResolveAmbiguousCustomer(
                    c,
                    pendingIntent.amount ?? 0,
                    pendingIntent.type,
                    pendingIntent.rawTranscript
                  );
                  setPendingIntent(null);
                }}
                className="px-3 py-2 rounded-xl bg-white border border-amber-400 font-bold text-sm text-slate-900 hover:bg-amber-100"
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {pendingIntent &&
        (pendingIntent.status === "unclear_name" ||
          pendingIntent.status === "unclear_amount") && (
          <div className="rounded-2xl bg-amber-50 border border-amber-300 p-3.5 text-left space-y-2">
            <p className="text-sm font-bold text-amber-950">
              {pendingIntent.reason}
            </p>
            <p className="text-xs text-amber-900">
              Heard: &ldquo;{pendingIntent.rawTranscript}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => {
                onOpenManualEntry({
                  customerName: pendingIntent.customerName,
                  amount: pendingIntent.amount,
                  type: pendingIntent.type,
                  rawTranscript: pendingIntent.rawTranscript,
                });
                setPendingIntent(null);
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-700 text-white text-xs font-bold hover:bg-amber-800"
            >
              Fix &amp; Save Manually
            </button>
          </div>
        )}

      {duplicatePrompt && (
        <div className="rounded-2xl bg-amber-50 border border-amber-300 p-3.5 text-left space-y-2">
          <p className="text-sm font-bold text-amber-950">
            Same {formatINR(duplicatePrompt.amount)} {duplicatePrompt.type} for{" "}
            {duplicatePrompt.customerName} was just recorded. Save again?
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={async () => {
                await onForceSaveDuplicate(duplicatePrompt);
                setDuplicatePrompt(null);
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-700 text-white text-xs font-bold"
            >
              Yes, Save Again
            </button>
            <button
              type="button"
              onClick={() => setDuplicatePrompt(null)}
              className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-800 text-xs font-bold"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {overpaymentPrompt && (
        <div className="rounded-2xl bg-amber-50 border border-amber-300 p-3.5 text-left space-y-2">
          <p className="text-sm font-bold text-amber-950">
            {overpaymentPrompt.customerName} owes{" "}
            {formatINR(overpaymentPrompt.currentBalance)}, which is less than{" "}
            {formatINR(overpaymentPrompt.amount)}. Record as advance adjustment?
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={async () => {
                await onConfirmOverpayment(overpaymentPrompt);
                setOverpaymentPrompt(null);
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-700 text-white text-xs font-bold"
            >
              Record Adjustment
            </button>
            <button
              type="button"
              onClick={() => setOverpaymentPrompt(null)}
              className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-800 text-xs font-bold"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="pt-3 border-t border-slate-100 flex justify-center">
        <button
          type="button"
          onClick={() => onOpenManualEntry()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold transition-colors"
        >
          <Keyboard className="w-4 h-4" />
          <span>Manual Entry / Type</span>
        </button>
      </div>
    </section>
  );
}
