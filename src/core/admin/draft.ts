import { useEffect } from 'react';

/** 'delete': one on its way, which leaving doesn’t stop. */
type Draft = 'gift' | 'message' | 'setting' | 'delete';
const drafts = new Set<{ kind: Draft; maybe: boolean }>();

/** Something half-written that leaving would drop. */
export const hasDraft = (kind?: Draft) => [...drafts].some((d) => !kind || d.kind === kind);

/** One of that kind may already have gone through (its answer was lost). */
export const maybeSent = (kind: Draft) => [...drafts].some((d) => d.maybe && d.kind === kind);
/** Whether something is held that surely hasn’t gone. */
export const unsentToo = () => [...drafts].some((d) => !d.maybe);

let leaves = 0;
/** How often the keeper has asked to leave the room: what was on its way then sends nothing. */
export const leavesAsked = () => leaves;
export const leaveAsked = () => void leaves++;

/** Says so while `dirty`: the room asks first, and the browser does where the page is left. */
export function useDraft(kind: Draft, dirty: boolean, maybe = false) {
  useEffect(() => {
    if (!dirty) return;
    const draft = { kind, maybe };
    drafts.add(draft);
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => {
      drafts.delete(draft);
      window.removeEventListener('beforeunload', ask);
    };
  }, [kind, dirty, maybe]);
}
