// The message being written to Adam (#1536). Leaving Settings throws the form away, so what it
// holds is kept here, for every form that is mounted. In this page's memory alone, never on disk:
// the words can be personal. A page is for one account (#1142), so a reload drops it with it.
import { useSyncExternalStore } from 'react';
import { sender, type Client, type Kind, type Outcome } from './api.ts';
import { lastVisited } from './lastPlace.ts';

export type News = Outcome | 'blank' | 'sending' | '';

interface Draft {
  kind: Kind;
  words: string;
  news: News;
  /** How many have arrived: a form reads the list again when it grows. */
  arrived: number;
}

const empty: Draft = { kind: 'bug', words: '', news: '', arrived: 0 };
let draft = empty;
let send: ReturnType<typeof sender> | undefined;
const watchers = new Set<() => void>();

function set(part: Partial<Draft>) {
  draft = { ...draft, ...part };
  watchers.forEach((tell) => tell());
}

/**
 * What has been seen and is nothing to come back to: “try again tomorrow” would be untrue by then.
 * “Couldn’t send it” stays said, and the words stay whatever was said.
 */
export function putAway() {
  if (draft.news !== 'sending' && draft.news !== 'failed') set({ news: '' });
}

export function watchDraft(tell: () => void): () => void {
  watchers.add(tell);
  return () => {
    watchers.delete(tell);
    // Later, so React taking a watcher off and putting it straight back isn't leaving.
    queueMicrotask(() => {
      if (!watchers.size) putAway();
    });
  };
}

export const readDraft = () => draft;
export const useDraft = () => useSyncExternalStore(watchDraft, readDraft, readDraft);

/** The player changed the kind or the words: what was said of the last try is no longer true. */
export const editDraft = (part: { kind?: Kind; words?: string }) =>
  set({ ...part, news: draft.news === 'sending' ? draft.news : '' });

export async function submitDraft(client: Client, place = lastVisited()): Promise<void> {
  const { kind, words, news } = draft;
  const trimmed = words.trim();
  if (!trimmed) {
    // The second tap of a double tap finds the box just emptied: “Sent” stays said.
    if (news !== 'sent' && news !== 'sending') set({ news: 'blank' });
    return;
  }
  send ??= sender(client);
  const going = send(kind, trimmed, place);
  set({ news: 'sending' });
  const outcome = await going;
  if (!outcome) return;
  if (outcome !== 'sent') return set({ news: outcome });
  set({
    news: outcome,
    arrived: draft.arrived + 1,
    // Words typed while it was on its way stay.
    words: draft.words.trim() === trimmed ? '' : draft.words,
  });
}

/** For tests: as after a reload. */
export function forgetDraft() {
  draft = empty;
  send = undefined;
  watchers.clear();
}
