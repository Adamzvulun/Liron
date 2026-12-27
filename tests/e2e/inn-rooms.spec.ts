import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test, fadesDone, pastDoubleTap } from './fixtures.ts';
import {
  deckWord,
  GREETINGS,
  lessonWord,
  pathWord,
  signedIn,
  type ContentRow,
  type Extras,
} from './fake-supabase.ts';
import { ARABIC_ROAD, ARABIC_ROAD_CHAPTERS, arabicSeed } from '../../src/subjects/arabic/road.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };
import finale from '../../content/arabic/finale.json' with { type: 'json' };
import questline from '../../content/arabic/questline.json' with { type: 'json' };

// The Caravanserai in two rooms (#1008, ADR 0070): the Courtyard and the Common room, a sign on
// each station, the next step in one bar, the rank and the story behind a press.

const COURT = 'Courtyard';
const COMMON = 'Common room';
type Room = typeof COURT | typeof COMMON;

const LESSON_ROWS = ['بيت', 'تين', 'أنا', 'بنت', 'نبي', 'يابا', 'بنّ', 'تبن', 'باب', 'بابا'].map(
  (arabic, i) => lessonWord(i + 1, arabic, `word ${i + 1}`),
);
const ARABIC = ['نعم', 'لا', 'شكرا', 'عفوا', 'آسف', 'مرحبا', 'صباح', 'أهلا'];
const WORD_ROWS = (pack.items[0]?.data.words ?? []).slice(0, 8).map((w, i) => ({
  ...deckWord(i + 1, ARABIC[i] ?? 'كلمة', w.gloss),
  item_id: w.deck,
}));
const ECHO_ROWS = ['حسك', 'حشك', 'حسن', 'حكم', 'حشم', 'هسك', 'هشك', 'هسن', 'هكم', 'هشم'].map(
  (arabic, i) => {
    const row = pathWord(i + 1, arabic, `word ${i + 1}`);
    return { ...row, data: { ...row.data, pronunciation: i < 5 ? 'ɧask' : 'hask' } };
  },
);

/** Lesson 1's letters met: the next step is the greetings, in the Common room. */
const AT_DOOR = {
  lesson: 1,
  streak: 0,
  done: false,
  sessions: 1,
  met: [
    'letter:alef',
    'letter:beh',
    'letter:teh',
    'letter:noon',
    'letter:yeh',
    'mark:fatha',
    'mark:kasra',
    'mark:damma',
  ],
};
/** Nothing met yet: the next step is the scribe's table, in the Courtyard. */
const NOT_MET = { lesson: 4, met: [] };
const GUEST = { lesson: 8, done: true, guest: true, ranks: ['guest'] };

/** A player standing at this step of the road, every step before it done. */
const atStep = (id: string) => {
  const n = ARABIC_ROAD.findIndex((s) => s.id === id);
  if (n < 0) throw new Error(`the road has no step ${id}`);
  return arabicSeed(n) as object;
};
const roadWalked = () => arabicSeed(ARABIC_ROAD.length) as object;

const chapterTitle = (id: string) =>
  (questline.items.find((i) => i.id === id)?.data as { title: string }).title;
const CHAPTER_1 = 'Chapter 1: The Stranger at the Gate';
const TABLE_TRIAL = /^The Carter’s Roll Call/;
// A shorter title may drop "Read" (the issue's 320 px note).
const GATE_TRIAL = /^(Read )?The Painted Sign/;
const FINALE_SIGN = /^The Stranger at the Gate/;

const tab = (page: Page, room: Room) =>
  page.getByRole('tablist', { name: 'Rooms' }).getByRole('tab', { name: new RegExp(`^${room}`) });
/** The tab of the room you're not in, when the next step is there. */
const dotted = (page: Page, room: Room) =>
  page.getByRole('tab', { name: new RegExp(`^${room}\\s*, your next step is here$`) });
const sign = (page: Page, title: string | RegExp) =>
  page.getByRole('tabpanel').getByRole('button', {
    name: typeof title === 'string' ? new RegExp(`^${title}`) : title,
  });
const signs = (page: Page) => page.getByRole('tabpanel').getByRole('button');
/** What the player's progress lays on a room's picture. */
const cutouts = (page: Page) => page.getByRole('tabpanel').locator('.hall-cut');
const go = (page: Page) => page.getByRole('button', { name: 'Go', exact: true });
/** A station's one way back. */
const wayBack = (page: Page) => page.getByRole('button', { name: /^← / });

