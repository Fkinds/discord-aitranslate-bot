import { LinearResampler } from 'sherpa-onnx-node';
import { SpeechAudio } from '../../usecases/ports/speech-audio';

/** Discord sends voice as 48 kHz stereo, whatever the bot asks for. */
export const DISCORD_SAMPLE_RATE_HZ = 48_000;
export const DISCORD_CHANNELS = 2;

const BYTES_PER_SAMPLE = 2;
const FRAME_BYTES = DISCORD_CHANNELS * BYTES_PER_SAMPLE;
/** A 16-bit sample of this size is 1 as the resampler takes it. */
const FULL_SCALE = 32_768;

/**
 * Turn Discord's decoded voice, 16-bit little-endian PCM at 48 kHz in
 * stereo, into speech for the translator, 16 kHz mono.
 *
 * Each frame is mixed down to the average of its two channels. Then
 * sherpa-onnx's LinearResampler filters out the sound above 8 kHz, which
 * 16 kHz cannot carry, before it keeps one sample in three. Kept, that sound
 * would fold back into the speech below 8 kHz, which is what the recognizers
 * hear. A trailing part of a frame is dropped.
 *
 * The filter rings a little at a sudden change, such as the start of the
 * speech, so a sample may come out a little louder than any that went in.
 * Past the 16-bit range, it is cut to the loudest sample there is.
 */
export function toSpeechAudio(discordPcm: Buffer): SpeechAudio {
  const frames = Math.floor(discordPcm.length / FRAME_BYTES);
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    const offset = i * FRAME_BYTES;
    const left = discordPcm.readInt16LE(offset);
    const right = discordPcm.readInt16LE(offset + BYTES_PER_SAMPLE);
    mono[i] = (left + right) / 2 / FULL_SCALE;
  }

  const samples = new LinearResampler(DISCORD_SAMPLE_RATE_HZ, SpeechAudio.SAMPLE_RATE_HZ).flush(mono);
  const pcm = Buffer.alloc(samples.length * BYTES_PER_SAMPLE);
  samples.forEach((sample, i) => {
    const value = Math.round(sample * FULL_SCALE);
    pcm.writeInt16LE(Math.max(-FULL_SCALE, Math.min(FULL_SCALE - 1, value)), i * BYTES_PER_SAMPLE);
  });
  return SpeechAudio.fromPcm(pcm);
}
