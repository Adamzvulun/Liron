/**
 * The browser side of "did it understand you?" (ADR 0014): sends one recording to our own
 * function (api/understood.ts), which asks Groq Whisper what it heard. Called when the learner
 * presses a button that says so, or, on a Say it card, by itself once they said yes (#1791).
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
  return {
    async read() {
      const id = await own();
      const { data, error } = await client
        .from('profiles')
        .select('send_recordings')
        .eq('id', id)
        .abortSignal(AbortSignal.timeout(CHOICE_WAIT_MS))
        .single<{ send_recordings: boolean | null }>();
      if (error) throw new Error(`Couldn’t read the recordings choice: ${error.message}`);
      return data.send_recordings;
    },
    async save(on) {
      const id = await own();
      // One limit for every try: once it is over nothing more is begun.
      const signal = AbortSignal.timeout(CHOICE_WAIT_MS);
      const failed = (why: string) => new Error(`Couldn’t save the recordings choice: ${why}`);
      // The write lands only over the count just read (#1861): a save given up on, arriving
      // after a later answer, changes nothing. None changed: another came in between.
      while (!signal.aborted) {
        const held = await client
          .from('profiles')
          .select('send_recordings_turn')
          .eq('id', id)
          .abortSignal(signal)
          .retry(false) // else no connection takes 7 s of retries to say so
          .single<{ send_recordings_turn: number }>();
        if (held.error) throw failed(held.error.message);
        if (signal.aborted) break;
        const turn = held.data.send_recordings_turn;
        const wrote = await client
          .from('profiles')
          .update({ send_recordings: on, send_recordings_turn: turn + 1 })
          .eq('id', id)
          .eq('send_recordings_turn', turn)
          .select('id')
          .abortSignal(signal);
        if (wrote.error) throw failed(wrote.error.message);
        if (wrote.data.length) return;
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
        throw new SpeechError('failed');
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
