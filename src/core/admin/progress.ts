import type { RoadContext } from '../road/road.ts';
import type { SubjectInfo } from '../subject.ts';

/** One row of admin_progress(): no id, no name. */
export type ProgressRow = { subject_id: string; state: unknown; last_day: string | null };
export type StepCount = { id: string; title: string; players: number; stalled: number };
/** Steps that have players, in road order, and the players who finished. */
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

/** Players and stalled players (road last saved more than 7 UTC days before `today`) per step of each subject's road. */
export async function countRoads(
  rows: readonly ProgressRow[],
  today: string,
  list: readonly Pick<SubjectInfo, 'id' | 'road'>[],
): Promise<RoadCount[]> {
  const limit = new Date(Date.parse(today) - STALL_DAYS * 86_400_000).toISOString().slice(0, 10);
  const counts = list.map(async ({ id, road }) => {
    const at = new Map<number, StepCount>();
    const finished: StepCount = { id: 'finished', title: 'Finished', players: 0, stalled: 0 };
    if (road)
      for (const row of rows) {
        if (row.subject_id !== id) continue;
        const p = (await road(id === 'morse' ? restoreRadio(row.state) : row.state, CTX)).position;
        let c = finished;
        if (p) {
          c = at.get(p.index) ?? { id: p.step.id, title: p.step.title, players: 0, stalled: 0 };
          at.set(p.index, c);
        }
        c.players++;
        // A finished player has nowhere to be stuck.
        if (p && (!row.last_day || row.last_day < limit)) c.stalled++;
      }
    const steps = [...at].sort(([a], [b]) => a - b).map(([, c]) => c);
    return { subject: id, steps, finished };
  });
  return Promise.all(counts);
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
