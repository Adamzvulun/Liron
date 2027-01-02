import { useCallback, useEffect, useMemo, useState } from 'react';
import { StepBack } from '../city/PlaceScreen.tsx';
import { StationPicture } from '../places/StationPicture.tsx';
import type { PlaceId } from '../places/pictures.ts';
import { guardPage } from '../player/useDialogFocus.ts';
import { LeaveRound } from '../ui/LeaveRound.tsx';
import { staysInRound } from '../ui/leaveRound.ts';
import type { SubjectApi } from '../subject.ts';
import { focusStation } from '../ui/screenFocus.ts';
import { PlayingAgainContext, type replayApi, type Replay } from './replay.ts';
import './road.css';

/** A step played off the road: the lesson on its guard, under the line that says so. */
export function Playing({
  api,
  replay,
  place,
  guard,
  opened = false,
  first,
  to,
  line,
  back,
  again,
}: {
  api: SubjectApi;
  replay: Replay;
  place?: PlaceId;
  guard: typeof replayApi;
  /** The keeper's Open (#1554). */
  opened?: boolean;
  /** A step never done (#1548): nothing here is “again”. */
  first?: boolean;
  /** The way back's name. */
  to: string;
  line: string;
  back: () => void;
  again: () => void;
}) {
  // Both fixed as it opens: a lesson reads its api once.
  const [guarded] = useState(() => guard(api, replay.state));
  const [lesson] = useState(() => replay.render);
  const value = useMemo(() => ({ back, again, opened, first }), [back, again, opened, first]);
  const stepBack = useCallback(() => {
    if (!staysInRound()) back();
  }, [back]);
  useEffect(() => {
    // A key that opened this, held or doubled, takes nothing in it.
    guardPage();
    return focusStation();
  }, []);
  return (
    <>
      {place && <StationPicture place={place} />}
      <StepBack to={to} onBack={stepBack} />
      {/* A replay drops its minutes and answers when left (#1416); the keeper's copy saves nothing. */}
      {!opened && <LeaveRound />}
      {/* The keeper's copy claims no XP (road.css). No box round the lesson: send.css sizes
          main’s own child. */}
      <p className={opened ? 'playing-again playing-opened' : 'playing-again'}>{line}</p>
      <PlayingAgainContext value={value}>{lesson(guarded)}</PlayingAgainContext>
    </>
  );
}
