import { walk, type RoadContext, type RoadRules, type RoadStep } from '../road/road.ts';
import { ARABIC_ROAD, arabicRules } from '../../subjects/arabic/road.ts';
import { parseProgress as parseArabic } from '../../subjects/arabic/progress.ts';
import { MORSE_ROAD, morseRules } from '../../subjects/morse/road.ts';
import { parseProgress as parseMorse } from '../../subjects/morse/lesson/progress.ts';

/** One row of admin_progress(): no id, no name. */
export type ProgressRow = { subject_id: string; state: unknown; last_day: string | null };
export type StepCount = { id: string; title: string; players: number; stalled: number };
export type RoadCount = { subject: string; steps: StepCount[]; finished: StepCount };

const STALL_DAYS = 7;
// Only `position` is read, and it depends on what is done, never on the day or the partner.
const CTX: RoadContext = { today: '', partner: 'ready', licensee: true, due: 0 };

/** The server cuts the station to `set`; the parser wants the three fields (see stationOf). */
const restoreRadio = (state: unknown): unknown => {
  const s = state as { radio?: { set?: unknown } } | null;
  if (!s?.radio?.set) return state;
  return { ...s, radio: { ...s.radio, call: 'X', name: 'X', qth: 'X' } };
};

type Road = { subject: string; steps: readonly RoadStep[]; position: (state: unknown) => number };
const road = <P>(
  subject: string,
  steps: readonly RoadStep[],
  parse: (s: unknown) => P,
  rules: RoadRules<P>,
): Road => ({
  subject,
  steps,
  position: (state) => walk(steps, parse(state), rules, CTX).position,
});
const ROADS: Road[] = [
  road('morse', MORSE_ROAD, (s) => parseMorse(restoreRadio(s)), morseRules),
  road('arabic', ARABIC_ROAD, parseArabic, arabicRules),
];

/** Players and stalled players (road last saved more than 7 UTC days before `today`) per step. */
export function countRoads(rows: readonly ProgressRow[], today: string): RoadCount[] {
  const limit = new Date(Date.parse(today) - STALL_DAYS * 86_400_000).toISOString().slice(0, 10);
  return ROADS.map((r) => {
    const steps = r.steps.map((s) => ({ id: s.id, title: s.title, players: 0, stalled: 0 }));
    const finished: StepCount = { id: 'finished', title: 'Finished', players: 0, stalled: 0 };
    for (const row of rows) {
      if (row.subject_id !== r.subject) continue;
      const at = r.position(row.state);
      const c = at < 0 ? finished : steps[at];
      if (!c) continue;
      c.players++;
      // A finished player has nowhere to be stuck.
      if (at >= 0 && (!row.last_day || row.last_day < limit)) c.stalled++;
    }
    return { subject: r.subject, steps, finished };
  });
}

/** Where one player stands on each road: the step's title, 'Finished', or null when never started. */
export function playerRoads(
  rows: readonly ProgressRow[],
): { subject: string; step: string | null }[] {
  return ROADS.map((r) => {
    const row = rows.find((x) => x.subject_id === r.subject);
    if (!row) return { subject: r.subject, step: null };
    const at = r.position(row.state);
    return { subject: r.subject, step: at < 0 ? 'Finished' : (r.steps[at]?.title ?? null) };
  });
}
