import { Button } from '../../../core/ui/Button.tsx';
import { nextRung } from '../lesson/ladder.ts';
import { finalePassed } from '../qso/fortyWinters.ts';
import { SPEEDS, charWpmOf, topSpeed, type MorseProgress } from '../lesson/progress.ts';

/**
 * Your speed, at the Signal Tower (ADR 0003: a subject keeps its own settings). Down to 18 any
 * time, up only to what the ladder has opened; Auto follows the ladder.
 */
export function SpeedDial({
  progress,
  onPick,
}: {
  progress: MorseProgress;
  onPick: (override: number | null) => void;
}) {
  const top = topSpeed(progress);
  const now = charWpmOf(progress);
  const rung = nextRung(progress);
  return (
    <div className="tower__dial" role="group" aria-label="Letter speed in words per minute">
      {SPEEDS.filter((s) => s <= top).map((s) => (
        <Button
          key={s}
          kind="quiet"
          aria-pressed={progress.override !== null && now === s}
          onClick={() => onPick(s)}
        >
          {s}
        </Button>
      ))}
      <Button kind="quiet" aria-pressed={progress.override === null} onClick={() => onPick(null)}>
        Auto
      </Button>
      <span className="tower__dial-note">Letters at {now} wpm</span>
      <span className="tower__dial-note">
        {rung
          ? `Next rung: ${rung} wpm. Copy a run at 90% on two different days (${progress.ladderDays.length} of 2), with your letters and your overall speed both at ${top} wpm. A lowered speed doesn’t count.`
          : finalePassed(progress)
            ? 'You have opened every rung.'
            : 'Faster speeds open after Forty Winters.'}
      </span>
    </div>
  );
}