async function inRoom(page: Page, room: Room) {
  await expect(tab(page, room)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel', { name: room, exact: true })).toBeVisible();
}

async function hall(
  page: Page,
  state: object | null,
  rows: ContentRow[] = LESSON_ROWS,
  extras: Extras = {},
) {
  await signedIn(page, [], [], state, rows, extras);
  await page.goto('/caravanserai');
  await expect(page.getByRole('tablist', { name: 'Rooms' })).toBeVisible();
}

test.describe('the way in', () => {
  test('a new player opens the Courtyard: four signs, the next step, Go', async ({ page }) => {
    await hall(page, null);
    await inRoom(page, COURT);
    await expect(signs(page)).toHaveCount(4);
    await expect(sign(page, 'The scribe’s table')).toHaveAccessibleName(
      /Lesson 1\s.*your next step/,
    );
    await expect(sign(page, 'The slate')).toContainText('Write the letters you know');
    await expect(sign(page, 'The fountain')).toContainText('Listen: which letter?');
    await expect(sign(page, 'The echo well')).toContainText('Hear the difference · ḥ or h');
    await expect(page.getByText(/\b0 of 8 milestones\b/i)).toBeVisible();
    // No lamp lit and the gate shut.
    await expect(cutouts(page)).toHaveCount(0);
    await expect(page.getByText('Sit at the scribe’s table for your first letters.')).toBeVisible();
    await expect(page.getByRole('button', { name: CHAPTER_1, exact: true })).toBeVisible();
    await expect(go(page)).toBeVisible();
    await expect(page.getByRole('button', { name: /^Your rank:\s*Stranger$/ })).toBeVisible();
    // The step is in this room: the other tab says nothing about it.
    await expect(dotted(page, COMMON)).toHaveCount(0);

    await tab(page, COMMON).click();
    await inRoom(page, COMMON);
    await expect(signs(page)).toHaveCount(4);
    await expect(sign(page, 'Coffee corner')).toContainText('Phrases · At the door');
    await expect(sign(page, 'The storyteller')).toContainText('Read short words');
    await expect(sign(page, 'The innkeeper’s table')).toHaveAccessibleName(
      /Opens at step 25\s· The Innkeeper’s Table.*not open yet/,
    );
    await expect(sign(page, 'The singer’s corner')).toHaveAccessibleName(
      /chapter 5.*not open yet/i,
    );
    await expect(dotted(page, COURT)).toBeVisible();
    await expect(go(page)).toBeVisible();
  });

  test('the milestones passed are said as a count', async ({ page }) => {
    await hall(page, { ...AT_DOOR, lesson: 3 });
    await tab(page, COURT).click();
    await expect(page.getByText(/\b2 of 8 milestones\b/i)).toBeVisible();
    await expect(cutouts(page)).toHaveCount(2);
  });

  test('from the square and back, again, opening on the next step’s room each time', async ({
    page,
  }) => {
    await signedIn(page, [], [], AT_DOOR, LESSON_ROWS);
    await page.goto('/');
    for (let i = 0; i < 2; i++) {
      await page.getByRole('link', { name: /^Caravanserai: / }).click();
      await inRoom(page, COMMON);
      await expect(sign(page, 'Coffee corner')).toHaveAccessibleName(/your next step/);
      // Looking into the other room isn't remembered after leaving the hall.
      await tab(page, COURT).click();
      await expect(dotted(page, COMMON)).toBeVisible();
      await page.getByRole('link', { name: '← Square' }).click();
      await expect(page).toHaveURL(/\/$/);
    }
  });

  test('a station opened by its address leads back to its own room', async ({ page }) => {
    await signedIn(page, [], [], { ...GUEST, met: [] }, WORD_ROWS);
    await page.goto('/caravanserai?open=words');
    await expect(page.getByRole('heading', { name: 'Hello, me and you' })).toBeVisible();
    await wayBack(page).click();
    await inRoom(page, COMMON);
  });
});

interface Station {
  title: string;
  room: Room;
  /** A state whose next step is in the other room, so coming back proves the station's own. */
  state: object;
  rows: ContentRow[];
  opened: (page: Page) => ReturnType<Page['getByText']>;
  extras?: Extras;
}
const heading = (name: string) => (page: Page) => page.getByRole('heading', { name, exact: true });
const STATIONS: Station[] = [
  {
    title: 'The scribe’s table',
    room: COURT,
    state: AT_DOOR,
    rows: LESSON_ROWS,
    opened: (page) => page.getByText('The scribe’s table · lesson 1 of'),
  },
  {
    title: 'The slate',
    room: COURT,
    state: AT_DOOR,
    rows: LESSON_ROWS,
    opened: heading('Trace the letter'),
  },
  {
    title: 'The fountain',
    room: COURT,
    state: AT_DOOR,
    rows: LESSON_ROWS,
    opened: heading('Which letter?'),
  },
  {
    title: 'The echo well',
    room: COURT,
    state: AT_DOOR,
    rows: ECHO_ROWS,
    opened: heading('ḥ or h'),
  },
  {
    title: 'Coffee corner',
    room: COMMON,
    state: NOT_MET,
    rows: GREETINGS,
    opened: heading('At the door'),
  },
  {
    title: 'The storyteller',
    room: COMMON,
    state: NOT_MET,
    rows: LESSON_ROWS,
    opened: heading('Short words'),
  },
  {
    title: 'The innkeeper’s table',
    room: COMMON,
    state: { ...GUEST, met: [] },
    rows: WORD_ROWS,
    opened: heading('Hello, me and you'),
  },
  {
    title: 'The singer’s corner',
    room: COMMON,
    state: { ...GUEST, met: [], words: { chapter: 6, trials: [2, 3, 4, 5, 6] } },
    rows: [],
    opened: heading('Your songbook'),
    extras: { song: { songbook: [], songbook_lines: [], songs: [], song_fixes: [] } },
  },
];

test.describe('each station, from its room and back', () => {
  for (const s of STATIONS) {
    test(s.title, async ({ page }) => {
      const other = s.room === COURT ? COMMON : COURT;
      await hall(page, s.state, s.rows, s.extras);
      await inRoom(page, other);
      await tab(page, s.room).click();
      await sign(page, s.title).click();
      await expect(s.opened(page)).toBeVisible();
      await expect(page.getByRole('tablist', { name: 'Rooms' })).toHaveCount(0);
      await wayBack(page).click();
      await inRoom(page, s.room);
      await expect(sign(page, s.title)).toBeVisible();
    });
  }
});

test.describe('Go', () => {
  test('opens the next step from either room, and comes back to its room', async ({ page }) => {
    await hall(page, null);
    for (const from of [COURT, COMMON] as const) {
      await tab(page, from).click();
      await go(page).click();
      await page.getByRole('button', { name: 'Start from the beginning' }).click();
      await expect(page.getByText('Meet a letter · 1 of 8')).toBeVisible();
      await wayBack(page).click();
      await inRoom(page, COURT);
    }
  });

  test('opens a step of the Common room from either room', async ({ page }) => {
    await hall(page, AT_DOOR, GREETINGS);
    for (const from of [COMMON, COURT] as const) {
      await tab(page, from).click();
      await expect(page.getByText('Learn the greetings at the coffee corner.')).toBeVisible();
      await go(page).click();
      await expect(page.getByRole('heading', { name: 'At the door' })).toBeVisible();
      await wayBack(page).click();
      await inRoom(page, COMMON);
    }
  });
});

test.describe('a locked sign', () => {
  for (const [title, why] of [
    ['The innkeeper’s table', /Opens at step 25\s· The Innkeeper’s Table/],
    ['The singer’s corner', /chapter 5/i],
  ] as const) {
    test(`${title} says what opens it, and opens nothing`, async ({ page }) => {
      await hall(page, null);
      await tab(page, COMMON).click();
      // A panel's focus and Escape are the shared frame's (hall-frame.spec.ts).
      await sign(page, title).click();
      const panel = page.getByRole('dialog', { name: title });
      await expect(panel.getByText('Not open yet')).toBeVisible();
      await expect(panel).toContainText(why);
      await pastDoubleTap(page);
      await panel.getByRole('button', { name: 'Close' }).click();
      await expect(panel).toHaveCount(0);
      await inRoom(page, COMMON);
    });
  }
});

test.describe('the rank and the story', () => {
  test('the rank button opens the rank, with what the next one needs', async ({ page }) => {
    await hall(page, null);
    await page.getByRole('button', { name: /^Your rank:\s*Stranger$/ }).click();
    const panel = page.getByRole('dialog', { name: 'Stranger' });
    await expect(panel.getByText('Your rank', { exact: true })).toBeVisible();
    await expect(panel).toContainText('House of the Crossing');
    await expect(panel).toContainText('غريب');
    await expect(panel).toContainText('Guest');
    await expect(panel).toContainText(/0 \/ \d+ letters/);
    await expect(panel.getByLabel('Your skill ratings')).toHaveText(
      'Skill ratings appear after your first sessions.',
    );
  });

  test('the chapter’s name opens the story and the road', async ({ page }) => {
    await hall(page, null);
    await tab(page, COMMON).click();
    const chapter = page.getByRole('button', { name: CHAPTER_1, exact: true });
    const panel = page.getByRole('dialog', { name: CHAPTER_1 });
    await chapter.click();
    await expect(panel.getByText('The story', { exact: true })).toBeVisible();
    await expect(panel).toContainText('Dust on your boots');
    await expect(panel.getByRole('button', { name: /^Step 1 of \d+/ })).toBeVisible();
  });

  test('the step count and Next are at least 24 px high at 1280 px', async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop', 'the window size is set here');
    await page.setViewportSize({ width: 1280, height: 720 });
    await hall(page, null);
    await page.getByRole('button', { name: CHAPTER_1, exact: true }).click();
    const panel = page.getByRole('dialog', { name: CHAPTER_1 });
    for (const name of [/^Step 1 of \d+/, /^Next: /]) {
      const box = await panel.getByRole('button', { name }).boundingBox();
      expect(box?.height, String(name)).toBeGreaterThanOrEqual(24);
    }
  });

  test('the story’s Next opens the step, and the way back is its room', async ({ page }) => {
    await hall(page, null);
    await tab(page, COMMON).click();
    await page.getByRole('button', { name: CHAPTER_1, exact: true }).click();
    await page.getByRole('button', { name: /^Next: Sit at the scribe’s table/ }).click();
    await page.getByRole('button', { name: 'Start from the beginning' }).click();
    await expect(page.getByText('Meet a letter · 1 of 8')).toBeVisible();
    await wayBack(page).click();
    await inRoom(page, COURT);
  });
});

