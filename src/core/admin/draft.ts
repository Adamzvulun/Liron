import { useEffect } from 'react';

type Draft = 'gift' | 'message';
const drafts = new Set<{ kind: Draft }>();

/** Something half-written that leaving would drop. */
export const hasDraft = (kind?: Draft) => [...drafts].some((d) => !kind || d.kind === kind);

/** Says so while `dirty`: the room asks first, and the browser does where the page is left. */
export function useDraft(kind: Draft, dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const draft = { kind };
    drafts.add(draft);
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => {
      drafts.delete(draft);
      window.removeEventListener('beforeunload', ask);
    };
  }, [kind, dirty]);
}
