// The Arabic numbers (#1964): the deck’s single words, each in its own native recording. Nothing
// is said by a made voice.
import pack from '../../../content/arabic/numbers.json' with { type: 'json' };
import { newRecording } from '../../core/audio.ts';
import type { NumberCard, SubjectNumbers } from '../../core/numbers.ts';
import type { SubjectApi } from '../../core/subject.ts';
import { PHRASE_SETS } from './phrases/sets.ts';
import { parseProgress } from './progress.ts';
import { DECK, REVIEW, untagged } from './words.ts';

/** Each number with a single word in the deck, and that word’s id. */
export const NUMBER_WORDS = new Map(
  (pack.items[0]?.data.words ?? []).map(([n, id]) => [n as number, id as string]),
);

/** The coffee corner’s set that teaches counting: the one that says “five”. */
const COUNTING = PHRASE_SETS.findIndex((s) => s.items.includes(NUMBER_WORDS.get(5) ?? ''));

export function arabicNumbers(api: SubjectApi): SubjectNumbers {
  /** Met on the word path or among the coffee corner’s phrases. */
  const metIn = (p: ReturnType<typeof parseProgress>) => {
    const met = new Set([...p.words.met, ...p.phrasesMet]);
    return [...NUMBER_WORDS].filter(([, id]) => met.has(id)).map(([n]) => n);
  };
  return {
    async met() {
      return metIn(parseProgress(await api.peek()));
    },
    async lacks(count) {
      const raw = await api.peek();
      const p = parseProgress(raw);
      const met = metIn(p).length;
      // Sets open one after another: what is still to be passed before the counting one.
      const first = PHRASE_SETS.slice(p.phraseSet - 1, COUNTING).map((s) => `“${s.title}”`);
      const opens = first.length ? ` It opens once you pass ${first.join(' and ')}.` : '';
      return {
        need: `In Arabic, ${count} numbers.`,
        have: `You have met ${met || 'none yet'}. One to ten are under “${PHRASE_SETS[COUNTING]?.title}”, at the coffee corner.${opens}`,
        href: '/caravanserai',
        go: 'To the Caravanserai',
        started: raw !== null,
      };
    },
    async cards(ns) {
      const { items } = await api.privateContent(DECK);
      const byId = new Map(items.map((i) => [i.id, i]));
      return ns.map((n): NumberCard => {
        const item = byId.get(NUMBER_WORDS.get(n) ?? '');
        const arabic = (item?.data as { arabic?: unknown } | undefined)?.arabic;
        if (typeof arabic !== 'string') throw new Error(`The deck has no word for ${n}`);
        const path = item?.media.find((m) => m.kind === 'audio')?.path;
        const heard = (item?.data as { pronunciation?: unknown }).pronunciation;
        const latin =
          REVIEW.words.get(item?.id ?? '')?.latin ??
          untagged(typeof heard === 'string' ? heard : '');
        return {
          n,
          ...(/[a-z]/i.test(latin) && { latin }),
          written: arabic.trim(),
          lang: 'ar',
          dir: 'rtl',
          async play(stop, started) {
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
              audio.play().then(
                () => started?.(),
                (e: unknown) => (stop.aborted ? done() : failed(e as Error)),
              );
            });
          },
        };
      });
    },
  };
}
