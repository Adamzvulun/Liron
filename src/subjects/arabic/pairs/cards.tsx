// The Arabic cards for Pairs (#1914): what `dealGame` picked, as the shared table takes it.
import { newRecording } from '../../../core/audio.ts';
import type { Pair } from '../../../core/pairs/rules.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { FitWord } from '../ArabicText.tsx';
import { linkCache } from '../lesson/useAudio.ts';
import { softHyphens } from '../words.ts';
import type { Game, GamePair } from './deal.ts';

/** `meaningName` is the meaning as a screen reader says it, without the card's soft hyphens. */
export type ArabicPair = Pair & { meaningName: string };

/** The most letters of a meaning a card holds (docs/design/pairs/, "In the code"). */
const MEANING_MOST = 20;

/** A dictionary meaning's first senses, each once, whole, up to 20 characters in all. */
export function shortMeaning(meaning: string): string {
  const [first = '', ...more] = [...new Set(meaning.split(/;\s*/))];
  // A first sense too long alone loses its bracketed note, unless it is all note.
  let out = (first.length > MEANING_MOST && first.replace(/\s*\([^)]*\)/g, '').trim()) || first;
  for (const sense of more) {
    if (`${out}; ${sense}`.length > MEANING_MOST) break;
    out += `; ${sense}`;
  }
  return out;
}

/**
 * Plays a recording to its end: resolves when it has ended or `stop` silenced it, rejects if it
 * can't play. A recording that stalls is the table's to give up on, by `stop`.
 */
async function sound(url: Promise<string>, stop: AbortSignal): Promise<void> {
  const link = await url;
  // Stopped while the link was on its way.
  if (stop.aborted) return;
  const audio = newRecording(link);
  await new Promise<void>((resolve, reject) => {
    const silence = () => {
      audio.pause();
      resolve();
    };
    stop.addEventListener('abort', silence, { once: true });
    audio.addEventListener('ended', () => resolve());
    // Paused from outside (a call, the headphones out): it won't end by itself.
    audio.addEventListener('pause', () => resolve());
    audio.addEventListener('error', () => reject(new Error(`Couldn’t load ${link}`)));
    audio.play().catch(reject);
  });
}

const written = ({ latin, hebrew }: GamePair) => (
  <span className="pairs__said">
    <span>
      <FitWord>{latin}</FitWord>
    </span>
    <span lang="he" dir="rtl">
      <FitWord>{hebrew}</FitWord>
    </span>
  </span>
);

export function arabicPairs(
  game: Extract<Game, { kind: string }>,
  api: Pick<SubjectApi, 'mediaUrl' | 'mediaUrls'>,
): ArabicPair[] {
  const links = linkCache(
    (path) => api.mediaUrl(path),
    undefined,
    (paths) => api.mediaUrls(paths),
  );
  // Signed at the deal: a press then waits on no request of its own.
  links.prepare(game.pairs.map((p) => p.audio));
  return game.pairs.map((p) => {
    // A letter's meaning is already the short line; a word's is the dictionary's.
    const meaning = game.kind === 'words' ? shortMeaning(p.meaning) : p.meaning;
    return {
      id: p.id,
      async play(stop) {
        try {
          await sound(links(p.audio), stop);
        } catch (e) {
          // The next press asks for a new link.
          links.forget(p.audio);
          throw e;
        }
      },
      sign: p.arabic,
      lang: 'ar',
      dir: 'rtl',
      written: written(p),
      signName: p.arabic,
      writtenName: `${p.latin}, ${p.hebrew}`,
      meaning: softHyphens(meaning),
      meaningName: meaning,
    };
  });
}
