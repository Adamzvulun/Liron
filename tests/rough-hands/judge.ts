// Whether a second press that nobody meant did harm (#1449). Kept pure, for judge.test.ts.
// When in doubt it is no alarm: a false one costs more than a miss.

/** A click that reached the page, on a button or a link. */
export interface Press {
  /** The same for as long as the element lives. */
  node: string;
  name: string;
  /** Its tag, and where a link leads: a button and a link may wear the same name. */
  what: string;
  /** The address it was pressed at. */
  url: string;
}

export function judge(first: Press, next: Press): 'same' | 'other' | 'unsure' {
  const moved = first.url !== next.url;
  if (first.node === next.node) {
    if (first.name === next.name) return 'same';
    // Pause and Resume are one button, and so may be two jobs that share one: not for a machine.
    return moved ? 'other' : 'unsure';
  }
  // Drawn again, the same button on the same screen.
  return first.name === next.name && first.what === next.what && !moved ? 'same' : 'other';
}

/** A request without what differs between two goes at the same thing: ids and times. */
export const shape = (method: string, path: string, body: string) =>
  `${method} ${path} ${body}`
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, 'ID')
    .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z?/g, 'TIME');

/**
 * What the rough go sent more often than one plain press did, and more than once. Reads that go by
 * POST are asked by the plain press too, so they cancel out.
 */
export function sentTwice(rough: string[], plain: string[]): string[] {
  const count = (list: string[], one: string) => list.filter((s) => s === one).length;
  return [...new Set(rough)].filter((s) => count(rough, s) > Math.max(1, count(plain, s)));
}
