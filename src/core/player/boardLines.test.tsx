import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cityErrands } from './compass.ts';
import { QuestTracker } from './Hud.tsx';

const today = { day: '2026-11-02', minutes: 5, goalMinutes: 15, streak: 0, shieldedDays: 0 };

/** The list as the board (`full`) or the square draws it, with one chest waiting. */
const list = (full: boolean) =>
  renderToStaticMarkup(
    <QuestTracker
      today={today as never}
      subjects={[]}
      compass={cityErrands({ chests: 1 })}
      full={full}
    />,
  );

describe('the board’s own lines (#1414)', () => {
  it('leads from the chests line to the chests on the board, and to the board from the square', () => {
    expect(list(true)).toContain('href="#chests"');
    expect(list(false)).toContain('href="/notice-board"');
    expect(list(false)).not.toContain('href="#chests"');
  });

  it('draws “Daily goal” as words: its chest is paid by itself', () => {
    expect(list(true)).toMatch(/<div class="hud__quest"[^>]*><span[^>]*>Daily goal</);
  });
});
