# SolYield Offline AI Voice Interface (Challenge 2)

An **on-device, privacy-preserving voice interface** built for solar field technicians operating in low-connectivity or zero-internet environments. All speech recognition (ASR), technical text normalization, and text-to-speech (TTS) run **100% locally in the browser** via a background Web Worker — with zero cloud APIs, zero Web Speech API, and zero outbound telemetry.

---

## Features

1. **ASR Playground (Speech → Text)**
   - Supports live microphone recording (with real-time audio level meter and RMS/clipping **Mic Health** check) and audio file upload (`.wav` / `.webm`).
   - Automatic silence detection (`isAudioSilent`) prevents Whisper from hallucinating words on silent audio.
   - Displays **Automatic Transcript (Raw)** separately from **Editable Transcript** so technicians can verify before sending.
   - Toggleable **Solar Domain Prompt** (`initial_prompt` biasing) and **Conservative Unit Formatting** (`kilowatt hours` → `kWh`, `volts dc` → `VDC`) for clean Baseline vs. Customized comparison.
   - **Safety & Numeric Verification Pills** highlight IDs (`PV-1024`), leading-zero alarm codes (`039`), signed measurements (`-2.5 kW`), and safety negations (`Do not`).

2. **TTS Playground (Text → Speech)**
   - **Technical Normalizer** (`src/voice/normalizer.ts`):
     - Matches longest unit tokens first (`kWh` before `kW`, `MWp` before `MW`).
     - Preserves leading zeros (`alarm 039` → `alarm zero 3 9`) and hyphenated IDs (`PV-1024`, `BESS-07`).
     - Speaks negative signs clearly (`-2.5 kW` → `minus 2.5 kilowatts`), expands currency (`INR`, `USD`), and strips Markdown (`**Do not restart**` → `Do not restart`) without altering meaning.
     - Avoids overcorrection on everyday non-solar text (e.g., `"string"`).
   - **Sentence-by-Sentence Streaming Playback**: Plays the first sentence immediately while pre-synthesizing subsequent sentences in the Web Worker.
   - Voice selector (`af_heart`, `af_bella`, `am_adam`, `bf_emma`, `bm_george`), speed slider (`0.75×`–`1.25×`), and instant **Stop Audio** cancellation.

3. **Push-to-Talk Field Conversation**
   - Connects offline ASR → editable transcript confirmation → local `MockSolarAgent` (`AgentAdapter`) → technical normalizer → streaming TTS.
   - Supports multi-turn solar diagnostics (`PV-1024` generation, `alarm 039` safety steps, `MPPT` voltage, `BESS-07` SOC, `INR`/`USD` service cost) and Solar Glossary Q&A.
   - Includes a **Structured Field Ticket Preview** and local **Export Field Log (`.json`)**.

4. **Diagnostics & Live WER Benchmark Tab**
   - Runs 10 automated unit tests (`src/voice/selfTest.ts`) on normalization, unit precedence, safety token extraction, and sentence splitting.
   - Includes a post-inference **Word Error Rate (WER)** scorer (`src/voice/wer.ts`) to compare Baseline vs. Customized transcripts against reference scripts.

---

## Quick Start

### Prerequisites
- Node.js 20+ and npm

### Install & Run
```powershell
npm install
npm run dev
```
Open `http://localhost:5173/`, click **Initialize Models** (the first run downloads the quantized ONNX models into your browser cache; subsequent runs work 100% offline).

### Production Build Check
```powershell
npm run build
```

---

## Architecture & Module Separation

The UI (`src/App.tsx`) is decoupled from the voice engine (`src/voice/`):

```text
src/
├── utils/
│   └── audio.ts            # 16 kHz mono decoding, RMS silence & clipping checks
├── voice/
│   ├── types.ts            # Portable VoiceEngine & AgentAdapter TypeScript interfaces
│   ├── asrEngine.ts        # Whisper base.en (q8 ONNX) wrapper + silence guard
│   ├── ttsEngine.ts        # Kokoro-82M (q8 ONNX) wrapper
│   ├── normalizer.ts       # Technical speech normalizer & sentence splitter
│   ├── postProcessor.ts    # Conservative unit formatter & critical token extractor
│   ├── mockAgent.ts        # Deterministic multi-turn local AgentAdapter
│   ├── voice.worker.ts     # Background Web Worker (keeps UI thread responsive)
│   ├── voiceEngine.ts      # Unified VoiceEngine + AudioContext playback/cancel
│   ├── selfTest.ts         # Built-in normalization & safety diagnostic tests
│   └── wer.ts              # Post-inference Levenshtein WER scorer
└── App.tsx                 # 4-tab Solar Field Dashboard UI
```

---

## React Native / Expo / Hermes Integration Path

- **Portable Business Logic**: `types.ts`, `normalizer.ts`, `postProcessor.ts`, `mockAgent.ts`, and `wer.ts` use pure TypeScript with zero browser DOM dependencies and run directly under **Hermes**.
- **Native Runtime Swap**: In an **Expo Development Build (Prebuild)**, `OfflineVoiceEngine` swaps the browser Web Worker + ONNX/WASM backend for native JSI/TurboModule bindings:
  - **ASR**: `whisper.rn` (`whisper.cpp` GGML/GGUF) or `onnxruntime-react-native`
  - **TTS**: `sherpa-onnx` or `onnxruntime-react-native` with Kokoro ONNX
  - **Audio I/O**: `react-native-audio-api` / `expo-av` recording 16 kHz mono PCM
- **Separate Model Asset Packs**: Models are excluded from the base app bundle and downloaded on-demand into `FileSystem.documentDirectory` with versioned manifests (`evaluation/model_manifest.json`), supporting updates and removal without app-store rebuilds.

---

## Models & Commercial Licensing

| Role | Model | Format / Quantization | License | Runtime |
| :--- | :--- | :--- | :--- | :--- |
| ASR | `onnx-community/whisper-base.en` | ONNX (`q8`) | MIT | `@huggingface/transformers` (Apache-2.0) |
| TTS | `onnx-community/Kokoro-82M-v1.0-ONNX` | ONNX (`q8`) | Apache-2.0 | `kokoro-js` (Apache-2.0) |

All models, voices, and runtime dependencies permit commercial use and closed-source mobile redistribution.

---

## Known Limitations & Disclosures

- **Cold Start**: First-time browser initialization downloads ONNX weights to cache and compiles the WASM runtime (~15–30s).
- **Desktop vs. Mobile**: Browser WASM timings on a Windows PC are not a direct measurement of mobile ARM/NPU latency.
- **Evaluation Files**: See `evaluation/model_manifest.json` and `evaluation/benchmark_report.json` (unmeasured hardware/WER fields are left `null` rather than estimated).
- **AI Assistance Disclosure**: Built by the participant using AI coding assistance (GitHub Copilot / Antigravity) for scaffolding, debugging, and documentation, with all code reviewed, tested, and verified locally.
