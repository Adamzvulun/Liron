import { useEffect } from 'react';

type Draft = 'gift' | 'message' | 'setting';
const drafts = new Set<{ kind: Draft; maybe: boolean }>();

/** Something half-written that leaving would drop. */
export const hasDraft = (kind?: Draft) => [...drafts].some((d) => !kind || d.kind === kind);

/** One of those may already have gone through (a gift whose answer was lost). */
export const maybeSent = () => [...drafts].some((d) => d.maybe);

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
