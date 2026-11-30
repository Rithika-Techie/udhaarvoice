# UdhaarVoice — Voice-First Digital Credit Notebook

A multilingual, voice-first digital credit (*udhaar*) notebook built for small Indian shopkeepers (kirana stores, tea stalls, vegetable vendors, and local provision shops).

Speak once to record a customer's credit or payment and immediately move on to the next customer — no chatbots, no multi-step confirmations, and no secret API keys required.

---

## Key Features

- **Tap-to-Record Voice Entry**: Tap the microphone, speak one short phrase (e.g. *"Ramesh 500 rupees"* or *"Ramesh paid 200"*), and the transaction is parsed and saved automatically when clear.
- **5 Indian Languages**:
  - English (`en-IN`)
  - Hindi (`hi-IN`)
  - Kannada (`kn-IN`)
  - Tamil (`ta-IN`)
  - Telugu (`te-IN`)
- **Manual Entry Fallback**: Fast 2-field manual entry modal for browsers without Web Speech API support, noisy environments, or offline speech fallback.
- **Accurate Ledger Calculations**:
  - `Outstanding Balance = Total Credit - Total Payments`
  - Every transaction is stored individually with timestamps and source (`voice` / `manual`).
  - Prevents accidental negative balances on payment unless explicitly confirmed as an advance adjustment.
  - Prevents accidental duplicate voice recordings within a 15-second window.
- **Local-First Storage (IndexedDB)**:
  - Stores customers, transactions, and language preference locally in browser IndexedDB (with `localStorage` fallback).
  - Works offline for manual entries and viewing balances; clearly marks records as saved on device.
- **Customer Management**:
  - Auto-creates new customers when spoken clearly.
  - Searchable customer directory, full transaction history, inline edit, and confirmed delete.
- **Realistic Demo Data**:
  - Pre-seeded with 5 village grocery shop customers (`Ramesh`, `Lakshmi`, `Suresh`, `Kumar`, `Meena`) and one-click **Reset Demo**.

---

## Tech Stack

- **Framework**: Next.js (App Router), React, TypeScript
- **Styling**: Tailwind CSS
- **Speech Recognition**: Browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`)
- **Audio Feedback**: Web Audio API (`AudioContext`)
- **Persistence**: IndexedDB (local-first) with `localStorage` fallback
- **Testing**: Vitest
- **Containerization**: Docker & Docker Compose

---

## Quick Start with Docker (Recommended)

No `.env` file or API keys are required.

```bash
docker compose up --build
```

Then open [http://localhost:3000](http://localhost:3000) in Google Chrome or Microsoft Edge (for Web Speech API support).

---

## Local Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Run Tests & Lint

```bash
npm test
npm run lint
npm run build
```

---

## Supported Voice Phrases

| Language | Credit Example | Payment Example |
| :--- | :--- | :--- |
| **English (`en-IN`)** | `"Ramesh 500 rupees"` / `"Add 300 to Lakshmi"` | `"Ramesh paid 200"` / `"Lakshmi gave 500"` |
| **Hindi (`hi-IN`)** | `"रमेश 500 रुपये"` | `"रमेश ने 200 दिए"` |
| **Kannada (`kn-IN`)** | `"ರಮೇಶ್ 500 ರೂಪಾಯಿ"` | `"ರಮೇಶ್ 200 ಕೊಟ್ಟರು"` |
| **Tamil (`ta-IN`)** | `"ரமேஷ் 500 ரூபாய்"` | `"ரமேஷ் 200 கொடுத்தார்"` |
| **Telugu (`te-IN`)** | `"రమేష్ 500 రూపాయలు"` | `"రమేష్ 200 ఇచ్చారు"` |

> **Browser Note**: Web Speech API works best in Chrome and Edge over `localhost` or `https`. In unsupported browsers (such as Firefox) or when microphone access is denied, UdhaarVoice displays a clear message and provides one-tap **Manual Entry**.

---

## Project Structure

```text
src/
├── app/                   # Next.js App Router layout, styles, and entry page
├── components/            # Modular UI components (VoiceEntryPanel, DashboardStatsCards, etc.)
├── lib/
│   ├── __tests__/         # Vitest unit tests for parser, calculations, and speech error mapping
│   ├── calculations.ts    # INR formatting, balance formulas, overpayment & duplicate guards
│   ├── languages.ts       # 5-language configuration and phrase examples
│   ├── parser.ts          # Multilingual transcript parser and fuzzy customer matcher
│   ├── sampleData.ts      # Realistic village grocery shop seed data
│   ├── sound.ts           # Web Audio confirmation chimes
│   ├── speech.ts          # Web Speech API single-utterance wrapper
│   └── storage.ts         # IndexedDB + localStorage persistence layer
└── types/
    └── ledger.ts          # Core TypeScript domain interfaces
```
