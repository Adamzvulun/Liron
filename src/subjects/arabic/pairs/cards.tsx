// The Arabic cards for Pairs (#1914): what `dealGame` picked, as the shared table takes it.
import { newRecording } from '../../../core/audio.ts';
import type { Pair } from '../../../core/pairs/rules.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { ArabicText, FitWord } from '../ArabicText.tsx';
import { linkCache } from '../lesson/useAudio.ts';
import { softHyphens } from '../words.ts';
import { latinToHebrew } from '../phrases/hebrew.ts';
import { FEWEST, type Game, type GamePair } from './deal.ts';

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

/** A spoken name, its Hebrew and its Arabic each marked as such (WCAG 3.1.2). */
const say = (name: string) =>
  name.split(/([\u0590-\u05ff][\u0590-\u05ff'’]*(?:\s+[\u0590-\u05ff'’]+)*)/).map((part, i) =>
    i % 2 ? (
      <bdi key={i} lang="he" dir="rtl">
        {part}
      </bdi>
    ) : (
      <ArabicText key={i} text={part} />
    ),
  );

type Kind = 'words' | 'letters';

/** What a pair’s cards show and say; its sound is the caller’s. */
function cards(kind: Kind, p: GamePair): Omit<Pair, 'play'> {
  // A letter’s meaning is already the short line; a word’s is the dictionary’s.
  const meaning = kind === 'words' ? shortMeaning(p.meaning) : p.meaning;
  return {
    id: p.id,
    // A word is fitted to its card; a letter alone isn’t, and that is how the style knows it.
    sign: kind === 'words' ? <FitWord>{p.arabic}</FitWord> : p.arabic,
    lang: 'ar',
    dir: 'rtl',
    written: written(p),
    signName: p.arabic,
    writtenName: `${p.latin}, ${p.hebrew}`,
    meaning:
      kind === 'words' ? <FitWord>{softHyphens(meaning)}</FitWord> : <ArabicText text={meaning} />,
    // The card’s no-break space is for its lines; a name has none.
    meaningName: meaning.replaceAll('\u00a0', ' '),
    say,
  };
}

/** The two cards on the start card. Never pressed, so never heard. */
export function samplePair(kind: Kind): Pair {
  const [arabic, latin] = kind === 'words' ? ['بَلَد', 'balad'] : ['ب', 'bāb'];
  const p = { id: 'sample', audio: '', arabic, latin, hebrew: latinToHebrew(latin), meaning: '' };
  return { ...cards(kind, p), play: () => Promise.resolve() };
}

/** Why there’s no game yet, on the sign and the start card. */
export const fewLine = ({ missing, of }: Extract<Game, { missing: number }>) =>
  `Pairs needs ${FEWEST} ${of}. Learn ${missing} more first.`;

/** The courtyard’s sign. `game` is null until the deck is here, or without one: then it is open. */
export function pairsSign(game: Game | null): { note: string; locked: boolean } {
  if (game && 'missing' in game) return { note: fewLine(game), locked: true };
  const note =
    game?.kind === 'letters' ? 'Match words to their first letters' : 'Match words to their sounds';
  return { note, locked: false };
}

export function arabicPairs(
  game: Extract<Game, { kind: string }>,
  api: Pick<SubjectApi, 'mediaUrl' | 'mediaUrls'>,
): Pair[] {
  const links = linkCache(
    (path) => api.mediaUrl(path),
    undefined,
    (paths) => api.mediaUrls(paths),
  );
  // Signed at the deal: a press then waits on no request of its own.
  links.prepare(game.pairs.map((p) => p.audio));
  return game.pairs.map((p) => ({
    ...cards(game.kind, p),
    async play(stop) {
      try {
        await sound(links(p.audio), stop);
      } catch (e) {
        // A slow link outlasted the press, and an iPhone wants a fresh one. Nothing is wrong with
        // the recording, so it ends here in silence, unmarked, and the next press plays it.
        if (e instanceof DOMException && e.name === 'NotAllowedError')
          return console.warn('pairs: the browser wants another press', e);
        // The next press asks for a new link.
        links.forget(p.audio);
        throw e;
      }
    },
  }));
}
