/**
 * The browser side of "did it understand you?" (ADR 0014): sends one recording to our own
 * function (api/understood.ts), which asks Groq Whisper what it heard. Called when the learner
 * presses a button that says so, or by itself once they said yes: meeting or saying a phrase
 * (#1791), or saying a word in a lesson (#1794).
 */
import type { Db } from './auth/db.ts';
import { ownSession } from './auth/pageAccount.ts';

/** Why a check didn't give a transcript; the codes api/understood.ts answers with. */
export type SpeechProblem =
  | 'site-limit'
  | 'others-first'
  | 'busy'
  | 'too-big'
  | 'not-set-up'
  | 'signed-out'
  | 'not-allowed'
  | 'resting'
  /** The request never left: this browser says it has no connection. */
  | 'offline'
  | 'failed';

export class SpeechError extends Error {
  constructor(readonly problem: SpeechProblem) {
    super(`Speech check failed: ${problem}`);
    this.name = 'SpeechError';
  }
}

export interface Heard {
  /** What the speech model wrote down. */
  text: string;
  /** Checks the site has left. */
  left: number;
}

/** Where transcripts come from: our function in the app, a fake in tests. */
export interface SpeechSource {
  /** `use: 'song'` claims as singing does: no licence needed, its own switch. */
  transcribe(audio: Blob, use?: 'song'): Promise<Heard>;
}

/** May recordings of words and phrases go to Groq (#1791)? Kept with the player’s profile. */
export interface SendChoice {
  /** Null until they answer. Rejects when it can’t be read: then nothing is sent. */
  read(): Promise<boolean | null>;
  /** Rejects when it can’t be saved. */
  save(on: boolean): Promise<void>;
}

/** A dead connection may never answer: give up, so the screen can say so. */
const CHOICE_WAIT_MS = 10_000;

export function supabaseSendChoice(client: Db): SendChoice {
  // The page’s own account, never one another tab signed in: its yes isn’t this player’s.
  const own = async () => {
    const id = (await ownSession(client))?.user.id;
    if (!id) throw new SpeechError('signed-out');
    return id;
  };
  // How many answers this page has seen saved, by account (#1861): a save writes only over
  // that many, so it never replaces an answer the player couldn’t have known of.
  const seen = new Map<string, number>();
  // Never lowered: an old answer may come late.
  const saw = (id: string, turn: number) => seen.set(id, Math.max(turn, seen.get(id) ?? 0));
  return {
    async read() {
      const id = await own();
      const { data, error } = await client
        .from('profiles')
        .select('send_recordings, send_recordings_turn')
        .eq('id', id)
        .abortSignal(AbortSignal.timeout(CHOICE_WAIT_MS))
        .single<{ send_recordings: boolean | null; send_recordings_turn: number }>();
      if (error) throw new Error(`Couldn’t read the recordings choice: ${error.message}`);
      saw(id, data.send_recordings_turn);
      return data.send_recordings;
    },
    async save(on) {
      // What the player had seen at the press: taken before anything is waited for.
      const atPress = new Map(seen);
      const id = await own();
      // One limit for every try: once it is over nothing more is begun.
      const signal = AbortSignal.timeout(CHOICE_WAIT_MS);
      const failed = (why: string) => new Error(`Couldn’t save the recordings choice: ${why}`);
      const count = async () => {
        const { data, error } = await client
          .from('profiles')
          .select('send_recordings_turn')
          .eq('id', id)
          .abortSignal(signal)
          .retry(false) // else no connection takes 7 s of retries to say so
          .single<{ send_recordings_turn: number }>();
        if (error) throw failed(error.message);
        saw(id, data.send_recordings_turn);
        return data.send_recordings_turn;
      };
      let turn = atPress.get(id);
      while (!signal.aborted) {
        turn ??= await count();
        if (signal.aborted) break;
        const wrote = await client
          .from('profiles')
          .update({ send_recordings: on, send_recordings_turn: turn + 1 })
          .eq('id', id)
          .eq('send_recordings_turn', turn)
          .select('id')
          .abortSignal(signal);
        if (wrote.error) throw failed(wrote.error.message);
        if (wrote.data.length) {
          saw(id, turn + 1);
          return;
        }
        turn = undefined;
        // Another answer came first. A “no” goes again, since in doubt nothing is sent; a
        // “yes” never does. It only looks, so that the next press can save.
        if (on) {
          if (!signal.aborted)
            await count().catch((e: unknown) => console.warn('recordings choice: not read', e));
          throw failed('another answer came first');
        }
      }
      throw failed('no answer in time');
    },
  };
}

const KNOWN: readonly SpeechProblem[] = [
  'site-limit',
  'others-first',
  'busy',
  'too-big',
  'not-set-up',
  'signed-out',
  // The check is only for the deck's licensee (ADR 0014); retrying won't help (review, 2026-11-15).
  'not-allowed',
  'resting',
];

/** Our Vercel function, signed in with the learner's current access token. */
export function functionSpeech(
  token: () => Promise<string | null>,
  fetchFn: typeof fetch = (...args) => fetch(...args),
): SpeechSource {
  return {
    async transcribe(audio, use) {
      const access = await token();
      if (!access) throw new SpeechError('signed-out');
      const body = new FormData();
      body.append('audio', audio, 'phrase');
      if (use) body.append('for', use);
      let res: Response;
      try {
        res = await fetchFn('/api/understood', {
          method: 'POST',
          headers: { Authorization: `Bearer ${access}` },
          body,
        });
      } catch {
        throw new SpeechError(navigator.onLine === false ? 'offline' : 'failed');
      }
      const json = (await res.json().catch(() => null)) as {
        text?: unknown;
        left?: unknown;
        error?: unknown;
      } | null;
      if (!res.ok || typeof json?.text !== 'string') {
        const problem = KNOWN.find((p) => p === json?.error) ?? 'failed';
        throw new SpeechError(problem);
      }
      return { text: json.text, left: Number(json.left ?? 0) };
    },
  };
}
