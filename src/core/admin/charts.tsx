import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { dateTicks, dayAt, stepDay, readOut, shortDay, type Day } from './chart-math.ts';

const W = 320;
const H = 140;
const L = 40; // room left for the value axis
const B = 20; // room below for the dates
const T = 8;
const PW = W - L - 4;
const PH = H - T - B;

type Props = {
  title: string;
  days: Day[];
  kind: 'area' | 'bars';
  /** Words for a value: 12 players, 82 minutes. */
  fmt: (n: number) => string;
  /** Column heading of the hidden table. */
  column: string;
  /** Whose days these are, before “days” in the label; '' for a player's own. */
  zone?: string;
};

/** Hand-written SVG chart (ADR 0067): date ticks, a 0 and max axis, a tap, hover or arrow key
 *  reads a day, and a hidden table carries the numbers. Colors come from the game's tokens. */
export function Chart({ title, days, kind, fmt, column, zone = 'UTC ' }: Props) {
  const n = days.length;
  const [picked, setPicked] = useState<number | null>(null);
  if (n === 0) return null;
  const sel = Math.min(picked ?? n - 1, n - 1);
  const max = Math.max(0, ...days.map((d) => d.value));
  const scale = max || 1; // an all-zero series has no height to divide by
  const band = PW / n;
  const cx = (i: number) => L + band * (i + 0.5);
  const y = (v: number) => T + PH - (v / scale) * PH;
  const label = `${title}, last ${n} ${zone}${n === 1 ? 'day' : 'days'}: most ${fmt(max)}, latest ${fmt((days[n - 1] as Day).value)}.`;
  const pts = days.map((d, i) => `${cx(i)},${y(d.value)}`);
  const at = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    // The svg is drawn W wide; the box may be scaled, so work in its own units.
    setPicked(dayAt(((e.clientX - r.left) / r.width) * W - L, PW, n));
  };
  const key = (e: KeyboardEvent) => {
    const next = stepDay(e.key, sel, n);
    if (next === null) return;
    setPicked(next);
    e.preventDefault();
  };
  const chosen = days[sel] as Day;
  return (
    <figure className="admin-chart">
      <figcaption>
        <span>{title}</span>
        <strong aria-hidden="true">{readOut(chosen, fmt)}</strong>
      </figcaption>
      <div
        className="admin-chart__plot"
        tabIndex={0}
        role="group"
        aria-label={`${title}: arrow keys read a day`}
        onPointerDown={at}
        onPointerMove={at}
        onKeyDown={key}
      >
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
          <line x1={L} y1={y(0)} x2={W - 4} y2={y(0)} className="admin-chart__axis" />
          <text x={L - 4} y={y(0) + 3} textAnchor="end">
            0
          </text>
          <text x={L - 4} y={y(max) + 3} textAnchor="end">
            {max}
          </text>
          {kind === 'area' ? (
            <>
              <polygon
                className="admin-chart__area"
                points={`${cx(0)},${y(0)} ${pts.join(' ')} ${cx(n - 1)},${y(0)}`}
              />
              <polyline className="admin-chart__line" points={pts.join(' ')} />
            </>
          ) : (
            days.map((d, i) => (
              <rect
                key={d.day}
                className="admin-chart__bar"
                x={cx(i) - band * 0.4}
                width={band * 0.8}
                y={y(d.value)}
                height={y(0) - y(d.value)}
              />
            ))
          )}
          <line x1={cx(sel)} y1={T} x2={cx(sel)} y2={y(0)} className="admin-chart__pick" />
          <circle cx={cx(sel)} cy={y(chosen.value)} r={4} className="admin-chart__dot" />
          {dateTicks(n).map((i) => (
            <text
              key={i}
              x={cx(i)}
              y={H - 5}
              textAnchor={i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle'}
            >
              {shortDay((days[i] as Day).day)}
            </text>
          ))}
        </svg>
      </div>
      <p className="admin-chart__hint" role="status">
        <span className="visually-hidden">{readOut(chosen, fmt)}. </span>
        Tap a day to read it
      </p>
      {/* The box is hidden, not the table: a table won’t shrink to it, and drags the panel. */}
      <div className="visually-hidden">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">{column}</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.day}>
                <th scope="row">{d.day}</th>
                <td>{d.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

/** A tiny line of counts, oldest first; the numbers are read out in its label. */
export function Spark({ counts }: { counts: number[] }) {
  const n = counts.length;
  if (n < 2) return null;
  const max = Math.max(1, ...counts);
  const pts = counts.map((v, i) => `${(i / (n - 1)) * 100},${22 - (v / max) * 20}`).join(' ');
  return (
    <svg
      viewBox="0 0 100 24"
      className="admin-spark"
      role="img"
      aria-label={`Last ${n} days, oldest first: ${counts.join(', ')}.`}
    >
      <polyline points={pts} />
    </svg>
  );
}
