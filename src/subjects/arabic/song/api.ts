/**
 * The browser side of the singer (task 15.4): asks our own function (api/song.ts) with the
 * player's token, in the pattern of core/partner.ts. A failure is a `SongError` whose problem is
 * the function's own code, so the corner can say what happened in words.
 */

export type SongProblem =
  | 'signed-out'
  | 'not-set-up'
  | 'bad-request'
  | 'bad-link'
  | 'cant-embed'
  | 'not-public'
  | 'daily-limit'
  | 'site-limit'
  | 'not-found'
  | 'too-many-fixes'
  | 'too-many-pastes'
  | 'bad-word'
  | 'resting'
  | 'server'
  | 'failed';

export class SongError extends Error {
  constructor(readonly problem: SongProblem) {
    super(`Song call failed: ${problem}`);
    this.name = 'SongError';
  }
}

/** What the player reads for each problem (the spec's Errors table, docs/game/song-karaoke.md). */
export const PROBLEM_TEXT: Record<SongProblem, string> = {
  'signed-out': 'The singer needs a connection and your sign-in. Check yours and try again.',
  failed: 'The singer needs a connection. Check yours and try again.',
  server: 'Something went wrong on our side. Try again in a moment.',
  'not-set-up': 'The singer isn’t set up here yet.',
  'bad-request': 'The singer couldn’t read that request.',
  'bad-link': 'That isn’t a YouTube video link.',
  'cant-embed': 'This video can’t play outside YouTube,',
  'not-public': 'This video isn’t public, so the singer can’t hear it.',
  'daily-limit': 'The singer is resting. Your songbook is open; new songs tomorrow.',
  'site-limit': 'The singer is resting. Your songbook is open; new songs tomorrow.',
  'not-found': 'The singer can’t find that song.',
  'too-many-fixes': 'That’s 20 fixes today. Come back tomorrow.',
  'too-many-pastes': 'That’s 3 pastes in 2 days. Try again later.',
  'bad-word': 'A fix is one Arabic word of at most 30 letters.',
  // The keeper switched songs off (#862): also said of a fix or a paste, and no day is promised.
  resting:
    'Songs are resting for now: nothing new is being learned or changed. Finished songs still play.',
};
const KNOWN = Object.keys(PROBLEM_TEXT) as SongProblem[];

export interface SongLine {
  start: number;
  end: number;
  ar: string;
  /** Word indexes the settling still doubts. */
  doubt?: number[];
}

export interface Explained {
  en: string;
  latin: string | null;
  words: { ar: string; latin: string | null; en: string }[];
}

/** A song as the function (or the shared songbook) answers; every field may be missing. */
export interface SongAnswer {
  state?: 'listening' | 'ready' | 'failed';
  title?: string;
  failure?: string | null;
  source?: 'lrclib' | 'heard' | 'tarab' | 'pasted' | null;
  lines?: SongLine[];
  explained?: (Explained | null)[];
  dialect?: string | null;
  /** LRCLIB's rough lines while the singer still listens. */
  approx?: { start: number; end: number; ar: string }[];
  /** Explanations still to write. */
  left?: number;
  fix?: string;
  /** Lines a paste changed. */
  changed?: number;
  /** The paste would move lines that hold fixes, so it was held back. */
  held?: boolean;
}

export type SongAsk =
  | { op: 'lookup'; video: string; duration: number }
  | { op: 'listen' | 'settle'; video: string; attempt: number }
  | { op: 'explain'; video: string }
  | { op: 'fix'; video: string; line: number; word: number; after: string }
  | { op: 'undo'; video: string; fix: string }
  | { op: 'paste'; video: string; lyrics: string };

export interface SongSource {
  call(ask: SongAsk): Promise<SongAnswer>;
}

/** Our Vercel function, signed in with the learner's current access token. */
export function functionSong(
  token: () => Promise<string | null>,
  fetchFn: typeof fetch = (...args) => fetch(...args),
): SongSource {
  return {
    async call(ask) {
      const access = await token().catch(() => {
        throw new SongError('failed');
      });
      if (!access) throw new SongError('signed-out');
      let res: Response;
      try {
        res = await fetchFn('/api/song', {
          method: 'POST',
          headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(ask),
        });
      } catch {
        throw new SongError('failed');
      }
      const json = (await res.json().catch(() => null)) as
        (SongAnswer & { error?: unknown }) | null;
      if (!res.ok || !json || typeof json !== 'object') {
        // The server answered, so the player's connection isn't to blame.
        const known = KNOWN.find((p) => p === json?.error);
        throw new SongError(known && known !== 'failed' ? known : 'server');
      }
      return json;
    },
  };
}
