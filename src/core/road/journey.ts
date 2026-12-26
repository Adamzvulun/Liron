// What the journey (Journey.tsx, docs/design/journey.md) lists: the chapters in the road's order,
// each full ten of finished ones folded into one on a long road, and the next steps ahead.
import type { RoadChapter, RoadStep } from './road.ts';

export interface JourneyChapter {
  number: number;
  title: string;
  /** Steps done, of all its steps. */
  done: number;
  of: number;
  /** The step you stand on is in it. */
  here: boolean;
  /** What it lists, as places on the road from 0: the steps done, and the one you stand on. */
  list: number[];
}

export interface JourneyTen {
  chapters: JourneyChapter[];
  steps: number;
}

export type JourneyRow = JourneyChapter | JourneyTen;

/** Over this many chapters, the finished tens before yours fold. */
const LONG = 20;
/** How many steps ahead are named. */
const AHEAD = 3;

/** `here` is the first step not done, from 0; -1 on a finished road. */
export function journeyRows(
  steps: readonly RoadStep[],
  chapters: readonly RoadChapter[],
  done: (step: RoadStep) => boolean,
  here: number,
) {
  const found = new Map<number, JourneyChapter>();
  const next: number[] = [];
  let left = 0;
  steps.forEach((step, i) => {
    let c = found.get(step.chapter);
    if (!c) {
      const title = chapters.find((x) => x.number === step.chapter)?.title ?? '';
      c = { number: step.chapter, title, done: 0, of: 0, here: false, list: [] };
      found.set(step.chapter, c);
    }
    c.of++;
    const is = done(step);
    if (is) c.done++;
    if (i === here) c.here = true;
    if (is || i === here) c.list.push(i);
    else if (here >= 0 && i > here) {
      if (next.length < AHEAD) next.push(i);
      else left++;
    }
  });
  const all = [...found.values()];
  const at = all.findIndex((c) => c.here);
  const yours = Math.floor((at < 0 ? all.length - 1 : at) / 10) * 10;
  const rows: JourneyRow[] = [];
  let from = 0;
  if (all.length > LONG)
    for (; from < yours; from += 10) {
      const ten = all.slice(from, from + 10);
      if (ten.some((c) => c.done < c.of)) break;
      rows.push({ chapters: ten, steps: ten.reduce((n, c) => n + c.of, 0) });
    }
  rows.push(...all.slice(from).filter((c) => c.list.length > 0));
  return {
    rows,
    next,
    more: left,
    /** Your chapter's place among all of them, from 1; 0 on a finished road. */
    chapter: at + 1,
    chapters: all.length,
  };
}

/** The rows to open for the step at `index` to show: its chapter, and the ten it is folded into. */
export function rowsHolding(rows: ReturnType<typeof journeyRows>['rows'], index: number) {
  for (const row of rows)
    for (const c of 'chapters' in row ? row.chapters : [row])
      if (c.list.includes(index)) {
        const ten = 'chapters' in row ? [`t${row.chapters[0]?.number}`] : [];
        return [...ten, `c${c.number}`];
      }
  return [];
}
