import { useEffect } from 'react';

/** 'delete': one on its way, which leaving doesn’t stop. */
type Draft = 'gift' | 'message' | 'setting' | 'delete';
const drafts = new Set<{ kind: Draft; maybe: boolean }>();

/** Something half-written that leaving would drop. */
export const hasDraft = (kind?: Draft) => [...drafts].some((d) => !kind || d.kind === kind);

/** One of that kind may already have gone through (its answer was lost). */
export const maybeSent = (kind: Draft) => [...drafts].some((d) => d.maybe && d.kind === kind);
/** Holds one until the returned call: for what outlives the page that began it. */
export function holdDraft(kind: Draft, maybe = false) {
  const draft = { kind, maybe };
  drafts.add(draft);
  const ask = (e: BeforeUnloadEvent) => e.preventDefault();
  window.addEventListener('beforeunload', ask);
  return () => {
    drafts.delete(draft);
    window.removeEventListener('beforeunload', ask);
  };
}

/** The leave question's words. `to` 1, back to the list, drops only what is on a player's page. */
export function leaveWords(to: 0 | 1) {
  const write = { stay: 'Keep writing', go: 'Discard it' };
  const typed = [...drafts].some((d) => !d.maybe && d.kind !== 'delete');
  const also = typed ? ' Leaving now throws away what you’ve typed.' : '';
  if (to === 0 && hasDraft('delete'))
    return {
      head: 'Leave anyway?',
      body: `The delete is still on its way.${also}`,
      stay: 'Stay',
      go: 'Leave',
    };
  // A lost gift or post is both: typed here, and perhaps gone through.
  if (maybeSent('gift'))
    return {
      ...write,
      head: 'Leave this page?',
      body: 'Your gift may or may not have gone through. Leaving now clears what you’ve typed.',
    };
  if (to === 0 && maybeSent('message'))
    return { ...write, head: 'Leave anyway?', body: `The message may be up already.${also}` };
  const unsaved = hasDraft('setting');
  return {
    ...write,
    head: unsaved ? 'Leave it unsaved?' : 'Leave it unsent?',
    body: `What you’ve typed hasn’t been ${unsaved ? 'saved' : 'sent'}. Leaving now throws it away.`,
  };
}

let leaves = 0;
/** How often the keeper has asked to leave the room: what was on its way then sends nothing. */
export const leavesAsked = () => leaves;
export const leaveAsked = () => void leaves++;

/** Says so while `dirty`: the room asks first, and the browser does where the page is left. */
export function useDraft(kind: Draft, dirty: boolean, maybe = false) {
  useEffect(() => (dirty ? holdDraft(kind, maybe) : undefined), [kind, dirty, maybe]);
}
