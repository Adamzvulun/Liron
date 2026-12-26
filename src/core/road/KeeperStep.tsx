// The top of a hall: `?step=` on its address opens one step for the keeper (#1554). Imported
// plainly by the halls: a chunk of its own here splits the first screen’s (scripts/first-load.ts).
import type { ReactNode } from 'react';
import { useSearch } from '../router.ts';
import type { OpenStep, SubjectApi } from '../subject.ts';
import Opened from './Opened.tsx';

export function KeeperStep({
  subject,
  api,
  children,
}: {
  subject: { id: string; openStep: () => Promise<OpenStep> };
  api: SubjectApi;
  /** The ordinary hall: an element, so none of its hooks run under an opened step. */
  children: ReactNode;
}) {
  const step = new URLSearchParams(useSearch()).get('step');
  if (step === null) return children;
  return (
    <Opened key={step} subject={subject} api={api} step={step}>
      {children}
    </Opened>
  );
}
