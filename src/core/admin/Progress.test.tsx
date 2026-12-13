import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ProgressView } from './Progress.tsx';
import type { RoadCount } from './progress.ts';

const step = (id: string, title: string, players: number, stalled: number) => ({
  id,
  title,
  players,
  stalled,
});
const ROADS: RoadCount[] = [
  {
    subject: 'morse',
    steps: [step('a', 'First lamp', 3, 1), step('b', 'Second lamp', 0, 0)],
    finished: step('finished', 'Finished', 2, 0),
  },
  {
    subject: 'arabic',
    steps: [step('c', 'Letters', 0, 0)],
    finished: step('finished', 'Finished', 0, 0),
  },
];

describe('the road numbers', () => {
  it('shows a table per road with only the steps that have players, and finished', () => {
    const html = renderToStaticMarkup(<ProgressView roads={ROADS} />);
    expect(html.match(/<table/g)).toHaveLength(2);
    for (const t of ['Morse road', 'First lamp', 'Finished', 'Stalled']) expect(html).toContain(t);
    expect(html).not.toContain('Second lamp');
    expect(html).toContain('<td>–</td>');
    expect(html).toContain('No players on this road yet.');
  });
  it('shows loading and error states', () => {
    expect(renderToStaticMarkup(<ProgressView roads={null} />)).toContain('role="status"');
    expect(renderToStaticMarkup(<ProgressView roads="error" />)).toContain('role="alert"');
  });
});
