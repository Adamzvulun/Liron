import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QuestTracker } from './Hud.tsx';

const today = { day: '2026-11-02', minutes: 5, goalMinutes: 15, streak: 0, shieldedDays: 0 };

/** The daily goal’s line, as the board or the square draws it. */
const line = (full: boolean, chests: boolean) => {
  const html = renderToStaticMarkup(
    <QuestTracker today={today as never} subjects={[]} full={full} chests={chests} />,
  );
  return /<(a|div|span) [^>]*hud__quest[ "][\s\S]*?<\/\1>/.exec(html)?.[0] ?? '';
};

describe('a board line about the board’s chests (#1414)', () => {
  it('leads to the chests while one shows', () => {
    expect(line(true, true)).toContain('href="#chests"');
  });

  it('is nothing to press with no chest', () => {
    expect(line(true, false)).toMatch(/^<div /);
  });
});