test.describe('a trial or the finale waits', () => {
  test('a chapter’s trial is a sign at the gate', async ({ page }) => {
    await hall(page, atStep('trial:1'));
    await inRoom(page, COURT);
    await expect(signs(page)).toHaveCount(5);
    await expect(sign(page, GATE_TRIAL)).toContainText('Trial · Chapter 1 · at the gate');
    await expect(page.getByText(/\b8 of 8 milestones\b/i)).toBeVisible();
    // Eight lamps and the open gate.
    await expect(cutouts(page)).toHaveCount(9);
    await tab(page, COMMON).click();
    await expect(signs(page)).toHaveCount(4);
    await expect(sign(page, GATE_TRIAL)).toHaveCount(0);

    await go(page).click();
    await expect(page.getByRole('button', { name: 'Read the sign' })).toBeVisible();
    await wayBack(page).click();
    await inRoom(page, COURT);
    await sign(page, GATE_TRIAL).click();
    await expect(page.getByRole('button', { name: 'Read the sign' })).toBeVisible();
    await wayBack(page).click();
    await inRoom(page, COURT);
  });

  test('the trial passed, the rank not yet taken: no sign, and no door for Go', async ({
    page,
  }) => {
    await hall(page, atStep('rank-guest'));
    await page.getByRole('dialog', { name: 'Guest' }).waitFor();
    await page.keyboard.press('Escape');
    await tab(page, COURT).click();
    await expect(signs(page)).toHaveCount(4);
    await expect(sign(page, GATE_TRIAL)).toHaveCount(0);
    await expect(page.getByText('Take your rank in the courtyard.')).toBeVisible();
    await expect(go(page)).toHaveCount(0);
  });

  test('a waiting trial opens its room, whatever the next step', async ({ page }) => {
    // Every lesson passed, but the greetings skipped: the next step is in the Common room.
    await hall(page, { ...atStep('trial:1'), phraseSet: 1 }, GREETINGS);
    await inRoom(page, COURT);
    await expect(dotted(page, COMMON)).toBeVisible();
  });

  test('a regular’s waiting trial opens its room, whatever the next step', async ({ page }) => {
    await hall(page, { ...GUEST, met: [], words: { chapter: 6, trials: [2, 3, 4, 5] } });
    await inRoom(page, COMMON);
    await expect(dotted(page, COURT)).toBeVisible();
  });

  test('the count stays in sight under the gate’s sign at larger text', async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop', 'the window size is set here');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 24 } });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await hall(page, atStep('trial:1'));
    await page.evaluate(() => document.fonts.ready);
    const count = page.getByText(/\b8 of 8 milestones\b/i);
    await expect(count).toBeVisible();
    const inSight = () =>
      count.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      });
    await expect.poll(inSight).toBe(true);
  });

  test('a regular’s trial is a sign at the innkeeper’s table', async ({ page }) => {
    await hall(page, atStep('trial:2'), WORD_ROWS);
    await inRoom(page, COMMON);
    await expect(signs(page)).toHaveCount(5);
    await expect(sign(page, TABLE_TRIAL)).toContainText('Trial · Chapter 2 · at the table');
    await expect(
      page.getByRole('button', { name: `Chapter 2: ${chapterTitle('road:2')}`, exact: true }),
    ).toBeVisible();
    await tab(page, COURT).click();
    await expect(signs(page)).toHaveCount(4);
    await expect(sign(page, TABLE_TRIAL)).toHaveCount(0);
    await expect(dotted(page, COMMON)).toBeVisible();

    await go(page).click();
    await expect(page.getByRole('button', { name: 'Begin the trial' })).toBeVisible();
    await wayBack(page).click();
    await inRoom(page, COMMON);
    await sign(page, TABLE_TRIAL).click();
    await expect(page.getByRole('button', { name: 'Begin the trial' })).toBeVisible();
    await wayBack(page).click();
    await inRoom(page, COMMON);
  });

  test('the finale is a sign at the gate', async ({ page }) => {
    await hall(page, atStep('stranger-at-the-gate'));
    await inRoom(page, COURT);
    await expect(signs(page)).toHaveCount(5);
    await expect(sign(page, FINALE_SIGN)).toContainText(/Finale\s· Chapter\s\d+\s· at the gate/);
    await sign(page, FINALE_SIGN).click();
    await expect(page.getByRole('button', { name: 'Go to the gate' })).toBeVisible();
    await wayBack(page).click();
    await inRoom(page, COURT);
    await tab(page, COMMON).click();
    await go(page).click();
    await expect(page.getByRole('button', { name: 'Go to the gate' })).toBeVisible();
    await wayBack(page).click();
    await inRoom(page, COURT);
  });

  test('after the finale: its sign stays at the gate, the epilogue, the table', async ({
    page,
  }) => {
    // With the road walked the evening's station goes by the day: a Wednesday's is the table.
    await page.clock.setFixedTime(new Date('2026-12-23T12:00:00'));
    await hall(page, roadWalked());
    await inRoom(page, COMMON);
    await expect(page.getByText('Tonight: the table is never empty.')).toBeVisible();
    await expect(sign(page, 'Coffee corner')).toContainText('Phrases · keep them warm');
    await expect(sign(page, 'The innkeeper’s table')).toContainText('Words · keep them fresh');
    await expect(signs(page)).toHaveCount(4);
    await tab(page, COURT).click();
    // The only way to play it again (settled on the issue).
    await expect(signs(page)).toHaveCount(5);
    await expect(sign(page, FINALE_SIGN)).toContainText('at the gate');
    await expect(sign(page, 'The scribe’s table')).toContainText('Every letter learned · practice');
    await expect(sign(page, 'The echo well')).toContainText('Hear the difference · every pair');

    await page.getByRole('button', { name: /^Your rank:\s*Storyteller$/ }).click();
    await expect(page.getByRole('dialog', { name: 'Storyteller' })).toContainText(
      'The top of the guild',
    );
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^Chapter\s\d+: The Stranger at the Gate$/ }).click();
    const epilogue = finale.items.find((i) => i.type === 'finale')?.data.epilogue ?? '';
    await expect(page.getByRole('dialog')).toContainText(epilogue.slice(0, 25));
    await page.keyboard.press('Escape');

    await go(page).click();
    await expect(page.getByText('Who will you sit with?')).toBeVisible();
    await wayBack(page).click();
    await inRoom(page, COMMON);
  });
});

