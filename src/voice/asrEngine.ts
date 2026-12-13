import { pipeline } from '@huggingface/transformers';
import { isAudioSilent } from '../utils/audio';
import type { TranscriptResult } from './types';

export class AsrEngine {
  private transcriber: any = null;
  private modelId = 'onnx-community/whisper-tiny.en';

  async initialize(modelId?: string): Promise<void> {
    if (modelId) this.modelId = modelId;
    if (!this.transcriber) {
      this.transcriber = await pipeline(
        'automatic-speech-recognition',
        this.modelId,
        { dtype: 'q8' }
      );
    }
  }

  async transcribe(audio: Float32Array, domainPrompt?: string): Promise<TranscriptResult> {
    if (!this.transcriber) {
      await this.initialize();
    }

    if (isAudioSilent(audio)) {
      return { text: '', latencyMs: 0, isSilence: true };
    }

    const start = performance.now();
    const result = await this.transcriber(audio, {
      ...(domainPrompt ? { initial_prompt: domainPrompt } : {}),
    });
    const latencyMs = Math.round(performance.now() - start);

    const text = Array.isArray(result)
      ? result.map((r: any) => r.text).join(' ').trim()
      : (result?.text ?? '').trim();

    return { text, latencyMs, isSilence: false };
  }
}
