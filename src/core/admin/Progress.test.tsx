import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PlayerRoads, ProgressView } from './Progress.tsx';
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
    expect(html).toContain('<td role="cell">–</td>');
    expect(html).toContain('No players on this road yet.');
  });
  it('shows loading and error states', () => {
    expect(renderToStaticMarkup(<ProgressView roads={null} />)).toContain('role="status"');
    expect(renderToStaticMarkup(<ProgressView roads="error" />)).toContain('role="alert"');
  });
});

describe('a player’s road bars', () => {
  const bars = (r: Parameters<typeof PlayerRoads>[0]['roads']) =>
    renderToStaticMarkup(<PlayerRoads roads={r} />);
  it('draws a bar with the share done, and the step now', () => {
    const html = bars([{ subject: 'morse', step: 'Second lamp', done: 1, total: 4 }]);
    expect(html).toContain('<progress');
    expect(html).toContain('value="1"');
    expect(html).toContain('max="4"');
    expect(html).toContain('25%');
    expect(html).toContain('1 of 4 steps done · now: Second lamp');
  });
  it('never rounds an unfinished road up to 100%, and links the bar to its step line', () => {
    const html = bars([{ subject: 'morse', step: 'Last', done: 199, total: 200 }]);
    expect(html).toContain('99%');
    expect(html).not.toContain('100%');
    expect(html).toContain('aria-describedby="road-step-morse"');
    expect(html).toContain('id="road-step-morse"');
  });
  it('shows 29 of 100 as 29%, not a float-rounded 28%', () => {
    expect(bars([{ subject: 'morse', step: 'Mid', done: 29, total: 100 }])).toContain('29%');
  });
  it('shows a finished road as Done and a road never started as empty', () => {
    const done = bars([{ subject: 'morse', step: 'Finished', done: 4, total: 4 }]);
    expect(done).toContain('Done');
    expect(done).toContain('All 4 steps done');
    const none = bars([{ subject: 'arabic', step: null, done: 0, total: 0 }]);
    expect(none).toContain('Not started');
    expect(none).toContain('value="0"');
    expect(none).toContain('max="1"');
    expect(none).toContain('0%');
  });
});
