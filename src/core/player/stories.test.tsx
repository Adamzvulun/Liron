import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../auth/db.ts';
import { OrNothingYet } from '../fellowship/Arena.tsx';
import { offersCheck } from '../milestone/milestone.ts';
import { memoryStore } from '../progress/store.ts';
import { supabaseStore } from '../progress/supabaseStore.ts';
import type { RoadAnswer } from '../road/road.ts';
import type { SubjectInfo } from '../subject.ts';
import { loadCompass } from './compass.ts';
import { firstPageDue } from './firstPage.ts';
import { QuestTracker } from './Hud.tsx';
import { createPlayer } from './player.ts';
import { questRows } from './quests.ts';
import { StoriesGroup } from './Settings.tsx';
import { storiesOn } from './stories.ts';

vi.mock('../errorReport.ts', () => ({ reportError: vi.fn() }));

const story = (id: string, place: string): SubjectInfo => ({
  id,
  place,
  tagline: 't',
  guildColor: 'red',
  building: 'tower',
  quest: { text: `Practice ${id}` },
  road: async () =>
    ({
      questline: 'The Tale',
      steps: 10,
      chapters: 1,
      position: null,
      now: { kind: 'meanwhile', door: 'listen', line: `${id} line`, why: 'station' },
    }) as RoadAnswer,
});
// A third subject: nothing names it, so what works for it works for the next one.
const [a, b, c] = [story('morse', 'Signal Tower'), story('arabic', 'Inn'), story('new', 'Mill')];
const three = [a, b, c];

const switches = (off: readonly string[] | undefined) =>
  renderToStaticMarkup(
    <StoriesGroup stories={three} off={off} onSubjectChange={async () => true} />,
  ).match(/<input[^>]*>/g) ?? [];

describe('Your stories (#1487)', () => {
  it('gives every subject a switch, and a new one is on by itself', () => {
    expect(storiesOn(three, ['morse'])).toEqual([b, c]);
    const inputs = switches(['morse']);
    expect(inputs.map((i) => i.includes('checked=""'))).toEqual([false, true, true]);
    expect(inputs.join()).not.toContain('aria-disabled');
  });

  it('keeps the last one on, saying why, and draws none before the profile is read', () => {
    expect(switches(undefined)).toEqual([]);
    const html = renderToStaticMarkup(
      <StoriesGroup stories={three} off={['morse', 'arabic']} onSubjectChange={async () => true} />,
    );
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(1);
    expect(html).toContain('At least one story stays on.');
  });

  it('puts the roads of the stories that are on first, in the order among themselves', async () => {
    const lines = await loadCompass(
      three,
      { loadState: async () => null, due: async () => 0, practiced: async () => ['morse'] },
      { today: '2026-12-25', contracts: [] },
      [b, c],
    );
    expect(lines.map((l) => l.subject)).toEqual(['arabic', 'new', 'morse']);
  });

  const contracts = {
    day: '2026-12-25',
    gold: 0,
    paidNow: [],
    contracts: [
      { id: 'p', subject: 'morse', text: 'paid', target: 1, gold: 5, progress: 1, paid: true },
      { id: 'u', subject: 'morse', text: 'unpaid', target: 1, gold: 5, progress: 0, paid: false },
    ],
  };

  it('lists nothing of an off story, except what was already paid, with its name', () => {
    const rows = questRows(three, 15, undefined, contracts, true, [b, c]);
    expect(rows.map((r) => r.giver)).toEqual([
      'Inn',
      'Mill',
      'Daily goal',
      'Signal Tower contract',
    ]);
    expect(rows.at(-1)?.text).toBe('paid');
  });

  it('ends the quests list with the way to the switches', () => {
    const today = { minutes: 0, goalMinutes: 15, goalReached: false, streak: 0, shieldedDays: 0 };
    const html = renderToStaticMarkup(
      <QuestTracker
        today={today as Parameters<typeof QuestTracker>[0]['today']}
        subjects={three}
        on={[b]}
        full
      />,
    );
    expect(html).toMatch(/href="\/settings#stories"[^>]*>Choose your stories<\/a><\/section>$/);
    expect(html).not.toContain('Practice morse');
  });

  it('keeps the first page shut for a player with no steps and an off story, on any device', () => {
    const fresh = [{ started: false }];
    expect(firstPageDue(false, [], fresh)).toBe(true);
    expect(firstPageDue(false, ['morse'], fresh)).toBe(false);
    expect(firstPageDue(false, undefined, fresh)).toBe(false);
  });

  it('offers the milestone check only with a road that is on to ask about', () => {
    expect(offersCheck(true, [{ started: false }])).toBe(false);
    expect(offersCheck(true, [{ started: true }])).toBe(true);
  });

  it('sends nobody from an empty Arena to a hall whose story is off', () => {
    for (const canPlay of [true, false]) {
      const html = renderToStaticMarkup(
        <OrNothingYet challenges={0} friends={1} canPlay={canPlay} off="Signal Tower" />,
      );
      expect(html).toContain('href="/settings#stories"');
      expect(html).not.toContain('href="/signal-tower');
    }
  });
});

describe('saving the choice (#1487)', () => {
  afterEach(() => vi.useRealTimers());

  async function playing(store = memoryStore()) {
    const player = createPlayer(store);
    await player.load();
    return { store, player, off: () => player.getSnapshot().profile?.subjectsOff };
  }

  it('reads it with the profile and saves it through set_subject', async () => {
    const calls: unknown[] = [];
    let columns = '';
    const client = {
      from: () => {
        const q = {
          select: (s: string) => ((columns ||= s), q),
          maybeSingle: async () => ({ data: { subjects_off: ['morse'] }, error: null }),
          returns: async () => ({ data: [], error: null }),
        };
        return q;
      },
      rpc: async (...args: unknown[]) => (calls.push(args), { data: ['arabic'], error: null }),
    } as unknown as Db;
    const store = supabaseStore(client);
    expect((await store.profile()).subjectsOff).toEqual(['morse']);
    expect(columns).toContain('subjects_off');
    expect(await store.setSubject('arabic', false)).toEqual(['arabic']);
    expect(calls).toEqual([['set_subject', { p_subject: 'arabic', p_on: false }]]);
  });

  it('takes the list the server answers, then reads the contracts again', async () => {
    const store = memoryStore();
    const read = vi.spyOn(store, 'todaysContracts');
    const { player, off } = await playing(store);
    expect(await player.setSubject('morse', false)).toBe(true);
    expect(off()).toEqual(['morse']);
    expect(read).toHaveBeenCalledOnce();
  });

  it('leaves the old choice when refused, showing what the server holds', async () => {
    const store = memoryStore();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { player, off } = await playing(store);
    // Another device switched the other one off meanwhile.
    await store.setSubject('morse', false);
    store.setSubject = () => Promise.reject(new Error('at least one story stays on'));
    expect(await player.setSubject('arabic', false)).toBe(false);
    expect(off()).toEqual(['morse']);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('gives up after 10 s without an answer, and still takes one that comes late', async () => {
    const store = memoryStore();
    let answer: (off: string[]) => void = () => {};
    store.setSubject = () => new Promise((done) => (answer = done));
    const { player, off } = await playing(store);
    vi.useFakeTimers();
    const said = player.setSubject('morse', false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await said).toBe(false);
    expect(off()).toEqual([]);
    answer(['morse']);
    await vi.advanceTimersByTimeAsync(0);
    expect(off()).toEqual(['morse']);
  });
});
