# UdhaarVoice — Voice-First Digital Credit Notebook

A multilingual, voice-first digital credit (*udhaar*) notebook built for small Indian shopkeepers (kirana stores, tea stalls, vegetable vendors, and local provision shops).

Tap the microphone, speak one short transaction (e.g., *"Ramesh 500 rupees credit"* or *"Ramesh paid 200"*), verify the compact preview, and immediately move on to the next customer — with zero required API keys to start.

---

## Key Features

- **Hybrid Speech Recognition (Sarvam Saaras v4 + Offline Whisper Fallback)**:
  - **Online (optional `SARVAM_API_KEY`)**: Uses a server-side Next.js route (`/api/stt`) calling Sarvam `saaras:v4` with up to 50 recent customer names as keyterms.
  - **Offline / Fallback (default zero-key)**: Runs `Xenova/whisper-base` (`q8` quantized ONNX) locally in the browser via WebAssembly (`public/ort/`) and caches the `77.5 MB` (12 files) model in browser Cache API with persistent storage requested (`navigator.storage.persist()`).
  - Automatic fallback to local Whisper whenever offline, unconfigured (`503`), or if an upstream cloud error occurs.
- **5 Indian Languages & Cross-Script Customer Matching**:
  - English (`en-IN`), Hindi (`hi-IN`), Kannada (`kn-IN`), Tamil (`ta-IN`), Telugu (`te-IN`).
  - Transliterates Devanagari, Kannada, Tamil, and Telugu transcripts to Latin phonetics (`transliterate.ts`) and ranks candidate matches across all existing customer records without silently merging homophones (e.g., `Anita` vs `Anitha`).
- **Transaction Safety & Manual Fallback**:
  - Compact confirmation preview highlights uncertain customer names, amounts, or transaction types (`typeConfidence`).
  - `Outstanding Balance = Total Credit - Total Payments`
  - Overpayment guard, 15-second duplicate guard, and fast Manual Entry fallback modal.
- **Local-First Storage (IndexedDB)**:
  - Stores customers, transactions, and preferences locally in browser IndexedDB (`udhaarvoice_db`) with `localStorage` fallback.
- **Realistic Demo Data**:
  - Pre-seeded with 5 village grocery shop customers (`Ramesh`, `Lakshmi`, `Suresh`, `Kumar`, `Meena`) and one-click **Reset Demo**.

---

## Tech Stack

- **Framework**: Next.js 16 (App Router, `--webpack` build), React 19, TypeScript
- **Styling**: Tailwind CSS v4 (`@tailwindcss/postcss`)
- **Speech Recognition**: Hybrid — Sarvam AI `saaras:v4` (`/api/stt`, optional) + `@huggingface/transformers` (`Xenova/whisper-base` `q8` ONNX WASM)
- **Audio Feedback**: Web Audio API (`AudioContext`)
- **Persistence**: IndexedDB (local-first) with `localStorage` fallback
- **Testing**: Vitest
- **Containerization**: Docker & Docker Compose

---

## Quick Start with Docker

No `.env` file or API keys are required for startup (runs with offline Whisper + Manual Entry).

```bash
docker compose up --build
```

Then open [http://localhost:3000](http://localhost:3000) in Google Chrome or Microsoft Edge.

> **Docker Verification Note**: `Dockerfile` and `docker-compose.yml` are configured for port `3000:3000`, but `docker compose up --build` has not yet been verified locally because Docker Desktop's Linux Engine was not running on the development host.

---

## Local Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) (and `http://localhost:3000/voice-lab` in dev mode for the 4-way STT evaluation lab).

### Optional Sarvam API Configuration

To enable Sarvam `saaras:v4` online recognition alongside offline Whisper fallback, copy `.env.example` to `.env.local` and set your server-side key:

```bash
cp .env.example .env.local
# Edit .env.local and set SARVAM_API_KEY=your_key_here
```

`SARVAM_API_KEY` is read strictly on the server in `src/app/api/stt/route.ts` and is never exposed to the browser.

### Run Tests, Lint & Build

```bash
npm test
npm run lint
npm run build
```

---

## Supported Voice Phrases

| Language | Credit Example | Payment Example |
| :--- | :--- | :--- |
| **English (`en-IN`)** | `"Ramesh 500 rupees credit"` / `"Add 300 to Lakshmi"` | `"Ramesh paid 200"` / `"Lakshmi gave 500"` |
| **Hindi (`hi-IN`)** | `"रमेश 500 रुपये उधार"` | `"रमेश ने 200 रुपये दिए"` |
| **Kannada (`kn-IN`)** | `"ರಮೇಶ್ 500 ರೂಪಾಯಿ"` | `"ರಮೇಶ್ 200 ಕೊಟ್ಟರು"` |
| **Tamil (`ta-IN`)** | `"ரமேஷ் 500 ரூபாய்"` | `"ரமேஷ் 200 கொடுத்தார்"` |
| **Telugu (`te-IN`)** | `"రమేష్ 500 రూపాయలు"` | `"రమేష్ 200 ఇచ్చారు"` |

---

## Known Limitations

- **Live human multilingual testing**: English WAVs (generated) have been tested end-to-end with Sarvam `saaras:v4` and offline Whisper, and Indian-script matching is covered by unit tests; live human microphone recordings across Tamil, Kannada, Hindi, Telugu, and noisy shop environments still need field validation.
- **Offline app-shell reload**: The `77.5 MB` Whisper model is cached in browser Cache API, but there is no Service Worker precaching the Next.js HTML/JS shell if the local/Docker server is stopped.

---

## Project Structure

```text
src/
├── app/
│   ├── api/stt/route.ts   # Server-side Sarvam Saaras v4 REST proxy
│   ├── voice-lab/page.tsx # Dev-only 4-way STT comparison lab
│   └── page.tsx           # Main UdhaarVoice entry page
├── components/            # Modular UI components (VoiceEntryPanel, OfflineModelSetup, etc.)
├── lib/
│   ├── __tests__/         # Vitest unit test suites (8 files, 57 tests)
│   ├── audioConditioning.ts # VAD silence trimming, normalization, clipping detection
│   ├── calculations.ts    # INR formatting, balance math, overpayment & duplicate guards
│   ├── languages.ts       # 5-language configuration and phrase examples
│   ├── parser.ts          # Multilingual transcript parser and candidate matcher
│   ├── sampleData.ts      # Realistic village grocery shop seed data
│   ├── sound.ts           # Web Audio confirmation chimes
│   ├── speech.ts          # MediaRecorder capture & local Whisper WASM inference
│   ├── sttProvider.ts     # Hybrid Sarvam + Whisper fallback router
│   ├── storage.ts         # IndexedDB + localStorage persistence layer
│   ├── transliterate.ts   # Devanagari/Kannada/Tamil/Telugu -> Latin transliterator
│   ├── voiceEval.ts       # 32-name dataset & real-audio evaluation metrics
│   └── wav.ts             # 16kHz mono PCM WAV encoder & validator
└── types/
    └── ledger.ts          # Core TypeScript domain interfaces
```
