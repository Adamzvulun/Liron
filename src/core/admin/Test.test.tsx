import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { subjects } from '../../subjects/index.ts';
import { TestView } from './Test.tsx';
import { findSteps, practiceHref, putAt, unlockAll, type TestSubject } from './test.ts';

const subject = (id: string, hall: string | null = `/${id}-hall`): TestSubject => ({
  id,
  place: id.toUpperCase(),
  hall,
  road: {
    steps: [
      { id: 'a', title: 'First lamp', chapter: 1 },
      { id: 'b', title: 'Second lamp', chapter: 1 },
      { id: 'c', title: 'Third lamp', chapter: 2 },
    ],
    chapters: [
      { number: 1, title: 'Dusk' },
      { number: 2, title: 'Night' },
    ],
    seed: (n) => ({ at: n }),
    levels: { koch: 5, words: 2 },
  },
});
/** The database's answer, shaped as the client's call: awaited, or cut off by a signal. */
const answer = (error: { message: string } | null) => {
  const call = Promise.resolve({ error });
  return Object.assign(call, { abortSignal: () => call });
};
const ROADS = [subject('morse'), subject('arabic')];
const noop = () => {};
const view = (over: Partial<Parameters<typeof TestView>[0]> = {}) =>
  renderToStaticMarkup(
    <TestView
      roads={ROADS}
      at="morse"
      asking={null}
      busy={false}
      said={null}
      failed={null}
      door="koch"
      level="2"
      onAt={noop}
      onAsk={noop}
      onDo={noop}
      onDoor={noop}
      onQ={noop}
      onLevel={noop}
      {...over}
    />,
  );

describe('the Test tab view', () => {
  it('lists steps by chapter with a button each, and the three actions', () => {
    const html = view();
    for (const t of ['Dusk', 'Night', 'First lamp', 'Third lamp', 'Back to the start'])
      expect(html).toContain(t);
    expect(html).toContain('Unlock everything');
    expect(html.match(/>Put me here</g)).toHaveLength(3);
    expect(html).toContain('aria-label="Put me here: Second lamp"');
  });
  it('draws each chapter as a card with a list of steps', () => {
    const html = view();
    expect(html.match(/class="tool__chapter"/g)).toHaveLength(2);
    expect(html.match(/<ol class="tool__steps"/g)).toHaveLength(2);
  });
  it('asks before each action', () => {
    expect(view({ asking: 'morse:1' })).toContain('Put MORSE at “Second lamp”?');
    expect(view({ asking: 'start' })).toContain('back to the very start?');
    expect(view({ asking: 'all' })).toContain('Finish every step of every road?');
    // The first step is asked about as index 0, not mistaken for "no question".
    expect(view({ asking: 'morse:0' })).toContain('Put MORSE at “First lamp”?');
  });
  it('each question says it replaces your own progress, with the safe answer first', () => {
    for (const asking of ['morse:0', 'start', 'all'] as const) {
      const html = view({ asking });
      expect(html).toMatch(/replaces your own saved progress.*can’t be undone/);
      expect(html.match(/aria-describedby="test-ask"/g)).toHaveLength(2);
      expect(html.indexOf('>Keep<')).toBeLessThan(html.indexOf('>Yes, do it<'));
    }
  });
  it('speaks in a status region and shows errors as alerts', () => {
    expect(view({ said: 'Done: you’re at it.' })).toContain('role="status">Done: you’re at it.');
    expect(view({ failed: 'Couldn’t save morse: boom' })).toContain(
      'role="alert">Couldn’t save morse: boom',
    );
  });
  it('links a practice only for a door and level in range', () => {
    expect(view({ level: '2' })).toContain('href="/morse-hall?open=koch&amp;level=2"');
    expect(view({ level: '6' })).not.toContain('?open=');
    expect(view({ level: '6' })).toContain('from 1 to 5');
  });
  it('shows loading, error and an empty list', () => {
    expect(view({ roads: null })).toContain('Loading');
    expect(view({ roads: 'error' })).toContain('role="alert"');
    expect(view({ roads: [] })).toContain('No subject has a road');
  });
});