test.describe('what can be missing', () => {
  test('without the deck both rooms stand, with no Go and no dead end', async ({ page }) => {
    await hall(page, null, LESSON_ROWS, { licensee: false });
    await expect(page.getByText('This account can’t read the deck yet').first()).toBeVisible();
    await expect(go(page)).toHaveCount(0);
    await expect(signs(page)).toHaveCount(4);
    await tab(page, COMMON).click();
    await expect(signs(page)).toHaveCount(4);
  });

  test('records that can’t be read: it says so, and the square is one press away', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, LESSON_ROWS);
    const records = '**/rest/v1/subject_progress**';
    await page.route(records, (route) =>
      route.fulfill({ status: 500, json: { message: 'offline' } }),
    );
    await page.goto('/caravanserai');
    await expect(page.getByText('The inn’s ledger couldn’t be read.')).toBeVisible();
    // Nothing that would act on progress it couldn't read.
    await expect(page.getByRole('button', { name: /^The scribe’s table/ })).toHaveCount(0);
    await expect(go(page)).toHaveCount(0);
    await page.getByRole('link', { name: /^← (Square|Back to the square)$/ }).click();
    await expect(page).toHaveURL(/\/$/);

    // The connection is back.
    await page.unroute(records);
    await page.goto('/caravanserai');
    await inRoom(page, COURT);
    await expect(sign(page, 'The scribe’s table')).toBeVisible();
  });

  test('with the pictures blocked, the signs still work', async ({ page }) => {
    await page.route('**/*.avif', (route) => route.abort());
    await hall(page, null);
    await sign(page, 'The scribe’s table').click();
    await page.getByRole('button', { name: 'Start from the beginning' }).click();
    await expect(page.getByText('Meet a letter · 1 of 8')).toBeVisible();
  });
});

