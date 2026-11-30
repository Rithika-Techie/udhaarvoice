// ABOUTME: Conditions 16kHz mono PCM audio using VAD silence trimming and normalization.
// ABOUTME: Computes RMS, peak, and clipping diagnostics to improve Whisper accuracy.

export interface ConditionedAudioResult {
  samples: Float32Array;
  durationSec: number;
  trimmedDurationSec: number;
  rmsLevel: number;
  peakLevel: number;
  conditionedPeak: number;
  clippedSamples: number;
  isTooQuiet: boolean;
  isClipped: boolean;
}

const FRAME_MS = 20;
const PAD_MS = 150;
const MIN_ACTIVE_RMS = 0.006;
const QUIET_RMS_THRESHOLD = 0.004;
const CLIPPING_THRESHOLD = 0.99;
const TARGET_PEAK = 0.75;
const MAX_GAIN = 8;

export function conditionAudioForWhisper(
  input: Float32Array,
  sampleRate = 16000
): ConditionedAudioResult {
  if (input.length === 0) {
    return {
      samples: input,
      durationSec: 0,
      trimmedDurationSec: 0,
      rmsLevel: 0,
      peakLevel: 0,
      conditionedPeak: 0,
      clippedSamples: 0,
      isTooQuiet: true,
      isClipped: false,
    };
  }

  let sum = 0;
  let sumSq = 0;
  let peakLevel = 0;
  let clippedSamples = 0;

  for (let i = 0; i < input.length; i++) {
    const val = input[i];
    sum += val;
    sumSq += val * val;
    const abs = Math.abs(val);
    if (abs > peakLevel) peakLevel = abs;
    if (abs >= CLIPPING_THRESHOLD) clippedSamples += 1;
  }

  const mean = sum / input.length;
  const rmsLevel = Math.sqrt(sumSq / input.length);
  const durationSec = input.length / sampleRate;
  const isTooQuiet = rmsLevel < QUIET_RMS_THRESHOLD;
  const isClipped = clippedSamples >= 10;

  // Remove DC offset
  const centered = new Float32Array(input.length);
  for (let i = 0; i < input.length; i++) {
    centered[i] = input[i] - mean;
  }

  // Frame-based VAD trimming to remove leading/trailing silence that causes Whisper hallucinations
  const frameSize = Math.max(1, Math.floor((sampleRate * FRAME_MS) / 1000));
  const padSamples = Math.floor((sampleRate * PAD_MS) / 1000);
  const activeThreshold = Math.max(MIN_ACTIVE_RMS, rmsLevel * 0.35);

  let firstActiveSample = -1;
  let lastActiveSample = -1;

  for (let start = 0; start < centered.length; start += frameSize) {
    const end = Math.min(centered.length, start + frameSize);
    let frameSq = 0;
    for (let i = start; i < end; i++) {
      frameSq += centered[i] * centered[i];
    }
    const frameRms = Math.sqrt(frameSq / (end - start));
    if (frameRms >= activeThreshold) {
      if (firstActiveSample === -1) firstActiveSample = start;
      lastActiveSample = end;
    }
  }

  const sliceStart =
    firstActiveSample === -1 ? 0 : Math.max(0, firstActiveSample - padSamples);
  const sliceEnd =
    lastActiveSample === -1
      ? centered.length
      : Math.min(centered.length, lastActiveSample + padSamples);

  const trimmed = centered.slice(sliceStart, sliceEnd);

  // Peak normalize speech (with bounded gain so pure noise isn't over-amplified)
  let trimmedPeak = 0;
  for (let i = 0; i < trimmed.length; i++) {
    const abs = Math.abs(trimmed[i]);
    if (abs > trimmedPeak) trimmedPeak = abs;
  }

  const gain =
    trimmedPeak > 0.01 && trimmedPeak < TARGET_PEAK
      ? Math.min(MAX_GAIN, TARGET_PEAK / trimmedPeak)
      : 1;

  const normalized = new Float32Array(trimmed.length);
  let conditionedPeak = 0;
  for (let i = 0; i < trimmed.length; i++) {
    const scaled = Math.max(-1, Math.min(1, trimmed[i] * gain));
    normalized[i] = scaled;
    const abs = Math.abs(scaled);
    if (abs > conditionedPeak) conditionedPeak = abs;
  }

  return {
    samples: normalized,
    durationSec,
    trimmedDurationSec: normalized.length / sampleRate,
    rmsLevel,
    peakLevel,
    conditionedPeak,
    clippedSamples,
    isTooQuiet,
    isClipped,
  };
}
