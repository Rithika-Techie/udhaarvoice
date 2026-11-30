// ABOUTME: First-time offline Whisper model setup card showing size, progress, and cache status.
// ABOUTME: Verifies local Cache API storage and prevents claiming offline readiness before install.
"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  HardDrive,
  Loader2,
  Trash2,
  WifiOff,
} from "lucide-react";
import {
  checkOfflineModelStatus,
  fetchModelDownloadInfo,
  formatBytes,
  installOfflineModel,
  OFFLINE_MODEL_ID,
  removeOfflineModel,
  type ModelDownloadProgress,
  type OfflineModelStatus,
} from "@/lib/speech";

interface OfflineModelSetupProps {
  status: OfflineModelStatus;
  onStatusChange: (nextStatus: OfflineModelStatus) => void;
}

export function OfflineModelSetup({
  status,
  onStatusChange,
}: OfflineModelSetupProps) {
  const [downloadBytes, setDownloadBytes] = useState<number | null>(null);
  const [fileCount, setFileCount] = useState<number | null>(null);
  const [sizeError, setSizeError] = useState<string | null>(null);
  const [progress, setProgress] = useState<ModelDownloadProgress | null>(null);
  const [installing, setInstalling] = useState(false);
  const [installError, setInstallError] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    if (status.installed) return;
    let active = true;

    fetchModelDownloadInfo()
      .then((info) => {
        if (!active) return;
        setDownloadBytes(info.totalBytes);
        setFileCount(info.fileCount);
        setSizeError(null);
      })
      .catch(() => {
        if (!active) return;
        setSizeError("Connect to the internet to check size and download.");
      });

    return () => {
      active = false;
    };
  }, [status.installed]);

  async function handleInstall() {
    setInstallError(null);
    setInstalling(true);
    setProgress({
      phase: "downloading",
      percent: 0,
      loadedBytes: 0,
      totalBytes: downloadBytes ?? 0,
    });

    try {
      await installOfflineModel((p) => setProgress(p));
      const next = await checkOfflineModelStatus();
      onStatusChange(next);
    } catch (err) {
      setInstallError(
        err instanceof Error
          ? err.message
          : "Download failed. Check your internet connection and try again."
      );
    } finally {
      setInstalling(false);
    }
  }

  async function handleRemove() {
    await removeOfflineModel();
    const next = await checkOfflineModelStatus();
    onStatusChange(next);
    setShowDetails(false);
    setProgress(null);
  }

  if (status.installed && status.record) {
    return (
      <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-950">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="font-bold truncate">
              Offline Voice Ready ({OFFLINE_MODEL_ID})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowDetails((prev) => !prev)}
            className="text-emerald-800 font-semibold underline shrink-0"
          >
            {showDetails ? "Hide" : "Details"}
          </button>
        </div>

        {showDetails && (
          <div className="mt-2 pt-2 border-t border-emerald-200 space-y-1.5 text-[11px] text-emerald-900">
            <p>
              <strong>Cached Size:</strong>{" "}
              {formatBytes(status.record.totalBytes)} ({status.record.fileCount}{" "}
              files in browser Cache API)
            </p>
            <p>
              <strong>Persistent Storage:</strong>{" "}
              {status.record.persistentStorageGranted
                ? "Granted by browser"
                : "Standard browser cache"}
            </p>
            <p>
              <strong>Verified:</strong>{" "}
              {new Date(status.record.installedAt).toLocaleString("en-IN")}
            </p>
            <button
              type="button"
              onClick={handleRemove}
              className="inline-flex items-center gap-1 text-rose-700 font-bold mt-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove Cached Model</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-amber-50 border-2 border-amber-300 p-4 space-y-3 text-left">
      <div className="flex items-start gap-2.5">
        <HardDrive className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
        <div className="space-y-1 flex-1">
          <h3 className="text-sm font-extrabold text-amber-950">
            First-Time Offline Voice Setup
          </h3>
          <p className="text-xs text-amber-900">
            Download the local speech model once so voice recording works
            without internet. Audio never leaves your device.
          </p>
        </div>
      </div>

      <div className="rounded-xl bg-white/80 border border-amber-200 p-3 text-xs space-y-1 text-slate-800">
        <p>
          <strong>Model:</strong> {OFFLINE_MODEL_ID} (Multilingual Quantized ONNX)
        </p>
        <p>
          <strong>Download Size:</strong>{" "}
          {downloadBytes !== null
            ? `${formatBytes(downloadBytes)} (${fileCount ?? "?"} files)`
            : sizeError ?? "Checking exact size..."}
        </p>
        <p>
          <strong>Status:</strong>{" "}
          {installing
            ? progress?.phase === "verifying"
              ? "Verifying locally..."
              : "Downloading..."
            : "Not Installed (internet required for first setup)"}
        </p>
      </div>

      {installing && progress && (
        <div className="space-y-1.5">
          <div className="w-full h-3 bg-amber-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-teal-700 transition-all duration-200"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-semibold text-amber-950">
            <span>
              {progress.phase === "verifying"
                ? "Verifying local WASM inference..."
                : `${progress.percent}% (${formatBytes(progress.loadedBytes)}${
                    progress.totalBytes > 0
                      ? ` / ${formatBytes(progress.totalBytes)}`
                      : ""
                  })`}
            </span>
            {progress.currentFile && (
              <span className="truncate max-w-[140px] text-amber-800">
                {progress.currentFile}
              </span>
            )}
          </div>
        </div>
      )}

      {installError && (
        <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs font-semibold text-rose-800">
          <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{installError}</span>
        </div>
      )}

      <button
        type="button"
        onClick={handleInstall}
        disabled={installing}
        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white font-bold text-sm py-3 shadow-xs transition-colors"
      >
        {installing ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>
              {progress?.phase === "verifying"
                ? "Verifying Offline Model..."
                : "Downloading Model..."}
            </span>
          </>
        ) : (
          <>
            <Download className="w-4 h-4" />
            <span>
              Download Offline Voice Model
              {downloadBytes ? ` (${formatBytes(downloadBytes)})` : ""}
            </span>
          </>
        )}
      </button>
    </div>
  );
}
