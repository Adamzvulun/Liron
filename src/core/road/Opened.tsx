// A step the keeper opens from the Test tab (#1554): `?step=` on a hall's address. The step runs
// in place of the hall on openedApi (replay.ts), which saves nothing. Anyone else, an error, no
// answer or a step this hall has no room for: the ordinary hall.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ADMIN_PATH } from '../admin/path.ts';
import { supabase } from '../auth/supabase.ts';
import { StepBack } from '../city/PlaceScreen.tsx';
import { stoodAt } from '../messages/lastPlace.ts';
import { guardPage, guardTap } from '../player/useDialogFocus.ts';
import { navigate } from '../router.ts';
import type { OpenStep, SubjectApi } from '../subject.ts';
import { Panel } from '../ui/Panel.tsx';
import { useRoadFacts } from './facts.ts';
import { loadOpen } from './loadOpen.ts';
import { Playing } from './Playing.tsx';
import { openedApi } from './replay.ts';

const TO = 'Keeper’s room';

export default function Opened({
  subject,
  api,
  step,
  children,
}: {
  subject: { id: string; openStep: () => Promise<OpenStep> };
  api: SubjectApi;
  step: string;
  /** The ordinary hall. */
  children: ReactNode;
}) {
  const [load, setLoad] = useState<{ open: OpenStep | null } | null>(null);
  useEffect(() => {
    let live = true;
    void loadOpen(supabase, subject).then((open) => live && setLoad({ open }));
    return () => {
      live = false;
    };
  }, [subject]);
  const facts = useRoadFacts();
  const opening = useMemo(() => load?.open?.(step, facts) ?? null, [load, step, facts]);
  // The hall isn't drawn, so nothing else tells a message which step this is (#1555).
  const where = typeof opening === 'string' ? '' : (opening?.where ?? '');
  useEffect(() => stoodAt(where), [where]);
  const [round, setRound] = useState(0);
  const leaving = useRef(false);
  const back = useCallback(() => {
    guardTap();
    if (leaving.current) return;
    leaving.current = true;
    if ((window.history.state as { fromKeeper?: boolean } | null)?.fromKeeper)
      return window.history.back();
    // The address alone (a new tab): the room's own page, with this step found.
    const test = { q: '', subject: subject.id, open: `${subject.id}-${step}` };
    navigate(ADMIN_PATH, { replace: true, state: { keeper: { test } } });
  }, [subject, step]);
  const again = useCallback(() => {
    guardTap();
    setRound((n) => n + 1);
  }, []);
  if (!load) return <p className="place__loading">Opening the doors…</p>;
  if (opening === null) return children;
  if (typeof opening === 'string') return <Shut why={opening} back={back} />;
  return (
    <Playing
      key={round}
      api={api}
      replay={opening}
      place={opening.place}
      guard={openedApi}
      opened
      to={TO}
      line="Opened from the keeper’s room: nothing here is saved."
      back={back}
      again={again}
    />
  );
}

/** A step this account can't use: why, and the way back. */
function Shut({ why, back }: { why: string; back: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    guardPage();
    title.current?.focus();
  }, []);
  return (
    <>
      <StepBack to={TO} onBack={back} />
      <Panel title="Not open on this account" titleRef={title}>
        <p>{why}</p>
      </Panel>
    </>
  );
}
