import { describe, it, expect, beforeEach } from '@jest/globals';
import { LanguageCode } from '../../../../src/domain/language-code';
import { TranslationLanguages } from '../../../../src/domain/translation-languages';
import { LocalTranslator } from '../../../../src/infrastructure/local/local-translator';
import type { TextTranslator, TranslatedText } from '../../../../src/infrastructure/local/text-translator';
import type { Heard, SpeechRecognizer } from '../../../../src/infrastructure/local/speech-recognizer';
import { SpeechAudio } from '../../../../src/usecases/ports/speech-audio';
import { TranslationAbandoned, TranslationFailed } from '../../../../src/usecases/ports/translator';
import { deferred } from '../../../support/deferred';
import { FakeLogger } from '../../../support/fakes/fake-logger';

const JA = LanguageCode.of('ja');
const KO = LanguageCode.of('ko');
const JA_KO = TranslationLanguages.of(JA, KO);
const SPEECH = SpeechAudio.fromPcm(new Uint8Array([1, 2, 3, 4]));

/** What Whisper heard, in the language of the tag `language`: a second of speech in one stretch, or none when nothing was written. */
function heardAs(text: string, language: string | null): Heard {
  return {
    text,
    language: language === null ? null : LanguageCode.of(language),
    speechMs: text === '' ? 0 : 1_000,
    stretches: text === '' ? 0 : 1,
    discarded: 0,
  };
}

/** Hears what it is told to, or fails with what it is told to, recording the languages it was to tell it among. */
class FakeRecognizer implements SpeechRecognizer {
  heard: Heard | Error = heardAs('', null);
  readonly among: string[][] = [];
  async recognize(_audio: SpeechAudio, among: readonly LanguageCode[] = []): Promise<Heard> {
    this.among.push(among.map((language) => language.tag));
    if (this.heard instanceof Error) throw this.heard;
    return this.heard;
  }
}

/** Translates "<text>" into "<text> in <tag>", recording the languages of each request, or fails with what it is told to. */
class FakeTextTranslator implements TextTranslator {
  readonly requests: Array<{ from: string | null; into: string[] }> = [];
  error: Error | undefined;
  async translate(text: string, from: LanguageCode | null, into: readonly LanguageCode[]): Promise<readonly TranslatedText[]> {
    this.requests.push({ from: from?.tag ?? null, into: into.map((language) => language.tag) });
    if (this.error) throw this.error;
    return into.map((language) => ({ language, text: `${text} in ${language.tag}` }));
  }
}

