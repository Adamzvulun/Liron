import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { nextTab } from '../admin/gate.ts';
import { HallFrame, type HallFrameProps } from './HallFrame.tsx';
import { onScreen, signBox } from './layout.ts';
import { StationSign } from './StationSign.tsx';

const station = (id: string, more = {}) => ({
  id,
  title: `The ${id}`,
  note: `About the ${id}`,
  icon: null,
  onOpen: () => {},
  ...more,
});

const step = {
  room: 'inside',
  icon: null,
  chapter: 'Chapter 1',
  line: 'Say hello.',
  onGo: () => {},
};

const hall: HallFrameProps = {
  color: 'var(--red)',
  room: 'yard',
  onRoom: () => {},
  rooms: [
    {
      id: 'yard',
      name: 'Courtyard',
      place: 'court',
      stations: [
        station('scribe', { next: true }),
        station('well', { locked: true, note: 'Opens at step 25' }),
      ],
    },
    { id: 'inside', name: 'Common room', place: 'court', stations: [station('slate')] },
  ],
  rank: { name: 'Stranger', panel: 'Next: Guest' },
  next: step,
};

const html = (more: Partial<HallFrameProps> = {}) =>
  renderToStaticMarkup(<HallFrame {...hall} {...more} />);

const tab = (page: string, name: string) =>
  page.match(new RegExp(`<button[^>]*role="tab"[^>]*>${name}.*?</button>`))?.[0] ?? '';

/** Every button's words as a screen reader takes them: its text, hidden or not. */
const buttons = (page: string) =>
  [...page.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) =>
    (m[1] ?? '').replace(/<[^>]+>/g, ''),
  );

describe('the hall’s frame (#1002)', () => {
  it('marks the chosen room, and shows only its stations', () => {
    const page = html();
    expect(tab(page, 'Courtyard')).toContain('aria-selected="true"');
    expect(tab(page, 'Common room')).toContain('aria-selected="false"');
    expect(tab(page, 'Common room')).toContain('tabindex="-1"');
    expect(page).toContain('The scribe');
    expect(page).not.toContain('The slate');
  });

  it('puts the dot, with its words, on the other room that has the next step', () => {
    expect(tab(html(), 'Common room')).toContain('your next step is here');
    expect(tab(html(), 'Courtyard')).not.toContain('your next step');
    // In the room with the step there is nothing to point to.
    expect(html({ room: 'inside' })).not.toContain('your next step');
  });

  it('keeps the second line in a sign’s name, whatever the screen shows', () => {
    expect(buttons(html())).toContain('The scribe. About the scribe, your next step');
    expect(buttons(html({ room: 'inside' }))).toContain('The slate. About the slate');
  });

  it('gives a locked sign a padlock, and a press shows why instead of opening it', () => {
    expect(buttons(html())).toContain('The well. Opens at step 25, not open yet');
    const open = vi.fn();
    const why = vi.fn();
    const sign = { ...station('well'), locked: true, next: true, onOpen: open, onLocked: why };
    StationSign(sign).props.onClick();
    expect(why).toHaveBeenCalledOnce();
    expect(open).not.toHaveBeenCalled();
    const drawn = renderToStaticMarkup(<StationSign {...sign} />);
    expect(drawn).toContain('<rect');
    expect(drawn).not.toContain('your next step');
  });

  it('leaves the browser its chords with an arrow', () => {
    expect(nextTab({ key: 'ArrowLeft' }, 0, 2)).toBe(1);
    for (const chord of ['altKey', 'ctrlKey', 'metaKey'])
      expect(nextTab({ key: 'ArrowLeft', [chord]: true }, 0, 2), chord).toBeNull();
  });

  it('says the next step, with Go only when there is somewhere to go', () => {
    expect(buttons(html())).toContain('Go');
    expect(buttons(html({ next: { ...step, onGo: undefined } }))).not.toContain('Go');
    expect(html({ next: undefined })).not.toContain('hall-next');
    // The chapter's name is a button only with a story behind it.
    expect(buttons(html())).not.toContain('Chapter 1');
    expect(buttons(html({ next: { ...step, story: 'Once.' } }))).toContain('Chapter 1');
  });
});

describe('where the signs stand (#1002)', () => {
  it('follows the picture as it covers the screen', () => {
    // 1280 × 720 is the wide picture's own shape: two thirds of each number in places.json.
    const at = onScreen('court', 'scribe', 1280, 720);
    expect(at.x).toBeCloseTo((395 * 2) / 3);
    expect(at.y).toBeCloseTo((769 * 2) / 3);
    // A tall screen takes the tall picture, its sides cut off.
    expect(onScreen('court', 'scribe', 360, 640).x).toBeCloseTo(180 + (182 / 780 - 0.5) * 360);
  });

  it('keeps a sign on the screen', () => {
    const box = signBox('court', 'scribe', 360, 640);
    expect(box.x).toBeGreaterThanOrEqual(5);
    expect(signBox('court', 'well', 360, 640).x + box.width).toBeLessThanOrEqual(355);
  });

  it.each([
    [320, 640],
    [360, 640],
    [412, 839],
    [1280, 720],
  ])('has the courtyard’s signs apart at %i × %i', (w, h) => {
    const boxes = ['scribe', 'slate', 'fountain', 'well'].map((s) => signBox('court', s, w, h));
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1))
        expect(
          a.x < b.x + b.width &&
            b.x < a.x + a.width &&
            a.y < b.y + b.height &&
            b.y < a.y + a.height,
        ).toBe(false);
  });

  it('says which place lacks a station', () => {
    expect(() => signBox('court', 'kiln', 360, 640)).toThrow('no "kiln" in court');
  });
});
