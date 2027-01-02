// The Arabic numbers (#1964): the deck’s single words, each in its own native recording. Nothing
// is said by a made voice.
import pack from '../../../content/arabic/numbers.json' with { type: 'json' };
import { newRecording } from '../../core/audio.ts';
import type { NumberCard, SubjectNumbers } from '../../core/numbers.ts';
import type { SubjectApi } from '../../core/subject.ts';
import { parseProgress } from './progress.ts';
import { DECK } from './words.ts';

/** Each number with a single word in the deck, and that word’s id. */
export const NUMBER_WORDS = new Map(
  (pack.items[0]?.data.words ?? []).map(([n, id]) => [n as number, id as string]),
);

export function arabicNumbers(api: SubjectApi): SubjectNumbers {
  return {
    async met() {
      const met = new Set(parseProgress(await api.peek()).words.met);
      return [...NUMBER_WORDS].filter(([, id]) => met.has(id)).map(([n]) => n);
    },
    async cards(ns) {
      const { items } = await api.privateContent(DECK);
      const byId = new Map(items.map((i) => [i.id, i]));
      return ns.map((n): NumberCard => {
        const item = byId.get(NUMBER_WORDS.get(n) ?? '');
        const arabic = (item?.data as { arabic?: unknown } | undefined)?.arabic;
        if (typeof arabic !== 'string') throw new Error(`The deck has no word for ${n}`);
        const path = item?.media.find((m) => m.kind === 'audio')?.path;
        return {
          n,
          written: arabic.trim(),
          lang: 'ar',
          dir: 'rtl',
          async play(stop) {
            // Without its recording the word is still shown.
            if (!path) throw new Error(`The deck has no recording for ${n}`);
            const url = await api.mediaUrl(path);
            if (stop.aborted) return;
            const audio = newRecording(url);
            await new Promise<void>((done, failed) => {
              audio.addEventListener('ended', () => done(), { once: true });
              audio.addEventListener('error', () => failed(new Error(`Couldn’t play ${path}`)), {
                once: true,
              });
              stop.addEventListener(
                'abort',
                () => {
                  audio.pause();
                  done();
                },
                { once: true },
              );
              audio.play().catch((e: unknown) => (stop.aborted ? done() : failed(e as Error)));
            });
          },
        };
      });
    },
  };
}
