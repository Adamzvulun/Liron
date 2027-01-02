// Fetches a subject’s songs panel for the house’s gramophone (#1959), for a `PanelDialog`.
import { useEffect, useState, type ComponentType } from 'react';
import type { SubjectApi, SubjectInfo } from '../subject.ts';
import { FailedCard } from '../ui/FailedCard.tsx';
import { useTries } from '../ui/retry.ts';

export function SongsPanel({
  load,
  api,
}: {
  load: NonNullable<SubjectInfo['songsPanel']>;
  /** That subject’s own. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each subject has its own state
  api: SubjectApi<any>;
}) {
  const [got, setGot] = useState<{ View: ComponentType<{ api: SubjectApi }> } | 'failed' | null>(
    null,
  );
  const { key, tries, again, worked } = useTries();
  useEffect(() => {
    let live = true;
    load().then(
      (View) => {
        if (!live) return;
        setGot({ View });
        worked();
      },
      (e: unknown) => {
        console.warn('Couldn’t load the songs panel', e);
        if (live) setGot('failed');
      },
    );
    return () => {
      live = false;
    };
  }, [load, key, worked]);
  if (got === 'failed')
    return (
      <FailedCard
        retry={{
          tries,
          again: () => {
            setGot(null);
            again();
          },
        }}
      >
        Your songs couldn’t be opened.
      </FailedCard>
    );
  return got ? <got.View api={api} /> : <p role="status">Opening your songs…</p>;
}
