// ABOUTME: Server-side Next.js API route proxying short 16kHz WAV audio to Sarvam Saaras v4.
// ABOUTME: Keeps SARVAM_API_KEY strictly on the server and handles auth/rate-limit/timeouts.
import { NextResponse } from "next/server";
import { validatePcm16Wav } from "@/lib/wav";

const SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text";
const SARVAM_MODEL = "saaras:v4";
const MAX_WAV_BYTES = 2 * 1024 * 1024; // 2 MB (~60s max, well above 30s limit)
const UPSTREAM_TIMEOUT_MS = 12_000;
const ALLOWED_MODES = new Set(["transcribe", "codemix", "translit"]);
const ALLOWED_LANGUAGES = new Set([
  "unknown",
  "en-IN",
  "hi-IN",
  "kn-IN",
  "ta-IN",
  "te-IN",
]);

function sanitizeKeyterms(raw: FormDataEntryValue | null): string[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of parsed) {
      if (typeof item !== "string") continue;
      const cleaned = item.trim().slice(0, 64);
      if (cleaned.length < 2) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(cleaned);
      if (result.length >= 50) break;
    }
    return result;
  } catch {
    return [];
  }
}

export async function POST(request: Request) {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error: "SARVAM_NOT_CONFIGURED",
        message: "SARVAM_API_KEY is not set on the server.",
      },
      { status: 503 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "INVALID_REQUEST", message: "Expected multipart/form-data." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof Blob)) {
    return NextResponse.json(
      { error: "MISSING_AUDIO", message: "Audio file is required." },
      { status: 400 }
    );
  }

  if (file.size > MAX_WAV_BYTES) {
    return NextResponse.json(
      { error: "AUDIO_TOO_LARGE", message: "Audio exceeds 2 MB limit." },
      { status: 413 }
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const wavCheck = validatePcm16Wav(arrayBuffer);
  if (!wavCheck.valid) {
    return NextResponse.json(
      {
        error: "INVALID_WAV",
        message: wavCheck.reason ?? "Invalid 16kHz mono PCM WAV audio.",
      },
      { status: 400 }
    );
  }

  const rawMode = formData.get("mode");
  const mode =
    typeof rawMode === "string" && ALLOWED_MODES.has(rawMode)
      ? rawMode
      : "codemix";

  const rawLang = formData.get("language_code");
  const languageCode =
    typeof rawLang === "string" && ALLOWED_LANGUAGES.has(rawLang)
      ? rawLang
      : "unknown";

  const keyterms = sanitizeKeyterms(formData.get("keyterms"));

  const upstreamForm = new FormData();
  upstreamForm.append(
    "file",
    new Blob([arrayBuffer], { type: "audio/wav" }),
    "recording.wav"
  );
  upstreamForm.append("model", SARVAM_MODEL);
  upstreamForm.append("mode", mode);
  upstreamForm.append("language_code", languageCode);
  if (keyterms.length > 0) {
    upstreamForm.append("keyterms", JSON.stringify(keyterms));
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  const startedAt = Date.now();

  try {
    const upstreamRes = await fetch(SARVAM_STT_URL, {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey,
      },
      body: upstreamForm,
      signal: controller.signal,
    });

    const durationMs = Date.now() - startedAt;

    if (upstreamRes.status === 401 || upstreamRes.status === 403) {
      return NextResponse.json(
        {
          error: "SARVAM_AUTH_ERROR",
          message: "Sarvam API authentication failed. Check SARVAM_API_KEY.",
        },
        { status: 401 }
      );
    }

    if (upstreamRes.status === 429) {
      return NextResponse.json(
        {
          error: "SARVAM_RATE_LIMIT",
          message: "Sarvam API rate limit reached. Falling back to offline Whisper.",
        },
        { status: 429 }
      );
    }

    if (!upstreamRes.ok) {
      return NextResponse.json(
        {
          error: "SARVAM_UPSTREAM_ERROR",
          message: `Sarvam API returned status ${upstreamRes.status}.`,
        },
        { status: 502 }
      );
    }

    const data = (await upstreamRes.json()) as {
      transcript?: string;
      language_code?: string;
      request_id?: string;
    };

    return NextResponse.json({
      transcript: (data.transcript ?? "").trim(),
      language: data.language_code,
      requestId: data.request_id,
      mode,
      durationMs,
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === "AbortError";
    return NextResponse.json(
      {
        error: isTimeout ? "SARVAM_TIMEOUT" : "SARVAM_NETWORK_ERROR",
        message: isTimeout
          ? "Sarvam API request timed out."
          : "Could not reach Sarvam API.",
      },
      { status: isTimeout ? 504 : 502 }
    );
  } finally {
    clearTimeout(timeout);
  }
}
