import { SpeechAudio } from '../../src/usecases/ports/speech-audio';

/** Seconds of 16-bit PCM at 16 kHz, as SpeechAudio holds it, each sample made by `sample`. */
export function pcm(seconds: number, sample: (index: number) => number): Uint8Array {
  const bytes = Buffer.alloc(Math.round(seconds * SpeechAudio.SAMPLE_RATE_HZ) * 2);
  for (let i = 0; i < bytes.length / 2; i++) bytes.writeInt16LE(sample(i), i * 2);
  return bytes;
}
