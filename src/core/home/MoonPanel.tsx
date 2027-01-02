// What the telescope shows (§5, #1958): tonight’s real moon, for a `PanelDialog`.
import { Panel } from '../ui/Panel.tsx';
import { litPercent, moonName, moonPhase, nextFullMoon } from './moon.ts';
import { tonight, useMinutely } from './night.ts';
import './moon.css';

const HALF_DAY_MS = 43_200_000;

const midnight = (now: Date) => tonight(now).getTime();

/** The lit part of a disc of radius 50, as the north sees it: a waxing moon is lit on the right. */
function litPath(phase: number): string {
  const waxing = phase <= 0.5 ? phase : 1 - phase;
  // The edge of the shadow is half an ellipse: it bulges right for a crescent, left for a gibbous.
  const edge = Math.abs(50 * Math.cos(2 * Math.PI * waxing)).toFixed(2);
  return `M0-50A50 50 0 0 1 0 50A${edge} 50 0 0 ${waxing < 0.25 ? 0 : 1} 0-50Z`;
}

export function MoonPicture({ phase }: { phase: number }) {
  return (
    <svg className="moon__picture" viewBox="-54 -54 108 108" aria-hidden="true">
      <circle className="moon__dark" r="50" />
      <path
        className="moon__lit"
        d={litPath(phase)}
        transform={phase > 0.5 ? 'scale(-1 1)' : undefined}
      />
      <g className="moon__seas">
        <circle cx="-17" cy="-19" r="12" />
        <circle cx="9" cy="-27" r="7" />
        <circle cx="16" cy="-6" r="10" />
        <circle cx="-22" cy="12" r="8" />
        <circle cx="5" cy="24" r="5" />
      </g>
      <circle className="moon__rim" r="50" />
    </svg>
  );
}

export function MoonPanel() {
  const at = new Date(useMinutely(midnight));
  const phase = moonPhase(at);
  // A night takes the 12 hours each side of its midnight: a full moon in them is tonight’s, and the
  // next is the one after. The date said is that of the evening the panel will call it full.
  const full = nextFullMoon(new Date(at.getTime() + HALF_DAY_MS));
  const evening = new Date(full.getTime() - HALF_DAY_MS);
  return (
    <Panel title="Tonight’s moon" className="moon">
      <MoonPicture phase={phase} />
      <p className="moon__name">{moonName(at)}</p>
      <p>{litPercent(phase)}% lit</p>
      <p>
        Next full moon:{' '}
        {evening.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
      </p>
    </Panel>
  );
}
