import { useEffect, useRef, useState } from 'react';
import { analyzeAudioQuality, decodeAudioTo16kHz, type AudioQualityReport } from './utils/audio';
import { MockSolarAgent } from './voice/mockAgent';
import { normalizeForSpeech, splitIntoSentences } from './voice/normalizer';
import { extractCriticalTokens, formatSolarUnits } from './voice/postProcessor';
import { runVoiceDiagnostics, type SelfTestResult } from './voice/selfTest';
import { BENCHMARK_SCRIPTS, computeWer } from './voice/wer';
import { OfflineVoiceEngine } from './voice/voiceEngine';

type Tab = 'asr' | 'tts' | 'chat' | 'tests';

const DEFAULT_DOMAIN_PROMPT =
  'Solar PV plant, inverter, MPPT, string, kW, kWh, kWp, MWp, VDC, VAC, BESS, SOC, PV-1024, BESS-07, alarm 039.';

const TTS_PRESETS = [
  {
    label: 'Generation Report',
    text: 'Site PV-1024 generated 125.4 kWh yesterday versus 140 kWh expected.',
  },
  {
    label: 'Safety & Alarm 039',
    text: 'Alarm 039 active on inverter 2. **Do not restart** until DC isolation is verified.',
  },
  {
    label: 'BESS Negative Power',
    text: 'BESS-07 SOC is 85%, discharging at -2.5 kW. Visit cost: INR 12,500 at 09:15 AM IST.',
  },
  {
    label: 'Everyday Non-Solar',
    text: 'I bought a piece of string and a new backpack for my weekend trip.',
  },
];

const VOICES = [
  { id: 'af_heart', label: 'Heart (US Female)' },
  { id: 'af_bella', label: 'Bella (US Female)' },
  { id: 'am_adam', label: 'Adam (US Male)' },
  { id: 'bf_emma', label: 'Emma (UK Female)' },
  { id: 'bm_george', label: 'George (UK Male)' },
];

