export async function decodeAudioTo16kHz(blobOrFile: Blob): Promise<Float32Array> {
  const arrayBuffer = await blobOrFile.arrayBuffer();
  const audioCtx = new AudioContext({ sampleRate: 16000 });
  const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

  const channelData = audioBuffer.getChannelData(0);
  await audioCtx.close();
  return channelData;
}

export function isAudioSilent(audio: Float32Array, threshold = 0.005): boolean {
  let sumSquares = 0;
  for (let i = 0; i < audio.length; i++) {
    sumSquares += audio[i] * audio[i];
  }
  const rms = Math.sqrt(sumSquares / Math.max(1, audio.length));
  return rms < threshold;
}

export interface AudioQualityReport {
  rms: number;
  peak: number;
  isSilent: boolean;
  isClipped: boolean;
  label: 'Good Signal' | 'Too Quiet (Silence)' | 'Clipped (Too Loud)';
}

export function analyzeAudioQuality(audio: Float32Array): AudioQualityReport {
  let sumSquares = 0;
  let peak = 0;
  for (let i = 0; i < audio.length; i++) {
    const abs = Math.abs(audio[i]);
    if (abs > peak) peak = abs;
    sumSquares += audio[i] * audio[i];
  }
  const rms = Math.sqrt(sumSquares / Math.max(1, audio.length));
  const isSilent = rms < 0.005;
  const isClipped = peak >= 0.98;

  let label: AudioQualityReport['label'] = 'Good Signal';
  if (isSilent) label = 'Too Quiet (Silence)';
  else if (isClipped) label = 'Clipped (Too Loud)';

  return { rms, peak, isSilent, isClipped, label };
}
