import type { LanguageCode } from '../../domain/language-code';
import type { TranslationLanguages } from '../../domain/translation-languages';
import type { Clock } from '../../usecases/ports/clock';
import type { Logger } from '../../usecases/ports/logger';
import type { SpeechAudio } from '../../usecases/ports/speech-audio';
import {
  TranslationAbandoned,
  TranslationFailed,
  type SpeechTranslation,
  type Translator,
} from '../../usecases/ports/translator';
import { languageByScript, languageOfPairByScript } from './language-by-script';
import { translatesInto } from './languages';
import { SerialQueue } from './serial-queue';
import type { TextTranslator, TranslatedText } from './text-translator';
import { languageHeard, spokenLanguageAmong, type SpeechRecognizer } from './whisper-recognizer';

/**
 * Hears speech on this machine, then has it translated: the recognizer
 * (Whisper or SenseVoice) hears what was said and in which language, then the
 * text translator (Claude or TranslateGemma) translates it from that language
 * into each of the session's languages that it is to be posted in. It
 * translates into no other, not even into the language that was spoken.
 *
 * With a pair of languages, Whisper tells what was said between the two of
 * them alone, so that a short utterance is not taken for a third language;
 * with one language, anything may be said, in any language. The letters of
 * what was heard then correct the language, where they tell Japanese and
 * Korean apart (languageByScript). With a pair, a language heard that is
 * neither of the two is then taken for the one of them its letters are in
 * (languageOfPairByScript), as SenseVoice cannot be told the two.
 *
 * The recognizer hears one utterance at a time, and the text translator translates
 * one at a time, each in the order they came, so that the next utterance is
 * heard on the CPU while one is translated on the GPU, and they are done in
 * the order they came. An utterance that has waited `maxWaitMs` since it ended,
 * to be heard or translated, is given up on (TranslationAbandoned). One that
 * had to wait for others logs how long it waited.
 *
 * Each utterance heard is logged, in numbers alone, never what was said: how
 * long it lasted, how much of it was found to be speech and in how many
 * stretches, how many of those were dropped for being words nobody said,
 * whether the recognizer wrote anything, how long it waited to be heard, and
 * how long hearing it took.
 */
export class LocalTranslator implements Translator {
  private readonly hearing: SerialQueue;
  private readonly translating: SerialQueue;

  constructor(
    private readonly recognizer: SpeechRecognizer,
    private readonly translator: TextTranslator,
    private readonly clock: Clock,
    private readonly logger: Logger,
    private readonly options: LocalTranslatorOptions
  ) {
    this.hearing = new SerialQueue(clock);
    this.translating = new SerialQueue(clock);
  }

  async translate(audio: SpeechAudio, languages: TranslationLanguages): Promise<SpeechTranslation> {
    const endedAt = this.clock().getTime();
    const heard = await this.hearing.run(
      async () => {
        this.giveUpIfLate(endedAt);
        const startedAt = this.clock().getTime();
        const heard = await this.recognizer.recognize(audio, whisperLanguagesFor(languages)).catch((error: unknown) => {
          throw new TranslationFailed(`Hearing the speech failed: ${error instanceof Error ? error.message : String(error)}`, {
            cause: error,
          });
        });
        this.logger.info('Heard an utterance', {
          audioMs: Math.round(audio.durationMs),
          speechMs: Math.round(heard.speechMs),
          stretches: heard.stretches,
          discarded: heard.discarded,
          wrote: heard.text !== '',
          waitedMs: startedAt - endedAt,
          hearingMs: this.clock().getTime() - startedAt,
        });
        return heard;
      },
      (waitedMs) => this.logger.info('Hearing an utterance after waiting for those before it', { waitedMs })
    );
    if (heard.text === '') return { original: '', spokenLanguage: null, translations: [] };

    const byScript = languageByScript(heard.text, heard.language);
    const language = languages.isPair
      ? languageOfPairByScript(heard.text, byScript, languages.languages.map((language) => language.tag))
      : byScript;
    const spokenLanguage = spokenLanguageAmong(languages, language);
    const targets = languages.targetsFor(spokenLanguage);
    // Even with nothing to translate, it waits its turn, so as to be done in the order they came.
    const translations = await this.translating.run(
      async (): Promise<readonly TranslatedText[]> => {
        this.giveUpIfLate(endedAt);
        return targets.length === 0 ? [] : this.translator.translate(heard.text, languageHeard(language), targets);
      },
      (waitedMs) => this.logger.info('Translating an utterance after waiting for those before it', { waitedMs })
    );
    return { original: heard.text, spokenLanguage, translations };
  }

  /** @throws TranslationAbandoned when the utterance that ended at `endedAt` has waited too long. */
  private giveUpIfLate(endedAt: number): void {
    const waitedMs = this.clock().getTime() - endedAt;
    if (waitedMs >= this.options.maxWaitMs) throw new TranslationAbandoned(waitedMs);
  }
}

export interface LocalTranslatorOptions {
  /** Give up on an utterance that has waited this long since it ended, to be heard or translated. */
  readonly maxWaitMs: number;
}

/** The languages for Whisper to tell what was said among: those of a pair that it knows; any, for one language. */
function whisperLanguagesFor(languages: TranslationLanguages): readonly LanguageCode[] {
  return languages.isPair && languages.languages.every(translatesInto) ? languages.languages : [];
}