describe('LocalTranslator', () => {
  let recognizer: FakeRecognizer;
  let textTranslator: FakeTextTranslator;
  let translator: LocalTranslator;

  beforeEach(() => {
    recognizer = new FakeRecognizer();
    textTranslator = new FakeTextTranslator();
    translator = new LocalTranslator(recognizer, textTranslator, () => new Date(0), new FakeLogger(), { maxWaitMs: 10_000 });
  });

  it('translates what was said in one language of a pair into the other only', async () => {
    recognizer.heard = heardAs('안녕하세요', 'ko');

    expect(await translator.translate(SPEECH, JA_KO)).toEqual({
      original: '안녕하세요',
      spokenLanguage: KO,
      translations: [{ language: JA, text: '안녕하세요 in ja' }],
    });
    expect(textTranslator.requests).toEqual([{ from: 'ko', into: ['ja'] }]);
  });

  it("translates what was said in another language into each of the session's, in their order", async () => {
    recognizer.heard = heardAs('Hello', 'en');

    const translation = await translator.translate(SPEECH, JA_KO);

    expect(translation.spokenLanguage).toBeNull();
    expect(translation.translations.map(({ language }) => language)).toEqual([JA, KO]);
    expect(textTranslator.requests).toEqual([{ from: 'en', into: ['ja', 'ko'] }]);
  });

  it.each([
    ['a language none of the commands offer', 'vi', 'vi'],
    ['no language', null, null],
  ])('tells the text translator the language Whisper heard, given %s', async (_, heard, from) => {
    recognizer.heard = heardAs('Xin chào', heard);

    await translator.translate(SPEECH, JA_KO);

    expect(textTranslator.requests).toEqual([{ from, into: ['ja', 'ko'] }]);
  });

  it('translates nothing that was said in the one language of the session', async () => {
    recognizer.heard = heardAs('こんにちは', 'ja');

    expect(await translator.translate(SPEECH, TranslationLanguages.of(JA))).toEqual({
      original: 'こんにちは',
      spokenLanguage: JA,
      translations: [],
    });
    expect(textTranslator.requests).toEqual([]);
  });

  it('has the recognizer tell what was said between the two languages of a pair alone', async () => {
    recognizer.heard = heardAs('안녕하세요', 'ko');

    await translator.translate(SPEECH, JA_KO);

    expect(recognizer.among).toEqual([['ja', 'ko']]);
  });

  it('has the recognizer tell what was said among any language with one language, in which anything may be said', async () => {
    recognizer.heard = heardAs('Hello', 'en');

    await translator.translate(SPEECH, TranslationLanguages.of(JA));

    expect(recognizer.among).toEqual([[]]);
  });

  it('gives the recognizer the pair as it is, even with a language Whisper does not name, which the recognizer then does not heed', async () => {
    recognizer.heard = heardAs('你好', 'zh');

    await translator.translate(SPEECH, TranslationLanguages.of(JA, LanguageCode.of('zh-TW')));

    expect(recognizer.among).toEqual([['ja', 'zh-TW']]);
  });

  it('takes hangul Whisper heard as another language for Korean, and translates it from Korean', async () => {
    recognizer.heard = heardAs('고마워', 'ja');

    const translation = await translator.translate(SPEECH, JA_KO);

    expect(translation.spokenLanguage).toEqual(KO);
    expect(translation.translations).toEqual([{ language: JA, text: '고마워 in ja' }]);
    expect(textTranslator.requests).toEqual([{ from: 'ko', into: ['ja'] }]);
  });

  it('takes kanji alone SenseVoice heard as Chinese for Japanese in a pair with it, and translates it from Japanese', async () => {
    recognizer.heard = heardAs('了解', 'zh');

    const translation = await translator.translate(SPEECH, JA_KO);

    expect(translation.spokenLanguage).toEqual(JA);
    expect(textTranslator.requests).toEqual([{ from: 'ja', into: ['ko'] }]);
  });

  it('keeps the language heard for kanji alone with one language, in which anything may be said', async () => {
    recognizer.heard = heardAs('你好', 'zh');

    await translator.translate(SPEECH, TranslationLanguages.of(KO));

    expect(textTranslator.requests).toEqual([{ from: 'zh', into: ['ko'] }]);
  });

  it('translates nothing when no speech was heard', async () => {
    expect(await translator.translate(SPEECH, JA_KO)).toEqual({ original: '', spokenLanguage: null, translations: [] });
    expect(textTranslator.requests).toEqual([]);
  });

  it('fails when a translation fails', async () => {
    recognizer.heard = heardAs('Hello', 'en');
    textTranslator.error = new TranslationFailed('The translation into ja ran on');

    await expect(translator.translate(SPEECH, JA_KO)).rejects.toThrow('The translation into ja ran on');
  });

  it('fails with TranslationFailed when hearing the speech fails', async () => {
    const cause = new Error('Whisper failed');
    recognizer.heard = cause;

    const translating = translator.translate(SPEECH, JA_KO);

    await expect(translating).rejects.toThrow(TranslationFailed);
    await expect(translating).rejects.toThrow('Hearing the speech failed: Whisper failed');
    await expect(translating).rejects.toHaveProperty('cause', cause);
  });
});

