// ABOUTME: Encodes Float32Array audio into 16kHz mono PCM16 WAV and validates WAV headers.
// ABOUTME: Ensures only valid 16kHz mono short recordings are sent to speech providers.

const EXPECTED_SAMPLE_RATE = 16000;
const MIN_DURATION_SEC = 0.1;
const MAX_DURATION_SEC = 30;

export interface WavValidationResult {
  valid: boolean;
  reason?: string;
  sampleRate?: number;
  channels?: number;
  durationSec?: number;
}

export function encodePcm16Wav(
  samples: Float32Array,
  sampleRate = EXPECTED_SAMPLE_RATE
): ArrayBuffer {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, 1, true); // NumChannels = 1 (mono)
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // ByteRate
  view.setUint16(32, 2, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(
      offset,
      clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff,
      true
    );
    offset += 2;
  }

  return buffer;
}

export function validatePcm16Wav(buffer: ArrayBuffer): WavValidationResult {
  if (buffer.byteLength < 44) {
    return { valid: false, reason: "WAV file is too small." };
  }

  const view = new DataView(buffer);
  const readAscii = (offset: number, len: number) => {
    let out = "";
    for (let i = 0; i < len; i++) {
      out += String.fromCharCode(view.getUint8(offset + i));
    }
    return out;
  };

  if (readAscii(0, 4) !== "RIFF" || readAscii(8, 4) !== "WAVE") {
    return { valid: false, reason: "Invalid RIFF/WAVE header." };
  }

  const audioFormat = view.getUint16(20, true);
  const channels = view.getUint16(22, true);
  const sampleRate = view.getUint32(24, true);
  const bitsPerSample = view.getUint16(34, true);

  if (audioFormat !== 1) {
    return { valid: false, reason: "WAV must be uncompressed PCM." };
  }
  if (channels !== 1) {
    return { valid: false, reason: `WAV must be mono (got ${channels} channels).` };
  }
  if (sampleRate !== EXPECTED_SAMPLE_RATE) {
    return {
      valid: false,
      reason: `WAV sample rate must be ${EXPECTED_SAMPLE_RATE} Hz (got ${sampleRate} Hz).`,
    };
  }
  if (bitsPerSample !== 16) {
    return { valid: false, reason: "WAV must be 16-bit PCM." };
  }

  const dataBytes = buffer.byteLength - 44;
  const durationSec = dataBytes / (sampleRate * 2);
  if (durationSec < MIN_DURATION_SEC) {
    return { valid: false, reason: "Recording is too short (< 0.1s)." };
  }
  if (durationSec > MAX_DURATION_SEC) {
    return { valid: false, reason: "Recording exceeds 30s REST API limit." };
  }

  return {
    valid: true,
    sampleRate,
    channels,
    durationSec,
  };
}