export default function App() {
  const engineRef = useRef(new OfflineVoiceEngine());
  const agentRef = useRef(new MockSolarAgent());
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const meterAnimRef = useRef<number | null>(null);
  const meterCtxRef = useRef<AudioContext | null>(null);
  const ttsCancelRef = useRef(false);

  const [tab, setTab] = useState<Tab>('asr');
  const [testResults, setTestResults] = useState<SelfTestResult[]>([]);
  const [selectedScriptId, setSelectedScriptId] = useState(BENCHMARK_SCRIPTS[0].id);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [status, setStatus] = useState('Idle — click Initialize or run any mode');
  const [coldStartMs, setColdStartMs] = useState<number | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [micLevel, setMicLevel] = useState(0);

  // Domain adaptation controls
  const [useDomainPrompt, setUseDomainPrompt] = useState(true);
  const [useUnitFormatting, setUseUnitFormatting] = useState(true);
  const [domainPrompt, setDomainPrompt] = useState(DEFAULT_DOMAIN_PROMPT);
  const [showGlossary, setShowGlossary] = useState(false);

  // ASR state
  const [rawTranscript, setRawTranscript] = useState('');
  const [editableTranscript, setEditableTranscript] = useState('');
  const [asrLatency, setAsrLatency] = useState<number | null>(null);
  const [audioQuality, setAudioQuality] = useState<AudioQualityReport | null>(null);

  // TTS state
  const [ttsInput, setTtsInput] = useState(TTS_PRESETS[1].text);
  const [normalizedText, setNormalizedText] = useState('');
  const [ttsLatency, setTtsLatency] = useState<number | null>(null);
  const [voiceId, setVoiceId] = useState('af_heart');
  const [speed, setSpeed] = useState(1.0);

  // Chat state
  const [history, setHistory] = useState<
    Array<{ role: 'user' | 'agent'; text: string; time: string }>
  >([]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  async function ensureInit() {
    const start = performance.now();
    setStatus('Loading offline AI models in background worker...');
    await engineRef.current.initialize(undefined, (msg) => setStatus(msg));
    setColdStartMs(Math.round(performance.now() - start));
    setStatus('Ready (100% On-Device)');
  }

  function stopMicMeter() {
    if (meterAnimRef.current) cancelAnimationFrame(meterAnimRef.current);
    meterAnimRef.current = null;
    if (meterCtxRef.current) {
      meterCtxRef.current.close().catch(() => {});
      meterCtxRef.current = null;
    }
    setMicLevel(0);
  }

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => e.data.size > 0 && chunksRef.current.push(e.data);
      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setStatus('Recording microphone...');

      // Live mic level meter
      const ctx = new AudioContext();
      meterCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i++) {
          const v = Math.abs(data[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        setMicLevel(Math.min(100, Math.round(peak * 180)));
        meterAnimRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch (err: any) {
      setStatus(`Mic Error: ${err?.message ?? err}`);
    }
  }

  async function stopRecordingAndTranscribe() {
    const recorder = recorderRef.current;
    if (!recorder) return;

    stopMicMeter();
    await new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
      recorder.stop();
      recorder.stream.getTracks().forEach((t) => t.stop());
    });

    setIsRecording(false);
    const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
    await runAsrOnBlob(blob);
  }

  async function runAsrOnBlob(blob: Blob) {
    try {
      setStatus('Transcribing in background worker...');
      const audio = await decodeAudioTo16kHz(blob);
      const quality = analyzeAudioQuality(audio);
      setAudioQuality(quality);

      const prompt = useDomainPrompt ? domainPrompt : undefined;
      const res = await engineRef.current.transcribe(audio, 16000, prompt, (msg) =>
        setStatus(msg)
      );

      if (res.isSilence) {
        setRawTranscript('[Silence / no speech detected]');
        setEditableTranscript('');
      } else {
        setRawTranscript(res.text);
        const formatted = useUnitFormatting ? formatSolarUnits(res.text) : res.text;
        setEditableTranscript(formatted);
      }
      setAsrLatency(res.latencyMs);
      setStatus('Ready (100% On-Device)');
    } catch (err: any) {
      setStatus(`ASR Error: ${err?.message ?? err}`);
    }
  }

  async function handleSpeak(textToSpeak: string) {
    try {
      ttsCancelRef.current = false;
      engineRef.current.cancel();
      setStatus('Normalizing & streaming speech...');
      const norm = normalizeForSpeech(textToSpeak);
      setNormalizedText(norm);

      const sentences = splitIntoSentences(norm);
      if (sentences.length === 0) return;

      const totalStart = performance.now();
      let nextPromise = engineRef.current.synthesize(
        sentences[0],
        { voice: voiceId, speed },
        (msg) => setStatus(msg)
      );

      for (let i = 0; i < sentences.length; i++) {
        if (ttsCancelRef.current) break;
        const audioRes = await nextPromise;
        if (ttsCancelRef.current) break;

        if (i === 0) {
          setTtsLatency(Math.round(performance.now() - totalStart));
        }

        // Pre-synthesize the next sentence while the current one plays
        if (i + 1 < sentences.length) {
          nextPromise = engineRef.current.synthesize(
            sentences[i + 1],
            { voice: voiceId, speed },
            (msg) => setStatus(msg)
          );
        }

        setStatus(`Speaking (${i + 1}/${sentences.length})...`);
        await new Promise<void>((resolve) => {
          void engineRef.current.playAudio(audioRes.audio, audioRes.sampleRate, resolve);
        });
      }

      setStatus('Ready (100% On-Device)');
    } catch (err: any) {
      setStatus(`TTS Error: ${err?.message ?? err}`);
    }
  }

  function handleStopAudio() {
    ttsCancelRef.current = true;
    engineRef.current.cancel();
    setStatus('Ready (100% On-Device)');
  }

  async function handleSendToAgent() {
    const msg = editableTranscript.trim();
    if (!msg) return;
    const now = new Date().toLocaleTimeString();
    setHistory((h) => [...h, { role: 'user', text: msg, time: now }]);
    const reply = await agentRef.current.sendMessage({ sessionId: 'demo-1', message: msg });
    setHistory((h) => [
      ...h,
      { role: 'agent', text: reply.response, time: new Date().toLocaleTimeString() },
    ]);
    await handleSpeak(reply.response);
  }

  function exportSessionLog() {
    const payload = {
      exportedAt: new Date().toISOString(),
      offlineMode: !isOnline,
      coldStartMs,
      lastAsrLatencyMs: asrLatency,
      lastTtsLatencyMs: ttsLatency,
      domainPromptUsed: useDomainPrompt ? domainPrompt : null,
      history,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `solyield-field-log-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const criticalTokens = extractCriticalTokens(editableTranscript);

  return (
    <div className="app-shell">
      <div className="header">
        <div>
          <h1 className="title">SolYield Offline Voice Interface</h1>
          <p className="subtitle">On-device Whisper ASR + Technical Normalizer + Kokoro TTS</p>
        </div>
        <span className={`badge ${isOnline ? 'online' : 'offline'}`}>
          {isOnline ? 'Browser Online (Local Inference)' : 'Offline Mode Active (0 Network)'}
        </span>
      </div>

      <div className="telemetry-bar">
        <div className="metric-card">
          <div className="metric-label">Engine Status</div>
          <div className="metric-value" style={{ fontSize: '0.88rem' }}>{status}</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Cold Start</div>
          <div className="metric-value">{coldStartMs !== null ? `${coldStartMs} ms` : '—'}</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Last ASR Latency</div>
          <div className="metric-value">{asrLatency !== null ? `${asrLatency} ms` : '—'}</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Last TTS Latency</div>
          <div className="metric-value">{ttsLatency !== null ? `${ttsLatency} ms` : '—'}</div>
        </div>
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="row">
            <button className="primary" onClick={ensureInit}>
              Initialize Models
            </button>
            <button onClick={() => setShowGlossary((s) => !s)}>
              {showGlossary ? 'Hide Domain Glossary' : 'Edit Domain Glossary'}
            </button>
          </div>
          <div className="row">
            <label className="row" style={{ fontSize: '0.88rem' }}>
              <input
                type="checkbox"
                checked={useDomainPrompt}
                onChange={(e) => setUseDomainPrompt(e.target.checked)}
              />
              Solar Domain Prompt
            </label>
            <label className="row" style={{ fontSize: '0.88rem' }}>
              <input
                type="checkbox"
                checked={useUnitFormatting}
                onChange={(e) => setUseUnitFormatting(e.target.checked)}
              />
              Conservative Unit Format
            </label>
          </div>
        </div>

        {showGlossary && (
          <div style={{ marginTop: '0.85rem' }}>
            <label style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
              Editable Solar Context / Biasing Terms (uncheck above for Baseline):
            </label>
            <input
              type="text"
              value={domainPrompt}
              onChange={(e) => setDomainPrompt(e.target.value)}
              style={{ marginTop: '0.35rem' }}
            />
          </div>
        )}
      </div>

      <div className="tabs">
        <button className={tab === 'asr' ? 'tab-active' : ''} onClick={() => setTab('asr')}>
          1. ASR Playground
        </button>
        <button className={tab === 'tts' ? 'tab-active' : ''} onClick={() => setTab('tts')}>
          2. TTS Playground
        </button>
        <button className={tab === 'chat' ? 'tab-active' : ''} onClick={() => setTab('chat')}>
          3. Push-to-Talk
        </button>
        <button className={tab === 'tests' ? 'tab-active' : ''} onClick={() => setTab('tests')}>
          4. Diagnostics & Tests
        </button>
      </div>

      {tab === 'asr' && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>ASR Playground (Speech → Text)</h2>
          <div className="row">
            {!isRecording ? (
              <button className="primary" onClick={startRecording}>
                Record Mic
              </button>
            ) : (
              <button className="danger" onClick={stopRecordingAndTranscribe}>
                Stop & Transcribe
              </button>
            )}
            <input
              type="file"
              accept="audio/*"
              onChange={(e) => e.target.files?.[0] && runAsrOnBlob(e.target.files[0])}
            />
            {audioQuality && (
              <span className={`badge ${audioQuality.isSilent || audioQuality.isClipped ? 'warn' : 'offline'}`}>
                Mic Health: {audioQuality.label}
              </span>
            )}
          </div>

          <div className="meter-track">
            <div className="meter-fill" style={{ width: `${micLevel}%` }} />
          </div>

          <p style={{ fontSize: '0.9rem' }}>
            <strong>Automatic Transcript (Raw):</strong> {rawTranscript || '—'}
          </p>

          <label style={{ fontSize: '0.82rem', color: 'var(--muted)' }}>
            Editable Transcript (confirm before sending):
          </label>
          <textarea
            rows={3}
            value={editableTranscript}
            onChange={(e) => setEditableTranscript(e.target.value)}
            placeholder="Transcribed speech appears here..."
            style={{ marginTop: '0.35rem' }}
          />

          {criticalTokens.length > 0 && (
            <div style={{ marginTop: '0.75rem' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                Safety & Numeric Verification:
              </span>
              <div className="pill-list">
                {criticalTokens.map((tok, i) => (
                  <span key={i} className={`token-pill ${tok.kind}`}>
                    {tok.kind.toUpperCase()}: {tok.value}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'tts' && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>TTS Playground (Text → Speech)</h2>

          <div className="pill-list" style={{ marginBottom: '0.75rem' }}>
            {TTS_PRESETS.map((p) => (
              <button key={p.label} onClick={() => setTtsInput(p.text)}>
                {p.label}
              </button>
            ))}
          </div>

          <textarea
            rows={3}
            value={ttsInput}
            onChange={(e) => setTtsInput(e.target.value)}
          />

          <div className="row" style={{ marginTop: '0.75rem' }}>
            <div style={{ minWidth: 180 }}>
              <select value={voiceId} onChange={(e) => setVoiceId(e.target.value)}>
                {VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            <label className="row" style={{ fontSize: '0.85rem' }}>
              Speed ({speed.toFixed(2)}×)
              <input
                type="range"
                min="0.75"
                max="1.25"
                step="0.05"
                value={speed}
                onChange={(e) => setSpeed(parseFloat(e.target.value))}
              />
            </label>
            <button className="primary" onClick={() => handleSpeak(ttsInput)}>
              Normalize & Speak
            </button>
            <button className="danger" onClick={handleStopAudio}>
              Stop Audio
            </button>
          </div>

          <p style={{ marginTop: '0.9rem', fontSize: '0.9rem' }}>
            <strong>Normalized Spoken Text:</strong> {normalizedText || '—'}
          </p>
        </div>
      )}

      {tab === 'chat' && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Push-to-Talk Field Conversation</h2>
          <div className="row">
            {!isRecording ? (
              <button className="primary" onClick={startRecording}>
                Push to Talk
              </button>
            ) : (
              <button className="danger" onClick={stopRecordingAndTranscribe}>
                Stop Recording
              </button>
            )}
            <button
              className="primary"
              onClick={handleSendToAgent}
              disabled={!editableTranscript.trim()}
            >
              Confirm & Send to Agent
            </button>
            <button className="danger" onClick={handleStopAudio}>
              Stop Audio
            </button>
            <button onClick={exportSessionLog} disabled={history.length === 0}>
              Export Field Log (.json)
            </button>
          </div>

          <div className="meter-track">
            <div className="meter-fill" style={{ width: `${micLevel}%` }} />
          </div>

          <textarea
            rows={2}
            value={editableTranscript}
            onChange={(e) => setEditableTranscript(e.target.value)}
            placeholder="Your transcribed speech appears here (verify & edit before sending)..."
          />

          {criticalTokens.length > 0 && (
            <div style={{ marginTop: '0.75rem' }}>
              <div className="pill-list">
                {criticalTokens.map((tok, i) => (
                  <span key={i} className={`token-pill ${tok.kind}`}>
                    {tok.kind.toUpperCase()}: {tok.value}
                  </span>
                ))}
              </div>
              <div
                style={{
                  marginTop: '0.6rem',
                  padding: '0.6rem 0.8rem',
                  borderRadius: 8,
                  background: '#0b1120',
                  border: '1px solid var(--card-border)',
                  fontSize: '0.82rem',
                }}
              >
                <strong>Structured Field Ticket Preview:</strong>{' '}
                {criticalTokens.map((t) => `${t.kind}=${t.value}`).join(' | ')}
              </div>
            </div>
          )}

          <div className="chat-box">
            {history.map((item, idx) => (
              <div key={idx} className={`chat-msg ${item.role}`}>
                <strong>{item.role === 'user' ? 'Technician' : 'Solar Agent'}</strong>{' '}
                <span style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>({item.time})</span>
                <div>{item.text}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'tests' && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Built-in Normalization & Live WER Benchmark</h2>
          <p style={{ fontSize: '0.9rem', color: 'var(--muted)' }}>
            1) Run unit tests on normalization & safety rules. 2) Score your latest ASR transcript
            against a reference script using Word Error Rate (WER).
          </p>

          <div
            style={{
              padding: '0.85rem',
              borderRadius: 8,
              background: '#0b1120',
              border: '1px solid var(--card-border)',
              marginBottom: '1rem',
            }}
          >
            <strong style={{ fontSize: '0.92rem' }}>Live ASR WER Scorer (Post-Inference Only)</strong>
            <div style={{ marginTop: '0.5rem' }}>
              <select
                value={selectedScriptId}
                onChange={(e) => setSelectedScriptId(e.target.value)}
              >
                {BENCHMARK_SCRIPTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            {(() => {
              const script =
                BENCHMARK_SCRIPTS.find((s) => s.id === selectedScriptId) ??
                BENCHMARK_SCRIPTS[0];
              const wer = editableTranscript.trim()
                ? computeWer(script.reference, editableTranscript)
                : null;
              return (
                <div style={{ marginTop: '0.6rem', fontSize: '0.85rem' }}>
                  <div>
                    <strong>Reference:</strong> {script.reference}
                  </div>
                  <div style={{ marginTop: 4 }}>
                    <strong>Your Latest Transcript:</strong> {editableTranscript || '— (record in ASR tab first)'}
                  </div>
                  {wer && (
                    <div style={{ marginTop: 6 }}>
                      <span className={`badge ${wer.werPercent <= 15 ? 'offline' : 'online'}`}>
                        WER: {wer.werPercent}% ({wer.edits} edits / {wer.refWords} words)
                      </span>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          <button
            className="primary"
            onClick={() => setTestResults(runVoiceDiagnostics())}
          >
            Run All Normalization Self-Tests
          </button>

          {testResults.length > 0 && (
            <div style={{ marginTop: '1rem' }}>
              <p>
                <strong>
                  Passed: {testResults.filter((r) => r.passed).length} / {testResults.length}
                </strong>
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {testResults.map((r, i) => (
                  <div
                    key={i}
                    style={{
                      padding: '0.6rem 0.8rem',
                      borderRadius: 8,
                      border: '1px solid var(--card-border)',
                      background: '#0b1120',
                    }}
                  >
                    <span className={`badge ${r.passed ? 'offline' : 'warn'}`} style={{ marginRight: 8 }}>
                      {r.passed ? 'PASS' : 'FAIL'}
                    </span>
                    <strong>{r.name}</strong>
                    <div style={{ fontSize: '0.82rem', color: 'var(--muted)', marginTop: 4 }}>
                      Output: <code>{r.actual}</code>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
