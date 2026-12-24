import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { nextTab } from '../admin/gate.ts';
import { HallFrame, type HallFrameProps } from './HallFrame.tsx';
import { clearArea, crop, onScreen, signBox, stageWidth, thingStyle, youSpot } from './layout.ts';
import { ShelfStation, StationSign } from './StationSign.tsx';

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
    // The chapter's name is a button with or without a story: a press opens its panel.
    expect(buttons(html())).toContain('Chapter 1');
    expect(buttons(html({ next: { ...step, story: () => 'Once.' } }))).toContain('Chapter 1');
  });
});

describe('a station on the shelf (#1295)', () => {
  const named = (more = {}) =>
    buttons(
      renderToStaticMarkup(
        <ShelfStation {...station('well', more)} spot="well" picture={{}} onLocked={() => {}} />,
      ),
    )[0];

  it('says its second line and where the next step is', () => {
    expect(named()).toBe('The well. About the well');
    expect(named({ next: true })).toBe('The well. About the well, your next step');
    expect(named({ locked: true })).toBe('The well. About the well, not open yet');
  });
});

describe('where the signs stand (#1002)', () => {
  it('follows the picture as it covers the screen', () => {
    // 1280 × 720 is the wide picture's own shape: two thirds of each number in places.json.
    const at = onScreen('court', 'scribe', 1280, 720);
    expect(at.x).toBeCloseTo((308 * 2) / 3);
    expect(at.y).toBeCloseTo((769 * 2) / 3);
    // A tall screen takes the tall picture, its sides cut off.
    expect(onScreen('court', 'scribe', 360, 640).x).toBeCloseTo(180 + (150 / 780 - 0.5) * 360);
  });

  it('cuts a picture only as far as its farthest lamp allows', () => {
    // 4:3: lamp1 of the ground floor, 0.4625 of the picture right of its middle, stays on screen.
    expect(stageWidth(16 / 9, 1024, 768) * 0.4625).toBeLessThanOrEqual(512);
    // A short phone: lamp9, 0.245 of the tall picture above its middle, stays under the switch.
    const height = stageWidth(780 / 1688, 412, 640) / (780 / 1688);
    expect(320 - 0.245 * height).toBeGreaterThanOrEqual(clearArea(412).top - 0.01);
  });

  it('never cuts a wide picture at top or bottom', () => {
    // 2560 × 1080 is wider than the picture: it stops at the screen's height, not its width.
    expect(stageWidth(16 / 9, 2560, 1080)).toBeCloseTo(1920);
    // Narrower than the picture, and any tall screen: it covers.
    expect(stageWidth(16 / 9, 1280, 720)).toBeCloseTo(1280);
    expect(stageWidth(780 / 1688, 412, 839)).toBe(412);
  });

  it('narrows a wide picture’s signs on a low window, so neighbors stay apart', () => {
    expect(signBox('common', 'coffee', 1366, 657).width).toBeCloseTo((657 * 16 * 0.168) / 9);
    expect(signBox('common', 'coffee', 1920, 1080).width).toBe(230);
  });

  it('keeps a sign on the screen', () => {
    // The narrowest screen with signs; a phone has tags.
    const box = signBox('court', 'scribe', 600, 900);
    expect(box.x).toBeGreaterThanOrEqual(5);
    expect(signBox('court', 'well', 600, 900).x + box.width).toBeLessThanOrEqual(595);
  });

  it.each([
    [600, 900],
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

describe('the things as buttons on a phone (#1295)', () => {
  const style = (place: 'court' | 'common', id: string) =>
    thingStyle(place, id) as Record<string, number>;

  it('takes a station’s sides from its thing in the tall picture', () => {
    expect(style('court', 'well')).toEqual({
      '--l': 548 / 780,
      '--t': 903 / 1688,
      '--r': 762 / 780,
      '--b': 1148 / 1688,
    });
  });

  it('takes the area to tap where that differs from the drawing', () => {
    expect(style('court', 'gate')['--l']).toBe(289 / 780);
    expect(style('court', 'fountain')['--l']).toBe(575 / 780);
  });

  it('is only its point where nothing is drawn: the table’s trial', () => {
    const at = style('common', 'trial');
    expect([at['--l'], at['--t']]).toEqual([at['--r'], at['--b']]);
    expect(crop('common', 'trial')).toBeNull();
  });

  it('cuts the shelf’s small picture square around the thing', () => {
    // The echo well: 214 × 245, so the square is the most allowed, 230, around its middle.
    expect(crop('court', 'well')).toEqual({
      size: 780 / 230,
      x: (655 - 115) / 230,
      y: (1025.5 - 115) / 230,
    });
  });

  it('stands your figure where the picture says', () => {
    expect(youSpot('court')).toEqual({ x: 398 / 780, y: 1186 / 1688, tall: 196 / 780 });
  });
});
