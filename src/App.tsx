import { useRef, useState } from 'react';
import { decodeAudioTo16kHz } from './utils/audio';
import { MockSolarAgent } from './voice/mockAgent';
import { normalizeForSpeech } from './voice/normalizer';
import { OfflineVoiceEngine } from './voice/voiceEngine';

type Tab = 'asr' | 'tts' | 'chat';

const DOMAIN_PROMPT =
  'Solar PV plant, inverter, MPPT, string, kW, kWh, kWp, MWp, VDC, VAC, BESS, SOC, PV-1024, BESS-07, alarm 039.';

export default function App() {
  const engineRef = useRef(new OfflineVoiceEngine());
  const agentRef = useRef(new MockSolarAgent());
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const [tab, setTab] = useState<Tab>('asr');
  const [status, setStatus] = useState('Not initialized (click Initialize or run any mode)');
  const [useDomainPrompt, setUseDomainPrompt] = useState(true);
  const [isRecording, setIsRecording] = useState(false);

  // ASR state
  const [rawTranscript, setRawTranscript] = useState('');
  const [editableTranscript, setEditableTranscript] = useState('');
  const [asrLatency, setAsrLatency] = useState<number | null>(null);

  // TTS state
  const [ttsInput, setTtsInput] = useState(
    'Site PV-1024 generated 125.4 kWh yesterday. Alarm 039: **Do not restart**.'
  );
  const [normalizedText, setNormalizedText] = useState('');
  const [ttsLatency, setTtsLatency] = useState<number | null>(null);

  // Chat state
  const [history, setHistory] = useState<Array<{ role: 'user' | 'agent'; text: string }>>([]);

  async function ensureInit() {
    setStatus('Loading offline AI models (first time downloads to browser cache)...');
    await new Promise((r) => setTimeout(r, 30));
    await engineRef.current.initialize();
    setStatus('Ready (100% Offline in Browser)');
  }

  async function startRecording() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream);
    chunksRef.current = [];
    recorder.ondataavailable = (e) => e.data.size > 0 && chunksRef.current.push(e.data);
    recorderRef.current = recorder;
    recorder.start();
    setIsRecording(true);
    setStatus('Recording...');
  }

  async function stopRecordingAndTranscribe() {
    const recorder = recorderRef.current;
    if (!recorder) return;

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
      setStatus('Transcribing locally...');
      const audio = await decodeAudioTo16kHz(blob);
      const prompt = useDomainPrompt ? DOMAIN_PROMPT : undefined;
      const res = await engineRef.current.transcribe(audio, 16000, prompt);

      if (res.isSilence) {
        setRawTranscript('[Silence / no speech detected]');
        setEditableTranscript('');
      } else {
        setRawTranscript(res.text);
        setEditableTranscript(res.text);
      }
      setAsrLatency(res.latencyMs);
      setStatus('Ready (100% Offline in Browser)');
    } catch (err: any) {
      setStatus(`ASR Error: ${err?.message ?? err}`);
    }
  }

  async function handleSpeak(textToSpeak: string) {
    try {
      setStatus('Normalizing & synthesizing speech locally...');
      const norm = normalizeForSpeech(textToSpeak);
      setNormalizedText(norm);
      const res = await engineRef.current.synthesize(norm);
      setTtsLatency(res.latencyMs);
      setStatus('Playing audio...');
      engineRef.current.playAudio(res.audio, res.sampleRate, () =>
        setStatus('Ready (100% Offline in Browser)')
      );
    } catch (err: any) {
      setStatus(`TTS Error: ${err?.message ?? err}`);
    }
  }

  async function handleSendToAgent() {
    const msg = editableTranscript.trim();
    if (!msg) return;
    setHistory((h) => [...h, { role: 'user', text: msg }]);
    const reply = await agentRef.current.sendMessage({ sessionId: 'demo-1', message: msg });
    setHistory((h) => [...h, { role: 'agent', text: reply.response }]);
    await handleSpeak(reply.response);
  }

  return (
    <div style={{ maxWidth: 800, margin: '2rem auto', fontFamily: 'sans-serif', padding: '0 1rem' }}>
      <h1>SolYield Offline AI Voice Interface</h1>
      <p>
        <strong>Status:</strong> {status}
      </p>

      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <button onClick={ensureInit}>Initialize Models</button>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input
            type="checkbox"
            checked={useDomainPrompt}
            onChange={(e) => setUseDomainPrompt(e.target.checked)}
          />
          Use Solar Domain Prompt (uncheck for Baseline)
        </label>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
        <button onClick={() => setTab('asr')}>1. ASR Playground</button>
        <button onClick={() => setTab('tts')}>2. TTS Playground</button>
        <button onClick={() => setTab('chat')}>3. Push-to-Talk</button>
      </div>

      {tab === 'asr' && (
        <div>
          <h2>ASR Playground (Speech → Text)</h2>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            {!isRecording ? (
              <button onClick={startRecording}>Record Mic</button>
            ) : (
              <button onClick={stopRecordingAndTranscribe}>Stop & Transcribe</button>
            )}
            <input
              type="file"
              accept="audio/*"
              onChange={(e) => e.target.files?.[0] && runAsrOnBlob(e.target.files[0])}
            />
          </div>
          <p>
            <strong>Automatic Transcript:</strong> {rawTranscript}
          </p>
          <p>
            <strong>Latency:</strong> {asrLatency !== null ? `${asrLatency} ms` : '—'}
          </p>
          <textarea
            rows={3}
            style={{ width: '100%' }}
            value={editableTranscript}
            onChange={(e) => setEditableTranscript(e.target.value)}
            placeholder="Editable transcript..."
          />
        </div>
      )}

      {tab === 'tts' && (
        <div>
          <h2>TTS Playground (Text → Speech)</h2>
          <textarea
            rows={3}
            style={{ width: '100%', marginBottom: 8 }}
            value={ttsInput}
            onChange={(e) => setTtsInput(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <button onClick={() => handleSpeak(ttsInput)}>Normalize & Speak</button>
            <button onClick={() => engineRef.current.cancel()}>Stop Audio</button>
          </div>
          <p>
            <strong>Normalized Spoken Text:</strong> {normalizedText || '—'}
          </p>
          <p>
            <strong>TTS Latency:</strong> {ttsLatency !== null ? `${ttsLatency} ms` : '—'}
          </p>
        </div>
      )}

      {tab === 'chat' && (
        <div>
          <h2>Push-to-Talk Conversation</h2>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            {!isRecording ? (
              <button onClick={startRecording}>Push to Talk</button>
            ) : (
              <button onClick={stopRecordingAndTranscribe}>Stop Recording</button>
            )}
            <button onClick={handleSendToAgent} disabled={!editableTranscript.trim()}>
              Confirm & Send to Agent
            </button>
            <button onClick={() => engineRef.current.cancel()}>Stop Audio</button>
          </div>
          <textarea
            rows={2}
            style={{ width: '100%', marginBottom: 12 }}
            value={editableTranscript}
            onChange={(e) => setEditableTranscript(e.target.value)}
            placeholder="Your transcribed speech appears here (edit if needed)..."
          />
          <div>
            {history.map((item, idx) => (
              <p key={idx}>
                <strong>{item.role === 'user' ? 'Technician' : 'Agent'}:</strong> {item.text}
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}