export type Dated = { at: string };

const dayOf = (at: string) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/** Entries in the order given, split into runs of the same local day. */
export function groupByDay<T extends Dated>(
  entries: T[],
): { day: string; at: string; entries: T[] }[] {
  const days: { day: string; at: string; entries: T[] }[] = [];
  for (const e of entries) {
    const day = dayOf(e.at);
    const last = days[days.length - 1];
    if (last?.day === day) last.entries.push(e);
    else days.push({ day, at: e.at, entries: [e] });
  }
  return days;
}
