import { KokoroTTS } from 'kokoro-js';
import type { AudioResult, VoiceOptions } from './types';

export class TtsEngine {
  private tts: any = null;
  private modelId = 'onnx-community/Kokoro-82M-v1.0-ONNX';

  async initialize(modelId?: string): Promise<void> {
    if (modelId) this.modelId = modelId;
    if (!this.tts) {
      this.tts = await KokoroTTS.from_pretrained(this.modelId, {
        dtype: 'q8',
      });
    }
  }

  async synthesize(text: string, options?: VoiceOptions): Promise<AudioResult> {
    if (!this.tts) {
      await this.initialize();
    }

    const start = performance.now();
    const result = await this.tts.generate(text, {
      voice: options?.voice ?? 'af_heart',
      speed: options?.speed ?? 1.0,
    });
    const latencyMs = Math.round(performance.now() - start);

    return {
      audio: result.audio,
      sampleRate: result.sampling_rate ?? 24000,
      latencyMs,
    };
  }
}