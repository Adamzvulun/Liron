import type { Page } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { deckWord, GREETINGS, lessonWord, signedIn, type ContentRow } from './fake-supabase.ts';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';
import { FINALE_STORY } from '../../src/subjects/arabic/finale/stranger.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };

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

/** A player standing at this step of the road, every step before it done. */
const atStep = (id: string) => {
  const n = ARABIC_ROAD.findIndex((s) => s.id === id);
  if (n < 0) throw new Error(`the road has no step ${id}`);
  return arabicSeed(n) as object;
};
const CHAPTER_1 = 'Chapter 1: The Stranger at the Gate';
// A shorter title may drop "Read" (the issue's 320 px note).
const GATE_TRIAL = /^(Read )?The Painted Sign/;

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

async function hall(page: Page, state: object | null, rows: ContentRow[] = LESSON_ROWS) {
  await signedIn(page, [], [], state, rows);
  await page.goto('/caravanserai');
  await expect(page.getByRole('tablist', { name: 'Rooms' })).toBeVisible();
}

test.describe('the way in', () => {
  test(
    'a new player opens the Courtyard: the signs, a station and back, Go',
    { tag: '@phone' },
    async ({ page }) => {
      await hall(page, null, [...LESSON_ROWS, ...GREETINGS]);
      await inRoom(page, COURT);
      await expect(signs(page)).toHaveCount(5);
      await expect(sign(page, 'The scribe’s table')).toHaveAccessibleName(
        /Lesson 1\s.*your next step/,
      );
      await expect(sign(page, 'The slate')).toContainText('Write the letters you know');
      await expect(sign(page, 'The fountain')).toContainText('Listen: which letter?');
      await expect(sign(page, 'The echo well')).toContainText('Hear the difference · ḥ or h');
      await expect(page.getByText(/\b0 of 8 milestones\b/i)).toBeVisible();
      // No lamp lit and the gate shut: only Pairs’ cards lie on the floor.
      await expect(cutouts(page)).toHaveCount(1);
      await expect(
        page.getByText('Sit at the scribe’s table for your first letters.'),
      ).toBeVisible();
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

      await test.step('a locked sign says what opens it, and opens nothing', async () => {
        await sign(page, 'The innkeeper’s table').click();
        const panel = page.getByRole('dialog', { name: 'The innkeeper’s table' });
        await expect(panel.getByText('Not open yet')).toBeVisible();
        await expect(panel).toContainText(/Opens at step 25\s· The Innkeeper’s Table/);
        await pastDoubleTap(page);
        await panel.getByRole('button', { name: 'Close' }).click();
        await expect(panel).toHaveCount(0);
        await inRoom(page, COMMON);
      });

      await test.step('a station of each room opens and leads back to its own', async () => {
        await sign(page, 'Coffee corner').click();
        await expect(page.getByRole('heading', { name: 'At the door', exact: true })).toBeVisible();
        await expect(page.getByRole('tablist', { name: 'Rooms' })).toHaveCount(0);
        await wayBack(page).click();
        await inRoom(page, COMMON);
        await tab(page, COURT).click();
        await sign(page, 'The scribe’s table').click();
        await expect(page.getByRole('button', { name: 'Start from the beginning' })).toBeVisible();
        await wayBack(page).click();
        await inRoom(page, COURT);
      });

      await test.step('Go opens the next step, and comes back to its room', async () => {
        await tab(page, COMMON).click();
        await go(page).click();
        await page.getByRole('button', { name: 'Start from the beginning' }).click();
        await expect(page.getByText('Meet a letter · 1 of 8')).toBeVisible();
        await wayBack(page).click();
        await inRoom(page, COURT);
      });
    },
  );
});

test.describe('a trial or the finale waits', () => {
  test('a chapter’s trial is a sign at the gate, and the finale stays there once played', async ({
    page,
    context,
  }) => {
    await hall(page, atStep('trial:1'));
    await inRoom(page, COURT);
    await expect(signs(page)).toHaveCount(6);
    await expect(sign(page, GATE_TRIAL)).toContainText('Trial · Chapter 1 · at the gate');
    await expect(page.getByText(/\b8 of 8 milestones\b/i)).toBeVisible();
    // Eight lamps and the open gate.
    await expect(cutouts(page)).toHaveCount(10);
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

    await test.step('the road walked: the finale is still the way to play it again', async () => {
      const walked = await context.newPage();
      await hall(walked, arabicSeed(ARABIC_ROAD.length) as object, WORD_ROWS);
      await tab(walked, COURT).click();
      await expect(sign(walked, FINALE_STORY.title)).toContainText(/Finale\s·\sChapter\s\d+/);
    });
  });
});

test.describe('what can be missing', () => {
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

// The tightest screen: an upright small phone, where the stations stand on the shelf (#1295).
test('at 360×640 every station and control is seen whole and can be pressed', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await hall(page, atStep('trial:1'), WORD_ROWS);
  for (const [room, count] of [
    [COURT, 6],
    [COMMON, 4],
  ] as const) {
    await tab(page, room).click();
    await expect(signs(page)).toHaveCount(count);
    await expect(go(page)).toBeInViewport();
    // An upright phone draws the lamps alone: the count is read out, not shown.
    if (room === COURT) await expect(page.getByText(/of 8 milestones/i)).toHaveCount(1);
    await laidOut(page, `${room} at 360×640`);
    await named(page, `${room} at 360×640`);
  }
});