// The rooms' own pictures only, not the open gate or a lit milestone.
const COURT_PICTURE = /\/court-(1920|780)-[\w-]+\.avif$/;
const COMMON_PICTURE = /\/common-(1920|780)-[\w-]+\.avif$/;

function requests(page: Page) {
  const asked: string[] = [];
  page.on('request', (r) => asked.push(r.url()));
  return (file: RegExp) => asked.filter((u) => file.test(u)).length;
}

// Asked for on the way in, as the Tower's are: an idle fetch would break the first visit's load
// limit (load-budget.spec.ts, ADR 0071).
test.describe('the rooms’ pictures', () => {
  const inn = (page: Page) => page.getByRole('link', { name: /^Caravanserai: / });

  test('picking the inn on the square asks for both, each once', async ({ page }) => {
    const asked = requests(page);
    await signedIn(page);
    await page.goto('/');
    await expect(inn(page)).toBeVisible();
    // That an idle square asks for none is the square's own rule (tower-rooms.spec.ts).
    expect(asked(COURT_PICTURE) + asked(COMMON_PICTURE)).toBe(0);
    await inn(page).focus();
    await inn(page).hover();
    await expect.poll(() => asked(COURT_PICTURE)).toBe(1);
    await expect.poll(() => asked(COMMON_PICTURE)).toBe(1);
  });

  test('with save data on, picking the inn asks for neither', async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'connection', { get: () => ({ saveData: true }) }),
    );
    const asked = requests(page);
    await signedIn(page);
    await page.goto('/');
    await inn(page).click();
    await inRoom(page, COURT);
    // The room you go into gets its own; the other one was never asked for, on the way or here.
    await expect.poll(() => asked(COURT_PICTURE)).toBeGreaterThan(0);
    expect(asked(COMMON_PICTURE)).toBe(0);
  });
});

