import { describe, it, expect } from '@jest/globals';
import { DISCORD_SAMPLE_RATE_HZ, toSpeechAudio } from '../../../../src/infrastructure/discord/speech-conversion';
import { SpeechAudio } from '../../../../src/usecases/ports/speech-audio';

/** 48 kHz stereo PCM from [left, right] frames. */
function stereo(frames: ReadonlyArray<readonly [number, number]>): Buffer {
  const pcm = Buffer.alloc(frames.length * 4);
  frames.forEach(([left, right], i) => {
    pcm.writeInt16LE(left, i * 4);
    pcm.writeInt16LE(right, i * 4 + 2);
  });
  return pcm;
}

const AMPLITUDE = 10_000;

/**
 * 48 kHz stereo PCM of a sine at `hz` lasting `seconds`, in the left channel;
 * in the right one too unless `right` is "opposite", the same upside down.
 */
function tone(hz: number, { seconds = 1, right = 'same' }: { seconds?: number; right?: 'same' | 'opposite' } = {}): Buffer {
  return stereo(
    Array.from({ length: DISCORD_SAMPLE_RATE_HZ * seconds }, (_, i) => {
      const left = Math.round(AMPLITUDE * Math.sin((2 * Math.PI * hz * i) / DISCORD_SAMPLE_RATE_HZ));
      return [left, right === 'same' ? left : -left] as const;
    })
  );
}

function samples(pcm: Uint8Array): number[] {
  const buffer = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  return Array.from({ length: buffer.length / 2 }, (_, i) => buffer.readInt16LE(i * 2));
}

/**
 * How loud the speech is, against the tone that went in: the root mean square
 * of its samples, leaving out the first and the last 10 ms, where the filter
 * starts and stops, over that of a sine of AMPLITUDE.
 */
function loudnessOf(speech: SpeechAudio): number {
  const edge = SpeechAudio.SAMPLE_RATE_HZ / 100;
  const middle = samples(speech.pcm).slice(edge, -edge);
  const rms = Math.sqrt(middle.reduce((sum, sample) => sum + sample * sample, 0) / middle.length);
  return rms / (AMPLITUDE / Math.SQRT2);
}

describe('toSpeechAudio', () => {
  it('turns 48 kHz audio into speech at 16 kHz lasting as long', () => {
    const speech = toSpeechAudio(tone(1_000, { seconds: 0.5 }));

    expect(speech.durationMs).toBe(500);
  });

  it.each([300, 1_000, 4_000, 6_000])('keeps the sound at %i Hz, in the speech, as loud as it was', (hz) => {
    const loudness = loudnessOf(toSpeechAudio(tone(hz)));

    expect(loudness).toBeGreaterThan(0.98);
    expect(loudness).toBeLessThan(1.02);
  });

  it.each([10_000, 12_000, 20_000, 23_000])(
    'filters out the sound at %i Hz, which 16 kHz cannot carry, rather than fold it into the speech',
    (hz) => {
      expect(loudnessOf(toSpeechAudio(tone(hz)))).toBeLessThan(0.01);
    }
  );

  it('mixes the two channels down to their average', () => {
    const speech = toSpeechAudio(tone(1_000, { right: 'opposite' }));

    expect(samples(speech.pcm).every((sample) => sample === 0)).toBe(true);
  });

  it('cuts a sample the filter rings past the 16-bit range to the loudest there is', () => {
    const square = stereo(Array.from({ length: 4_800 }, (_, i) => (Math.floor(i / 24) % 2 === 0 ? [32_767, 32_767] : [-32_768, -32_768])));

    const heard = samples(toSpeechAudio(square).pcm);

    expect(Math.max(...heard)).toBe(32_767);
    expect(Math.min(...heard)).toBe(-32_768);
  });

  it('drops a trailing part of a frame', () => {
    const audio = tone(1_000, { seconds: 0.1 });

    expect(toSpeechAudio(Buffer.concat([audio, Buffer.from([1, 2, 3])])).pcm).toEqual(toSpeechAudio(audio).pcm);
  });

  it('turns no audio into empty speech', () => {
    expect(toSpeechAudio(Buffer.alloc(0)).isEmpty).toBe(true);
  });
});