/** A recognizer that hears each utterance when the test says, recording the ones it has started. */
class StepRecognizer implements SpeechRecognizer {
  readonly started: number[] = [];
  readonly finish: Array<ReturnType<typeof deferred<Heard>>> = [];
  recognize(audio: SpeechAudio): Promise<Heard> {
    this.started.push(audio.pcm.byteLength);
    const step = deferred<Heard>();
    this.finish.push(step);
    return step.promise;
  }
}

/** A text translator that translates each text when the test says, recording the ones it has started. */
class StepTextTranslator implements TextTranslator {
  readonly started: string[] = [];
  readonly finish: Array<ReturnType<typeof deferred<readonly TranslatedText[]>>> = [];
  translate(text: string): Promise<readonly TranslatedText[]> {
    this.started.push(text);
    const step = deferred<readonly TranslatedText[]>();
    this.finish.push(step);
    return step.promise;
  }
}

/** Let every promise that can settle, settle. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
const speech = (bytes: number) => SpeechAudio.fromPcm(new Uint8Array(bytes));
const inJapanese = (text: string): Heard => heardAs(text, 'ja');

describe('LocalTranslator, with utterances one after another', () => {
  let recognizer: StepRecognizer;
  let textTranslator: StepTextTranslator;
  let now: number;
  let logger: FakeLogger;
  let translator: LocalTranslator;

  beforeEach(() => {
    recognizer = new StepRecognizer();
    textTranslator = new StepTextTranslator();
    now = 0;
    logger = new FakeLogger();
    translator = new LocalTranslator(recognizer, textTranslator, () => new Date(now), logger, { maxWaitMs: 10_000 });
  });

  it('hears an utterance while the one before it is translated, and hears one at a time', async () => {
    void translator.translate(speech(2), JA_KO);
    void translator.translate(speech(4), JA_KO);
    void translator.translate(speech(6), JA_KO);
    await settle();
    expect(recognizer.started).toEqual([2]);

    recognizer.finish[0]!.resolve(inJapanese('first'));
    await settle();

    expect(textTranslator.started).toEqual(['first']);
    expect(recognizer.started).toEqual([2, 4]);
  });

  it('translates one at a time, in the order the utterances came', async () => {
    const first = translator.translate(speech(2), JA_KO);
    const second = translator.translate(speech(4), JA_KO);
    await settle();
    recognizer.finish[0]!.resolve(inJapanese('first'));
    await settle();
    recognizer.finish[1]!.resolve(inJapanese('second'));
    await settle();
    expect(textTranslator.started).toEqual(['first']);

    textTranslator.finish[0]!.resolve([{ language: KO, text: '첫째' }]);
    await settle();
    expect(textTranslator.started).toEqual(['first', 'second']);
    textTranslator.finish[1]!.resolve([{ language: KO, text: '둘째' }]);

    expect((await first).translations).toEqual([{ language: KO, text: '첫째' }]);
    expect((await second).translations).toEqual([{ language: KO, text: '둘째' }]);
  });

  it('finishes an utterance with nothing to translate only after those before it, so that posts keep their order', async () => {
    const order: string[] = [];
    void translator.translate(speech(2), TranslationLanguages.of(JA)).then(() => order.push('Korean'));
    void translator.translate(speech(4), TranslationLanguages.of(JA)).then(() => order.push('Japanese'));
    await settle();
    recognizer.finish[0]!.resolve(heardAs('안녕', 'ko'));
    await settle();
    recognizer.finish[1]!.resolve(inJapanese('こんにちは'));
    await settle();
    expect(order).toEqual([]);

    textTranslator.finish[0]!.resolve([{ language: JA, text: 'こんにちは' }]);
    await settle();

    expect(order).toEqual(['Korean', 'Japanese']);
  });

  it('gives up on an utterance that waited too long to be heard, without hearing it', async () => {
    void translator.translate(speech(2), JA_KO);
    const late = translator.translate(speech(4), JA_KO);
    await settle();

    now = 10_000;
    recognizer.finish[0]!.resolve(heardAs('', null));

    await expect(late).rejects.toEqual(new TranslationAbandoned(10_000));
    expect(recognizer.started).toEqual([2]);
  });

  it('gives up on an utterance that waited too long to be translated, without translating it', async () => {
    void translator.translate(speech(2), JA_KO);
    const late = translator.translate(speech(4), JA_KO);
    await settle();
    recognizer.finish[0]!.resolve(inJapanese('first'));
    await settle();
    recognizer.finish[1]!.resolve(inJapanese('second'));
    await settle();

    now = 12_000;
    textTranslator.finish[0]!.resolve([{ language: KO, text: '첫째' }]);

    await expect(late).rejects.toThrow(TranslationAbandoned);
    expect(textTranslator.started).toEqual(['first']);
  });

  it('goes on to the next utterance after one fails', async () => {
    const failing = translator.translate(speech(2), JA_KO);
    const next = translator.translate(speech(4), JA_KO);
    await settle();

    recognizer.finish[0]!.reject(new Error('Whisper failed'));
    await expect(failing).rejects.toThrow(TranslationFailed);
    await settle();
    recognizer.finish[1]!.resolve(heardAs('', null));

    await expect(next).resolves.toEqual({ original: '', spokenLanguage: null, translations: [] });
  });

  it('logs how long an utterance waited to be heard, and to be translated', async () => {
    void translator.translate(speech(2), JA_KO);
    now = 300;
    void translator.translate(speech(4), JA_KO);
    await settle();

    now = 1_000;
    recognizer.finish[0]!.resolve(inJapanese('first'));
    await settle();
    now = 1_500;
    recognizer.finish[1]!.resolve(inJapanese('second'));
    await settle();
    now = 3_000;
    textTranslator.finish[0]!.resolve([{ language: KO, text: '첫째' }]);
    await settle();

    expect(logger.entries.filter(({ message }) => message.includes('after waiting'))).toEqual([
      { level: 'info', message: 'Hearing an utterance after waiting for those before it', meta: { waitedMs: 700 } },
      { level: 'info', message: 'Translating an utterance after waiting for those before it', meta: { waitedMs: 1_500 } },
    ]);
  });

  it('logs each utterance it heard, in numbers alone: how long it lasted, how much was speech and how much of it was dropped, the wait and the hearing', async () => {
    void translator.translate(speech(32_000), JA_KO);
    await settle();
    now = 300;
    void translator.translate(speech(16_000), JA_KO);
    await settle();
    now = 1_000;
    recognizer.finish[0]!.resolve(inJapanese('first'));
    await settle();
    now = 1_200;
    // A stretch of speech, dropped for being words nobody said.
    recognizer.finish[1]!.resolve({ ...heardAs('', null), speechMs: 480, stretches: 1, discarded: 1 });
    await settle();

    expect(logger.entries.filter(({ message }) => message === 'Heard an utterance')).toEqual([
      {
        level: 'info',
        message: 'Heard an utterance',
        meta: { audioMs: 1_000, speechMs: 1_000, stretches: 1, discarded: 0, wrote: true, waitedMs: 0, hearingMs: 1_000 },
      },
      {
        level: 'info',
        message: 'Heard an utterance',
        meta: { audioMs: 500, speechMs: 480, stretches: 1, discarded: 1, wrote: false, waitedMs: 700, hearingMs: 200 },
      },
    ]);
  });

  it('logs no utterance it gave up on before hearing it', async () => {
    void translator.translate(speech(2), JA_KO);
    const late = translator.translate(speech(4), JA_KO);
    await settle();
    now = 10_000;
    recognizer.finish[0]!.resolve(heardAs('', null));

    await expect(late).rejects.toThrow(TranslationAbandoned);
    expect(logger.messages('info').filter((message) => message === 'Heard an utterance')).toHaveLength(1);
  });
});