/** Everything a player must be able to see and press, checked on the screen as it stands. */
async function laidOut(page: Page, where: string) {
  await page.evaluate(() => document.fonts.ready);
  const faults = await signs(page).evaluateAll((all) => {
    const out: string[] = [];
    const named = (el: Element) => (el.textContent ?? '').trim().slice(0, 30);
    const boxes = all.map((el) => ({ el, r: el.getBoundingClientRect() }));
    boxes.forEach(({ el, r }, i) => {
      for (const { el: b, r: s } of boxes.slice(i + 1))
        if (
          r.left < s.right - 1 &&
          s.left < r.right - 1 &&
          r.top < s.bottom - 1 &&
          s.top < r.bottom - 1
        )
          out.push(`overlap: ${named(el)} / ${named(b)}`);
    });
    // Nothing over a sign, a tab, Go, the chapter's name, the rank or the way back.
    const bars = [...document.querySelectorAll('[role="tab"], a, button')].filter((el) =>
      /^(Go$|← Square$|Your rank|Chapter \d|Courtyard|Common room)/.test(
        (el.textContent ?? '').trim(),
      ),
    );
    if (bars.length < 6) out.push(`only ${bars.length} of the frame's six controls found`);
    for (const el of [...all, ...bars]) {
      const r = el.getBoundingClientRect();
      if (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)
        out.push(`off the screen: ${named(el)}`);
      for (const [x, y] of [
        [r.left + r.width / 2, r.top + r.height / 2],
        [r.left + 8, r.top + 4],
        [r.right - 8, r.top + 4],
        [r.left + 8, r.bottom - 4],
        [r.right - 8, r.bottom - 4],
      ] as const) {
        const hit = document.elementFromPoint(x, y);
        if (!hit || !el.contains(hit))
          out.push(`covered: ${named(el)} at ${Math.round(x)},${Math.round(y)} by ${hit?.tagName}`);
      }
    }
    for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
      const words = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
      const r = el.getBoundingClientRect();
      if (!words || r.width <= 1 || r.height <= 1) continue;
      if (!el.checkVisibility({ visibilityProperty: true })) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 12) out.push(`${size}px text: ${named(el)}`);
    }
    for (const el of document.querySelectorAll('*')) {
      const scrolls = /auto|scroll/.test(getComputedStyle(el).overflowX);
      if (scrolls && el.clientWidth > 1 && el.scrollWidth > el.clientWidth + 1)
        out.push(`scrolls sideways: ${el.tagName} ${named(el)}`);
    }
    const root = document.documentElement;
    if (root.scrollWidth > innerWidth) out.push(`page ${root.scrollWidth}px wide`);
    if (root.scrollHeight > innerHeight + 1) out.push(`page ${root.scrollHeight}px tall`);
    return out;
  });
  expect(faults, where).toEqual([]);
}

