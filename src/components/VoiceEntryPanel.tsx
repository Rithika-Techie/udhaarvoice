// ABOUTME: Renders the tap-to-record offline microphone workflow with safe confirmation preview.
// ABOUTME: Displays live audio level, mic positioning tips, candidate selection, and diagnostics.
"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Activity,
  AlertCircle,
  Check,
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
  type AudioCaptureMeta,
  type OfflineModelStatus,
  type SpeechErrorCode,
} from "@/lib/speech";
import { transcribeHybrid } from "@/lib/sttProvider";
import type {
  AudioDiagnostics,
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

export interface VoicePreviewDraft {
  intent: ParsedTransactionIntent;
  selectedCustomer: Customer | null;
  customerName: string;
  amount: number | null;
  type: TransactionType;
  items?: string;
  diagnostics?: AudioDiagnostics;
}

interface VoiceEntryPanelProps {
  language: LanguageCode;
  customers: Customer[];
  onParseTranscript: (transcript: string) => ParsedTransactionIntent;
  onConfirmVoiceDraft: (draft: {
    selectedCustomer: Customer | null;
    customerName: string;
    amount: number;
    type: TransactionType;
    items?: string;
    rawTranscript: string;
    forceDuplicate?: boolean;
    allowOverpaymentAdjustment?: boolean;
  }) => Promise<{
    saved?: LastSavedFeedback;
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
    errorMessage?: string;
  }>;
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
  customers,
  onParseTranscript,
  onConfirmVoiceDraft,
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
  const [audioLevel, setAudioLevel] = useState(0);
  const [recognizedText, setRecognizedText] = useState("");
  const [providerMeta, setProviderMeta] = useState<AudioCaptureMeta | null>(
    null
  );
  const [lastSaved, setLastSaved] = useState<LastSavedFeedback | null>(null);
  const [previewDraft, setPreviewDraft] = useState<VoicePreviewDraft | null>(
    null
  );
  const [editAmountInput, setEditAmountInput] = useState("");
  const [editNameInput, setEditNameInput] = useState("");
  const [typeConfirmed, setTypeConfirmed] = useState(true);
  const [confirmNewCustomer, setConfirmNewCustomer] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [lastDiagnostics, setLastDiagnostics] =
    useState<AudioDiagnostics | null>(null);
  const [errorBanner, setErrorBanner] = useState<{
    code?: SpeechErrorCode;
    message: string;
  } | null>(null);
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
    setPreviewDraft(null);
    setDuplicatePrompt(null);
    setOverpaymentPrompt(null);
  }

  function handleMicTap() {
    if (isProcessing) return;

    if (isListening) {
      activeSessionRef.current?.stop();
      return;
    }

    const isOnline =
      typeof navigator !== "undefined" ? navigator.onLine : false;

    if (!modelStatus.installed && !isOnline) {
      setErrorBanner({
        code: "model-not-installed",
        message:
          "Download the offline voice model above first (one-time setup), or use Manual Entry below.",
      });
      return;
    }

    clearTransientPrompts();
    setRecognizedText("");
    setProviderMeta(null);

    const session = startOfflineAudioCapture({
      language,
      allowWithoutLocalModel: isOnline,
      transcribeOverride: (samples) =>
        transcribeHybrid({
          samples,
          language,
          customers,
          mode: "transcribe",
        }),
      onStart: () => {
        setIsListening(true);
      },
      onAudioLevel: (level) => {
        setAudioLevel(level);
      },
      onProcessing: () => {
        setIsListening(false);
        setIsProcessing(true);
      },
      onFinalTranscript: (finalText, diagnostics, meta) => {
        setRecognizedText(finalText);
        setProviderMeta(meta ?? null);
        if (diagnostics) setLastDiagnostics(diagnostics);
        setIsProcessing(false);

        const intent = onParseTranscript(finalText);
        if (intent.status === "empty") {
          setErrorBanner({
            code: "no-speech",
            message: intent.reason ?? "No speech detected. Tap to try again.",
          });
          return;
        }

        setEditAmountInput(
          intent.amount !== null ? String(intent.amount) : ""
        );
        setEditNameInput(intent.customerName);
        setTypeConfirmed(intent.typeConfidence === "high");
        setConfirmNewCustomer(false);
        setPreviewDraft({
          intent,
          selectedCustomer: intent.matchedCustomer ?? null,
          customerName: intent.customerName,
          amount: intent.amount,
          type: intent.type,
          items: intent.items,
          diagnostics,
        });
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
        setAudioLevel(0);
        activeSessionRef.current = null;
      },
    });

    activeSessionRef.current = session;
  }

  async function handleConfirmDraft(
    opts: {
      forceDuplicate?: boolean;
      allowOverpaymentAdjustment?: boolean;
    } = {}
  ) {
    if (!previewDraft) return;
    const parsedAmount = Number.parseFloat(editAmountInput);
    const finalName = previewDraft.selectedCustomer
      ? previewDraft.selectedCustomer.name
      : editNameInput.trim();

    if (finalName.length < 2) {
      setErrorBanner({
        message: "Select an existing customer or enter a valid name.",
      });
      return;
    }

    const isCreatingNewCustomer =
      !previewDraft.selectedCustomer &&
      customers.every((c) => c.normalizedName !== finalName.toLowerCase());

    if (isCreatingNewCustomer && !confirmNewCustomer) {
      setErrorBanner({
        message: `Confirm creating new customer "${finalName}" before saving.`,
      });
      return;
    }

    if (!typeConfirmed) {
      setErrorBanner({
        message: "Transaction type was not heard clearly. Tap Credit or Paid to confirm.",
      });
      return;
    }

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorBanner({
        message: "Enter a valid rupee amount greater than ₹0.",
      });
      return;
    }

    const res = await onConfirmVoiceDraft({
      selectedCustomer: previewDraft.selectedCustomer,
      customerName: finalName,
      amount: parsedAmount,
      type: previewDraft.type,
      items: previewDraft.items,
      rawTranscript: previewDraft.intent.rawTranscript,
      forceDuplicate: opts.forceDuplicate,
      allowOverpaymentAdjustment: opts.allowOverpaymentAdjustment,
    });

    if (res.saved) {
      setLastSaved(res.saved);
      setPreviewDraft(null);
      setErrorBanner(null);
      return;
    }
    if (res.duplicateCandidate) {
      setDuplicatePrompt(res.duplicateCandidate);
      return;
    }
    if (res.overpaymentCandidate) {
      setOverpaymentPrompt(res.overpaymentCandidate);
      return;
    }
    if (res.errorMessage) {
      setErrorBanner({ message: res.errorMessage });
    }
  }

  const micDisabled = !audioSupported || isProcessing;
  const isNameUncertain =
    previewDraft !== null &&
    (previewDraft.intent.status === "ambiguous_customer" ||
      previewDraft.intent.status === "unclear_name" ||
      (!previewDraft.selectedCustomer &&
        previewDraft.intent.customerConfidence < 0.8));
  const isAmountUncertain =
    previewDraft !== null &&
    (previewDraft.intent.status === "unclear_amount" ||
      previewDraft.intent.amountConfidence === "low" ||
      previewDraft.amount === null);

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
        <p className="text-xs text-slate-500 mb-2">
          Hold phone 15–25 cm away • Speak clearly in one short phrase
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

        {isListening && (
          <div className="mt-3 w-48 space-y-1">
            <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-rose-600 transition-all duration-75"
                style={{ width: `${Math.max(8, Math.round(audioLevel * 100))}%` }}
              />
            </div>
            <p className="text-[11px] font-semibold text-rose-700">
              Mic level {audioLevel > 0.15 ? "good" : "speak closer"}
            </p>
          </div>
        )}

        <p className="mt-3 text-sm font-bold text-slate-800">
          {!audioSupported
            ? "Microphone recording not supported in this browser"
            : !modelStatus.installed
              ? "Install offline model above to enable voice"
              : isProcessing
                ? "Understanding speech locally..."
                : isListening
                  ? "Listening... Tap to stop"
                  : "Tap microphone to record"}
        </p>

        {recognizedText && (
          <div className="mt-3 w-full rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-800 space-y-1">
            <div className="flex items-center justify-center gap-2">
              <Volume2 className="w-4 h-4 text-teal-700 shrink-0" />
              <span className="italic">&ldquo;{recognizedText}&rdquo;</span>
            </div>
            {providerMeta?.provider && (
              <p className="text-[11px] font-semibold text-slate-600">
                {providerMeta.provider === "sarvam"
                  ? `Provider: Sarvam Saaras v4 (${providerMeta.metadata?.mode ?? "codemix"})`
                  : `Provider: Whisper Local (Offline${
                      providerMeta.metadata?.fallbackReason
                        ? ` • ${providerMeta.metadata.fallbackReason}`
                        : ""
                    })`}
              </p>
            )}
            {lastDiagnostics?.isClipped && (
              <p className="text-[11px] font-semibold text-amber-800">
                Audio clipped ({lastDiagnostics.clippedSamples} samples). Hold
                phone slightly farther away if recognition looks wrong.
              </p>
            )}
          </div>
        )}
      </div>

      {previewDraft && (
        <div
          role="region"
          aria-label="Transaction confirmation preview"
          className={`rounded-2xl border-2 p-4 text-left space-y-3 ${
            isNameUncertain || isAmountUncertain || !typeConfirmed
              ? "bg-amber-50 border-amber-400"
              : "bg-teal-50/70 border-teal-400"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
              {isNameUncertain || isAmountUncertain || !typeConfirmed
                ? "Check Highlighted Field Before Saving"
                : "Confirm Entry"}
            </span>
            <span className="text-[11px] font-semibold text-slate-600">
              Match:{" "}
              {Math.round(previewDraft.intent.customerConfidence * 100)}%
            </span>
          </div>

          <div
            className={`rounded-xl p-2.5 border ${
              isNameUncertain
                ? "bg-white border-amber-500 ring-2 ring-amber-200"
                : "bg-white border-slate-200"
            }`}
          >
            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
              Customer {isNameUncertain ? "(Verify)" : ""}
            </label>
            <input
              type="text"
              value={
                previewDraft.selectedCustomer
                  ? previewDraft.selectedCustomer.name
                  : editNameInput
              }
              onChange={(e) => {
                setPreviewDraft({
                  ...previewDraft,
                  selectedCustomer: null,
                });
                setEditNameInput(e.target.value);
              }}
              placeholder="Customer name"
              className="w-full text-base font-bold text-slate-900 focus:outline-none"
            />
            {previewDraft.intent.customerCandidates &&
              previewDraft.intent.customerCandidates.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {previewDraft.intent.customerCandidates
                    .slice(0, 4)
                    .map(({ customer, score }) => {
                      const active =
                        previewDraft.selectedCustomer?.id === customer.id;
                      return (
                        <button
                          key={customer.id}
                          type="button"
                          onClick={() => {
                            setPreviewDraft({
                              ...previewDraft,
                              selectedCustomer: customer,
                              customerName: customer.name,
                            });
                            setEditNameInput(customer.name);
                          }}
                          className={`text-xs px-2.5 py-1 rounded-full font-bold border ${
                            active
                              ? "bg-teal-700 text-white border-teal-700"
                              : "bg-slate-100 text-slate-800 border-slate-300"
                          }`}
                        >
                          {customer.name} ({Math.round(score * 100)}%)
                        </button>
                      );
                    })}
                </div>
              )}
            {!previewDraft.selectedCustomer &&
              editNameInput.trim().length >= 2 &&
              customers.every(
                (c) =>
                  c.normalizedName !== editNameInput.trim().toLowerCase()
              ) && (
                <label className="flex items-center gap-2 text-xs font-semibold text-amber-900 mt-2 pt-2 border-t border-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmNewCustomer}
                    onChange={(e) => setConfirmNewCustomer(e.target.checked)}
                    className="w-4 h-4 rounded border-amber-400"
                  />
                  <span>
                    Confirm new customer &ldquo;{editNameInput.trim()}&rdquo;
                  </span>
                </label>
              )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div
              className={`rounded-xl p-2.5 border ${
                isAmountUncertain
                  ? "bg-white border-amber-500 ring-2 ring-amber-200"
                  : "bg-white border-slate-200"
              }`}
            >
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                Amount (₹) {isAmountUncertain ? "(Verify)" : ""}
              </label>
              <input
                type="number"
                inputMode="decimal"
                value={editAmountInput}
                onChange={(e) => setEditAmountInput(e.target.value)}
                placeholder="₹0"
                className="w-full text-lg font-extrabold text-slate-900 focus:outline-none"
              />
            </div>

            <div
              className={`rounded-xl p-2.5 border ${
                !typeConfirmed
                  ? "bg-white border-amber-500 ring-2 ring-amber-200"
                  : "bg-white border-slate-200"
              }`}
            >
              <span className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                Type {!typeConfirmed ? "(Select)" : ""}
              </span>
              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewDraft({ ...previewDraft, type: "credit" });
                    setTypeConfirmed(true);
                  }}
                  className={`py-1.5 rounded-lg text-xs font-bold ${
                    typeConfirmed && previewDraft.type === "credit"
                      ? "bg-rose-600 text-white"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  Credit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewDraft({ ...previewDraft, type: "payment" });
                    setTypeConfirmed(true);
                  }}
                  className={`py-1.5 rounded-lg text-xs font-bold ${
                    typeConfirmed && previewDraft.type === "payment"
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  Paid
                </button>
              </div>
            </div>
          </div>

          {previewDraft.items && (
            <p className="text-xs text-slate-700 bg-white rounded-xl px-3 py-2 border border-slate-200">
              <strong>Items:</strong> {previewDraft.items}
            </p>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => handleConfirmDraft()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm py-3 shadow-xs"
            >
              <Check className="w-4 h-4" />
              <span>Confirm &amp; Save</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewDraft(null)}
              className="px-4 rounded-xl bg-white border border-slate-300 text-slate-700 font-bold text-sm py-3"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {lastSaved && !isListening && !isProcessing && !previewDraft && !errorBanner && (
        <div
          role="status"
          className="rounded-2xl bg-emerald-50 border border-emerald-300 p-3.5 text-emerald-950"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div className="flex-1 text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-base">
                  Saved. Ready for next customer.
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
                {lastSaved.transaction.customerName} • Updated balance:{" "}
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
                setDuplicatePrompt(null);
                await handleConfirmDraft({ forceDuplicate: true });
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
                setOverpaymentPrompt(null);
                await handleConfirmDraft({ allowOverpaymentAdjustment: true });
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

      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onOpenManualEntry()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold transition-colors"
        >
          <Keyboard className="w-4 h-4" />
          <span>Manual Entry / Type</span>
        </button>

        {process.env.NODE_ENV !== "production" && (
          <button
            type="button"
            onClick={() => setShowDiagnostics((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>{showDiagnostics ? "Hide Diagnostics" : "Diagnostics"}</span>
          </button>
        )}
      </div>

      {process.env.NODE_ENV !== "production" &&
        showDiagnostics &&
        lastDiagnostics && (
          <div className="rounded-xl bg-slate-900 text-slate-100 p-3 text-[11px] font-mono space-y-1 text-left">
            <p>
              Sample Rate: {lastDiagnostics.sampleRate} Hz | Raw:{" "}
              {lastDiagnostics.durationSec}s | Speech:{" "}
              {lastDiagnostics.trimmedDurationSec}s
            </p>
            <p>
              RMS: {lastDiagnostics.rmsLevel} | Peak:{" "}
              {lastDiagnostics.peakLevel} | Clipped:{" "}
              {lastDiagnostics.clippedSamples} (
              {lastDiagnostics.isClipped ? "CLIPPING" : "OK"})
            </p>
            <p>
              Whisper Time: {lastDiagnostics.inferenceMs} ms | Transcript:{" "}
              {JSON.stringify(lastDiagnostics.rawTranscript)}
            </p>
          </div>
        )}
    </section>
  );
}
