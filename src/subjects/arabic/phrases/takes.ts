/**
 * What a phrase's takes add up to (#1793): a check's answer, the three tries, the count at the end
 * of a Say it set, and what a card does once it has read the choice about recordings.
 */
import { SpeechError, type Heard, type SpeechProblem } from '../../../core/speech.ts';
import { judge, type Verdict } from './understood.ts';

export type Checked =
  | { kind: 'ready' }
  /** `was`: the refusal a second press is checking again, whose room is kept. */
  | { kind: 'checking'; was?: SpeechProblem; still?: boolean }
  | { kind: 'heard'; heard: string; verdict: Verdict; left: number }
  /** `still`: pressed again, and still offline. */
  | { kind: 'problem'; problem: SpeechProblem; still?: boolean };

/** Sends one take. Its answer is dropped if the card it was for is gone. */
export async function sendTake(
  check: (audio: Blob) => Promise<Heard>,
  audio: Blob,
  target: string,
  here: () => boolean,
  done: (result: Checked) => void,
): Promise<void> {
  let result: Checked;
  try {
    const { text, left } = await check(audio);
    result = { kind: 'heard', heard: text, verdict: judge(text, target), left };
  } catch (e) {
    console.warn('speech check failed', e);
    result = { kind: 'problem', problem: e instanceof SpeechError ? e.problem : 'failed' };
  }
  if (here()) done(result);
}

/** A phrase's checked takes, in order: was each understood. A take counts once, by its last answer. */
export type Takes = ReadonlyMap<string, boolean>;

/** A refused or offline check is no try. */
export function noteTake(takes: Takes, take: string, result: Checked): Takes {
  return result.kind === 'heard' ? new Map(takes).set(take, result.verdict.understood) : takes;
}

/** The last three checked takes were all missed. */
export function threeTries(takes: Takes): boolean {
  const last = [...takes.values()].slice(-3);
  return last.length === 3 && !last.includes(true);
}

/** The phrases of one Say it set that were checked: was any take of each understood. */
export type CheckedPhrases = ReadonlyMap<string, boolean>;

export function notePhrase(
  checked: CheckedPhrases,
  phrase: string,
  understood: boolean,
): CheckedPhrases {
  return new Map(checked).set(phrase, understood || (checked.get(phrase) ?? false));
}

export function countLine(checked: CheckedPhrases): string | null {
  const all = checked.size;
  if (!all) return null;
  const understood = [...checked.values()].filter(Boolean).length;
  if (all === 1)
    return `Groq ${understood ? 'understood' : 'didn’t understand'} the phrase it checked.`;
  if (!understood) {
    const none = all === 2 ? 'either phrase' : `any of the ${all} phrases`;
    return `Groq didn’t understand ${none} it checked.`;
  }
  const most = all === 2 ? 'both' : `all ${all}`;
  return `Groq understood ${understood === all ? most : `${understood} of the ${all}`} phrases it checked.`;
}

/** What a card does once the choice is read. Whenever in doubt, nothing is sent. */
export function stepAfterRead(
  choice: boolean | null | 'unread',
  replacing: boolean,
  online: boolean,
): 'unread' | 'offline' | 'ask' | 'press' | 'send' {
  if (choice === 'unread') return online ? 'unread' : 'offline';
  if (choice === null) return 'ask';
  return choice && !replacing ? 'send' : 'press';
}