/** A phone's station (#1295): at least 44 px to press, its name tag whole and clear. */
async function named(page: Page, where: string) {
  const faults = await signs(page).evaluateAll((all) =>
    all.flatMap((el) => {
      const out: string[] = [];
      const name = (el.textContent ?? '').split('.')[0];
      const b = el.getBoundingClientRect();
      if (b.width < 43.5 || b.height < 43.5) out.push(`under 44 px: ${name}`);
      const tag = el.querySelector('.hall-tag');
      if (!tag) return [...out, `no name tag: ${name}`];
      const t = tag.getBoundingClientRect();
      if (t.left < 0 || t.right > innerWidth || t.top < 0 || t.bottom > innerHeight)
        out.push(`tag off the screen: ${name}`);
      if (tag.scrollWidth > tag.clientWidth + 1) out.push(`tag cut: ${name}`);
      for (const [x, y] of [
        [t.left + 4, t.top + 4],
        [t.right - 4, t.top + 4],
        [t.left + 4, t.bottom - 4],
        [t.right - 4, t.bottom - 4],
      ] as const)
        if (!el.contains(document.elementFromPoint(x, y))) out.push(`tag covered: ${name}`);
      return out;
    }),
  );
  expect(faults, where).toEqual([]);
}

test.describe('the layout', () => {
  // States are built when the test runs, so a road that lacks a step fails one test, not the file.
  const STATES = [
    ['a new player', () => null, 4, 4],
    ['the gate’s trial', () => atStep('trial:1'), 5, 4],
    ['the table’s trial', () => atStep('trial:2'), 4, 5],
    ['the finale', () => atStep('stranger-at-the-gate'), 5, 4],
  ] as const;
  for (const [project, width, height] of [
    ['phone', 360, 640],
    ['phone', 412, 839],
    ['desktop', 1280, 720],
  ] as const)
    for (const [who, state, court, common] of STATES)
      test(`${width}×${height}, ${who}`, async ({ page }) => {
        test.skip(test.info().project.name !== project, `${width} wide is the ${project}’s`);
        await page.setViewportSize({ width, height });
        await hall(page, state(), WORD_ROWS);
        for (const [room, count] of [
          [COURT, court],
          [COMMON, common],
        ] as const) {
          await tab(page, room).click();
          await expect(signs(page)).toHaveCount(count);
          await expect(go(page)).toBeInViewport();
          // An upright phone (#1295) draws the lamps alone: the count is read out, not shown.
          if (room === COURT) {
            const said = page.getByText(/of 8 milestones/i);
            if (width < 600) await expect(said).toHaveCount(1);
            else await expect(said).toBeInViewport();
          }
          await laidOut(page, `${room} at ${width}×${height}`);
          if (width < 600) await named(page, `${room} at ${width}×${height}`);
        }
      });
});

// As accessibility.spec.ts: on a release PR into main and on every local run (ADR 0051).
test.describe('accessibility of the two rooms', () => {
  test.skip(!!process.env.CI && process.env.PHONE_ALL !== '1', 'runs on a release PR, and locally');

  async function problems(page: Page) {
    await page.waitForLoadState('networkidle');
    // A panel fades in: axe measures what the player reads, not a frame halfway there.
    for (const panel of await page.locator('.dialog').all())
      await expect(panel).toHaveCSS('opacity', '1');
    await fadesDone(page);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    return violations.flatMap((v) =>
      v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')}`),
    );
  }

  test('both rooms and each panel', async ({ page }) => {
    await hall(page, null);
    expect(await problems(page), COURT).toEqual([]);
    for (const [name, opener] of [
      ['rank', page.getByRole('button', { name: /^Your rank:/ })],
      ['story', page.getByRole('button', { name: CHAPTER_1, exact: true })],
    ] as const) {
      await opener.click();
      await expect(page.getByRole('dialog')).toBeVisible();
      expect(await problems(page), name).toEqual([]);
      await page.keyboard.press('Escape');
    }
    await tab(page, COMMON).click();
    expect(await problems(page), COMMON).toEqual([]);
    await sign(page, 'The innkeeper’s table').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await problems(page), 'not open yet').toEqual([]);
  });
});

