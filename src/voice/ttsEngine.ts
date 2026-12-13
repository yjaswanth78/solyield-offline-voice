import { KokoroTTS } from 'kokoro-js';
import type { AudioResult, VoiceOptions } from './types';

export class TtsEngine {
  private tts: any = null;
  private modelId = 'onnx-community/Kokoro-82M-v1.0-ONNX';

  async initialize(
    modelId?: string,
    onProgress?: (msg: string) => void
  ): Promise<void> {
    if (modelId) this.modelId = modelId;
    if (this.tts) return;

    const progress_callback = (info: any) => {
      if (info?.status === 'progress' && typeof info.progress === 'number') {
        onProgress?.(`Loading Kokoro TTS: ${Math.round(info.progress)}%`);
      }
    };

    try {
      const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
      this.tts = await KokoroTTS.from_pretrained(this.modelId, {
        dtype: 'q8',
        device: hasWebGpu ? 'webgpu' : 'wasm',
        progress_callback,
      });
    } catch {
      this.tts = await KokoroTTS.from_pretrained(this.modelId, {
        dtype: 'q8',
        device: 'wasm',
        progress_callback,
      });
    }
  }

  async synthesize(
    text: string,
    options?: VoiceOptions,
    onProgress?: (msg: string) => void
  ): Promise<AudioResult> {
    if (!this.tts) {
      await this.initialize(undefined, onProgress);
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