describe('finding a step (#1554)', () => {
  const ten: TestSubject = {
    ...subject('morse'),
    road: {
      ...subject('morse').road,
      steps: Array.from({ length: 10 }, (_, i) => ({
        id: `s${i}`,
        title: i === 9 ? 'The Keeper’s Last Lamp' : `Lamp ${i + 1}`,
        chapter: 3,
        ...(i === 1 && { kind: 'rank' }),
      })),
    },
  };
  const found = (q: string) => findSteps([ten, subject('arabic')], q).map((f) => f.number);

  it('takes a whole number as that step alone, in any case', () => {
    expect(found('m3.1')).toEqual(['M3.1']);
    expect(found(' M3.10 ')).toEqual(['M3.10']);
  });
  it('else finds the numbers it begins, and titles with all its words, in every story', () => {
    expect(found('m3.')).toHaveLength(10);
    expect(found('LAMP first')).toEqual(['A1.1']);
    expect(found('second')).toEqual(['A1.2']);
    expect(found("keeper's")).toEqual(['M3.10']);
    expect(found('zzzz')).toEqual([]);
  });
  it('shows results by story and chapter with a count, and no Open on a rank', () => {
    const html = view({ roads: [ten, subject('arabic')], q: 'lamp' });
    expect(html).toContain('13 steps found.');
    expect(html).toContain('MORSE · 3.');
    expect(html).toContain('ARABIC · 1. Dusk');
    expect(html.match(/>Open</g)).toHaveLength(12);
    expect(html).toContain('Given in the hall');
    expect(view({ q: 'zzzz' })).toContain('No step found.');
  });
});

describe('practiceHref', () => {
  const s = subject('morse');
  it('refuses a level out of range, not whole, a door without levels, and a subject without a hall', () => {
    expect(practiceHref(s, 'koch', 5)).toBe('/morse-hall?open=koch&level=5');
    for (const [door, level] of [
      ['koch', 0],
      ['koch', 6],
      ['koch', 1.5],
      ['koch', NaN],
      ['sending', 1],
      ['toString', 1],
    ] as const)
      expect(practiceHref(s, door, level)).toBeNull();
    expect(practiceHref(subject('x', null), 'koch', 1)).toBeNull();
  });
});

describe('saving', () => {
  it('writes the seed with a subject and a state only: no player', async () => {
    const rpc = vi.fn(() => answer(null));
    await putAt({ rpc } as never, subject('morse'), 2);
    expect(rpc).toHaveBeenCalledWith('save_subject_state', {
      p_subject: 'morse',
      p_state: { at: 2 },
    });
  });
  it('unlocks every road to its last step, and says which one failed', async () => {
    const rpc = vi.fn(() => answer(null));
    await unlockAll({ rpc } as never, ROADS);
    expect(
      (rpc.mock.calls as unknown as [string, Record<string, unknown>][]).map((c) => [
        c[1].p_subject,
        c[1].p_state,
      ]),
    ).toEqual([
      ['morse', { at: 3 }],
      ['arabic', { at: 3 }],
    ]);
    const bad = vi
      .fn()
      .mockReturnValueOnce(answer(null))
      .mockReturnValueOnce(answer({ message: 'boom' }));
    await expect(unlockAll({ rpc: bad } as never, ROADS)).rejects.toThrow(
      'Saved morse; Couldn’t save arabic: boom',
    );
    // Nothing saved before the failure: no "Saved" prefix.
    const first = vi.fn(() => answer({ message: 'boom' }));
    await expect(unlockAll({ rpc: first } as never, ROADS)).rejects.toThrow(
      /^Couldn’t save morse: boom$/,
    );
  });
});

describe('the doors under “Open a door” (#1415)', () => {
  it('shows the hall’s name for every door of every road, never the id', async () => {
    for (const s of subjects) {
      const road = await s.testRoad?.();
      if (!road) continue;
      const html = view({ roads: [{ id: s.id, place: s.id, hall: '/hall', road }], at: s.id });
      for (const door of Object.keys(road.levels)) {
        const name = road.doorNames?.[door];
        expect(name, `${s.id}: ${door}`).toBeTruthy();
        expect(html).toContain(`<option value="${door}"`);
        expect(html).not.toContain(`>${door}</option>`);
      }
    }
  });
});