// The bar grows with its words and covers more of the room, so the road's longest step is drawn
// too, under the longest chapter's name (#1013).
test('the longest next step and chapter name are shown whole and cover no sign', async ({
  page,
}) => {
  const long = ARABIC_ROAD.reduce((a, s) => (s.invite.length > a.invite.length ? s : a));
  const chapter = ARABIC_ROAD_CHAPTERS.map((c) => `Chapter ${c.number}: ${c.title}`).reduce(
    (a, b) => (b.length > a.length ? b : a),
  );
  const sizes =
    test.info().project.name === 'phone'
      ? [
          { width: 320, height: 640 },
          { width: 360, height: 640 },
        ]
      : [{ width: 1366, height: 657 }];
  await page.setViewportSize({ width: 360, height: 640 });
  await hall(page, atStep(long.id), WORD_ROWS);
  await expect(page.getByText(long.invite)).toBeVisible();
  const name = page.locator('.hall-next__name');
  await name.evaluate((el, words) => (el.textContent = words), chapter);
  await expect(name).toHaveText(chapter);
  for (const size of sizes) {
    await page.setViewportSize(size);
    for (const room of [COURT, COMMON] as const) {
      await tab(page, room).click();
      await laidOut(page, `${room} at ${size.width}: ${chapter}`);
      expect(await name.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
      // A board can hang lower than its button's box, which is all laidOut() sees.
      const under = await page.evaluate(() => {
        const top = (document.querySelector('.hall-next') as Element).getBoundingClientRect().top;
        // On the narrowest phone the stations stand on the shelf (#1295).
        return [...document.querySelectorAll('.hall-sign__board, .hall-thing')]
          .filter((el) => el.checkVisibility())
          .map((el) => Math.round((el.getBoundingClientRect().bottom - top) * 10) / 10);
      });
      expect(under.length, `${room} at ${size.width}`).toBeGreaterThan(0);
      expect(Math.max(...under), `${room} at ${size.width}: ${under}`).toBeLessThanOrEqual(0);
    }
  }
});

// Found by looking at the whole (#1013), with the lamps lit and the finale’s sign on the gate.
test.describe('the finale’s Courtyard', () => {
  test('its sign has room for its words, and the chapter’s name a 44 px press', async ({
    page,
  }) => {
    await hall(page, atStep('stranger-at-the-gate'));
    // Without it this could pass with no finale’s sign on the gate.
    await expect(sign(page, FINALE_SIGN)).toBeVisible();
    for (const [width, height] of [
      [360, 640],
      [390, 844],
      [412, 839],
      [768, 1024],
      [1024, 768],
      [1280, 720],
      [1920, 1080],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => document.fonts.ready);
      await expect(sign(page, FINALE_SIGN)).toBeVisible();
      // An upright phone (#1295) has a name tag and no count over the picture.
      if (width < 600) await named(page, `${width}`);
      if (width >= 600) {
        // How close the words come to their board’s top or bottom, on the closest sign.
        const room = await signs(page).evaluateAll((all) =>
          Math.min(
            ...all.map((el) => {
              const box = (s: string) => (el.querySelector(s) as Element).getBoundingClientRect();
              const board = box('.hall-sign__board');
              return Math.min(
                box('.hall-sign__title').top - board.top,
                board.bottom - box('.hall-sign__note').bottom,
              );
            }),
          ),
        );
        expect(room, `${width}`).toBeGreaterThanOrEqual(3);
        const onCount = await signs(page).evaluateAll((all) => {
          const c = (document.querySelector('.khan__count') as Element).getBoundingClientRect();
          return all.filter((el) => {
            const r = (el.querySelector('.hall-sign__board') as Element).getBoundingClientRect();
            return r.left < c.right && c.left < r.right && r.top < c.bottom && c.top < r.bottom;
          }).length;
        });
        expect(onCount, `${width}`).toBe(0);
      }
      const missed = await page.locator('.hall-next__chapter').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return [-21, 0, 21].filter(
          (dy) =>
            !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2 + dy)),
        );
      });
      expect(missed, `${width}`).toEqual([]);
    }
  });

  test('the signs follow the picture on the smallest windows', async ({ page }) => {
    await hall(page, atStep('stranger-at-the-gate'));
    await expect(cutouts(page)).not.toHaveCount(0);
    for (const [width, height] of [
      [320, 568],
      [568, 320],
    ] as const) {
      await page.setViewportSize({ width, height });
      // The narrow upright window is the shelf (#1295), the sideways one still scrolls.
      await expect(
        page.locator(height > width ? '.hall-frame--shelf' : '.hall-frame--flow'),
      ).toBeVisible();
      const gap = await page.evaluate(() => {
        // The shelf follows the room's band; the flow's signs, its picture.
        const picture = document.querySelector(
          '.hall-frame--shelf .hall-room, .hall-frame--flow .hall-room > .place-picture',
        ) as Element;
        const sign = document.querySelector('.hall-sign, .hall-shelf') as Element;
        return sign.getBoundingClientRect().top - picture.getBoundingClientRect().bottom;
      });
      expect(gap, `${width}`).toBeLessThanOrEqual(12);
    }
  });
});
