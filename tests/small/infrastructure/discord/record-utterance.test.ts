import { describe, it, expect, beforeEach } from '@jest/globals';
import { OpusEncoder } from '@discordjs/opus';
import { type OpusDecoder, recordUtterance } from '../../../../src/infrastructure/discord/record-utterance';
import { toSpeechAudio } from '../../../../src/infrastructure/discord/speech-conversion';
import { FakeLogger } from '../../../support/fakes/fake-logger';

async function* packetsOf(...packets: Buffer[]): AsyncGenerator<Buffer> {
  yield* packets;
}

/** 10 ms of 48 kHz stereo frames whose channels are n × 1,000. */
function decoded(n: number): Buffer {
  const pcm = Buffer.alloc(480 * 4);
  for (let offset = 0; offset < pcm.length; offset += 2) pcm.writeInt16LE(n * 1_000, offset);
  return pcm;
}

/** Decodes a packet [n] into 10 ms of stereo frames whose channels are n × 1,000. */
const fakeDecoder: OpusDecoder = {
  decode(packet) {
    if (packet[0] === 0xff) throw new Error('corrupted packet');
    return decoded(packet[0]!);
  },
};

describe('recordUtterance', () => {
  let logger: FakeLogger;

  beforeEach(() => {
    logger = new FakeLogger();
  });

  it('decodes every packet and turns them into speech, in order', async () => {
    const speech = await recordUtterance(packetsOf(Buffer.from([1]), Buffer.from([2])), fakeDecoder, logger);

    expect(speech.pcm).toEqual(toSpeechAudio(Buffer.concat([decoded(1), decoded(2)])).pcm);
  });

  it('skips a packet that cannot be decoded, and logs it', async () => {
    const speech = await recordUtterance(packetsOf(Buffer.from([1]), Buffer.from([0xff]), Buffer.from([3])), fakeDecoder, logger);

    expect(speech.pcm).toEqual(toSpeechAudio(Buffer.concat([decoded(1), decoded(3)])).pcm);
    expect(logger.messages('error')).toEqual(['Failed to decode an Opus packet; skipping it']);
  });

  it('is empty speech when nothing was received', async () => {
    expect((await recordUtterance(packetsOf(), fakeDecoder, logger)).isEmpty).toBe(true);
  });

  it('fails when the stream fails', async () => {
    async function* failing(): AsyncGenerator<Buffer> {
      yield Buffer.from([1]);
      throw new Error('stream destroyed');
    }

    await expect(recordUtterance(failing(), fakeDecoder, logger)).rejects.toThrow('stream destroyed');
  });

  it('decodes real Opus packets of 20 ms into 20 ms of 16 kHz speech each', async () => {
    const opus = new OpusEncoder(48_000, 2);
    const twentyMs = Buffer.alloc(960 * 4);
    const packets = [opus.encode(twentyMs), opus.encode(twentyMs)];

    const speech = await recordUtterance(packetsOf(...packets), new OpusEncoder(48_000, 2), logger);

    expect(speech.pcm.byteLength).toBe(2 * 320 * 2);
  });
});
