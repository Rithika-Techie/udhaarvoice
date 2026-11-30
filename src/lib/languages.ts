// ABOUTME: Configures supported Indian languages for Web Speech API recognition.
// ABOUTME: Provides display labels and realistic voice phrase examples per language.
import type { LanguageCode } from "@/types/ledger";

export interface LanguageConfig {
  code: LanguageCode;
  whisperLanguage: string;
  label: string;
  nativeLabel: string;
  shortLabel: string;
  creditExample: string;
  paymentExample: string;
}

export const SUPPORTED_LANGUAGES: LanguageConfig[] = [
  {
    code: "en-IN",
    whisperLanguage: "english",
    label: "English (India)",
    nativeLabel: "English",
    shortLabel: "EN",
    creditExample: "Ramesh 500 rupees",
    paymentExample: "Ramesh paid 200",
  },
  {
    code: "hi-IN",
    whisperLanguage: "hindi",
    label: "Hindi",
    nativeLabel: "हिन्दी",
    shortLabel: "हि",
    creditExample: "रमेश 500 रुपये",
    paymentExample: "रमेश ने 200 दिए",
  },
  {
    code: "kn-IN",
    whisperLanguage: "kannada",
    label: "Kannada",
    nativeLabel: "ಕನ್ನಡ",
    shortLabel: "ಕ",
    creditExample: "ರಮೇಶ್ 500 ರೂಪಾಯಿ",
    paymentExample: "ರಮೇಶ್ 200 ಕೊಟ್ಟರು",
  },
  {
    code: "ta-IN",
    whisperLanguage: "tamil",
    label: "Tamil",
    nativeLabel: "தமிழ்",
    shortLabel: "த",
    creditExample: "ரமேஷ் 500 ரூபாய்",
    paymentExample: "ரமேஷ் 200 கொடுத்தார்",
  },
  {
    code: "te-IN",
    whisperLanguage: "telugu",
    label: "Telugu",
    nativeLabel: "తెలుగు",
    shortLabel: "తె",
    creditExample: "రమేష్ 500 రూపాయలు",
    paymentExample: "రమేష్ 200 ఇచ్చారు",
  },
];

export const DEFAULT_LANGUAGE: LanguageCode = "en-IN";

export function getLanguageConfig(code: LanguageCode): LanguageConfig {
  return (
    SUPPORTED_LANGUAGES.find((lang) => lang.code === code) ??
    SUPPORTED_LANGUAGES[0]
  );
}
