import { AsrEngine } from './asrEngine';
import { TtsEngine } from './ttsEngine';

const asr = new AsrEngine();
const tts = new TtsEngine();

type WorkerRequest =
  | { id: number; type: 'init'; asrModel?: string; ttsModel?: string }
  | { id: number; type: 'transcribe'; audio: Float32Array; domainPrompt?: string }
  | { id: number; type: 'synthesize'; text: string; voice?: string; speed?: number };

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  const sendProgress = (message: string) => {
    self.postMessage({ id: req.id, type: 'progress', message });
  };

  try {
    if (req.type === 'init') {
      await asr.initialize(req.asrModel, sendProgress);
      await tts.initialize(req.ttsModel, sendProgress);
      self.postMessage({ id: req.id, ok: true, result: null });
    } else if (req.type === 'transcribe') {
      const result = await asr.transcribe(req.audio, req.domainPrompt, sendProgress);
      self.postMessage({ id: req.id, ok: true, result });
    } else if (req.type === 'synthesize') {
      const result = await tts.synthesize(
        req.text,
        { voice: req.voice, speed: req.speed },
        sendProgress
      );
      self.postMessage({ id: req.id, ok: true, result });
    }
  } catch (err: any) {
    self.postMessage({
      id: req.id,
      ok: false,
      error: err?.message ?? String(err),
    });
  }
};
