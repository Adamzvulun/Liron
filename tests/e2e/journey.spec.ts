import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, fadesDone, pastDoubleTap, test } from './fixtures.ts';
import { expectFailedCard, tryAgain } from './failed-card.ts';
import { lessonWord, signedIn } from './fake-supabase.ts';
import { MORSE_ROAD, morseSeed } from '../../src/subjects/morse/road.ts';
import { arabicSeed } from '../../src/subjects/arabic/road.ts';

// A hall's journey (#1532, docs/design/journey.md): the road as a screen of its own, opened from
// the line under the hall's name, with a way back to a finished step's room.

/** Enough of a deck for the rooms a step may open. */
const WORDS = ['بيت', 'تين', 'أنا', 'بنت', 'نبي', 'يابا', 'تبن', 'باب', 'بابا', 'بنّ'].map(
  (word, i) => lessonWord(i + 1, word, `word ${i + 1}`),
);

const TOWER = {
  path: '/signal-tower',
  title: 'Signal Tower',
  wayBack: '← Tower hall',
  story: 'The Silent Beacon',
  failed: 'The tower’s records couldn’t be read.',
};
const INN = {
  path: '/caravanserai',
  title: 'Caravanserai',
  wayBack: '← Caravanserai',
  story: 'The Long Road In',
  failed: 'The inn’s ledger couldn’t be read.',
};
type Hall = typeof TOWER;

/** Standing at this step, every step before it done; one past the last is a finished road. */
const towerAt = (step: number) => morseSeed(step - 1) as object;
const innAt = (step: number) => arabicSeed(step - 1) as object;

const journey = (page: Page) => page.getByRole('region', { name: 'Your journey' });
const barChapter = (page: Page) => page.getByRole('button', { name: /^Chapter \d+: / });
const roadLine = (page: Page) => page.getByRole('button', { name: /·\s*your journey$/ });
const chapter = (page: Page, name: string) =>
  journey(page).getByRole('button', { name, exact: true });
/** A step's line, by its number on the road. */
const step = (page: Page, n: number) => journey(page).locator(`li[value="${n}"]`);
/** The line you stand on: `aria-current` is on it, or on its box. */
const here = (page: Page) =>
  journey(page).locator('li[aria-current="step"], li:has([aria-current="step"])');
const shut = (page: Page) => journey(page).getByRole('button', { expanded: false });
const opened = (page: Page) => journey(page).getByRole('button', { expanded: true });
const visit = (page: Page, title: string) =>
  journey(page).getByRole('button', { name: `Visit again: ${title}`, exact: true });
/** A room's one way back, whatever it names. */
const wayOut = (page: Page) => page.getByRole('button', { name: /^← / });

/** A regex for a line of the screen: its dots may be tied to the word before them. */
const line = (words: string) =>
  new RegExp(
    words
      .split(' · ')
      .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll(' ', '\\s'))
      .join('\\s*·\\s*'),
  );

/** The journey is read and drawn: only then does its line under the title say the story. */
async function arrived(page: Page, hall: Hall) {
  await expect(journey(page).getByText(line(`${hall.story} · `))).toBeVisible();
  await pastDoubleTap(page);
}

/** From the hall: the chapter's name, then the road line in its panel. */
async function fromHall(page: Page, hall: Hall) {
  await barChapter(page).click();
  await pastDoubleTap(page);
  await roadLine(page).click();
  await arrived(page, hall);
}

async function open(page: Page, hall: Hall, state: object | null) {
  await signedIn(page, [], [], state, WORDS);
  await page.goto(hall.path);
  await fromHall(page, hall);
}

/** The hall again: the panel stays shut, the focus on the chapter's name in the bar. */
async function inHall(page: Page, chapterName: string) {
  await expect(page.getByRole('button', { name: chapterName, exact: true })).toBeFocused();
  await expect(journey(page)).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('tablist', { name: 'Rooms' })).toBeVisible();
}

async function press(page: Page, button: Locator) {
  await button.click();
  await pastDoubleTap(page);
}

// The records hold 82 ms and show it as 15 wpm: the Keyer’s rank and the road must take it as 15.
// 83 ms is shown as 14, and must not count.
for (const [dit, wpm] of [
  [82, 15],
  [83, 14],
] as const)
  test(`a drill shown as ${wpm} wpm counts as ${wpm} for the Keyer and on the road (#1703)`, async ({
    page,
  }) => {
    const step = MORSE_ROAD.findIndex((s) => s.id === 'fifteen-wpm') + 1;
    expect(step).toBeGreaterThan(0);
    await signedIn(page, [], [], {
      ...towerAt(step),
      // The Lamp Signal passed already, so the speed is all the Keyer’s rank waits for.
      rankTrials: ['lamp-signal'],
      sending: { drills: 20, ditMs: dit, fastest: dit },
    });
    await page.goto(TOWER.path);
    await expect(barChapter(page)).toBeVisible();
    const card = page.getByRole('dialog', { name: 'Keyer' });
    if (wpm === 15) {
      await expect.soft(card).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(card).toHaveCount(0);
    } else await expect(card).toHaveCount(0);
    await fromHall(page, TOWER);
    await expect
      .soft(here(page))
      .toContainText(wpm === 15 ? 'Rank: Keyer' : 'Fifteen Words a Minute');
    await page.goto('/house#ledger');
    await expect(page.getByRole('region', { name: 'Signal Tower' })).toContainText(
      `Sending speed${wpm} wpm`,
    );
  });

test.describe('the way in and back (#1532)', () => {
  for (const [hall, state, words, name] of [
    [TOWER, towerAt(14), 'Step 14 of 75', 'Chapter 2: The Upper Stair'],
    [INN, innAt(141), 'Step 141 of 297', 'Chapter 50: Every Tongue'],
  ] as const)
    test(`${hall.title}: the road line opens the journey; both ways back, twice`, async ({
      page,
    }) => {
      await signedIn(page, [], [], state, WORDS);
      await page.goto(hall.path);
      for (const back of ['button', 'browser'] as const) {
        await barChapter(page).click();
        await expect(roadLine(page)).toHaveAccessibleName(line(`${words} · your journey`));
        await pastDoubleTap(page);
        await roadLine(page).click();
        await arrived(page, hall);
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(page.getByRole('heading', { level: 1, name: hall.title })).toBeVisible();
        await expect(
          journey(page).getByRole('heading', { level: 2, name: 'Your journey' }),
        ).toBeVisible();
        // As it was at first, each time: the chapter you stand in alone is open.
        await expect(opened(page)).toHaveCount(1);
        await expect(opened(page)).toHaveAccessibleName(name);
        if (back === 'button')
          await page.getByRole('button', { name: hall.wayBack, exact: true }).click();
        else await page.goBack();
        await inHall(page, name);
        await expect(page).toHaveURL(new RegExp(`${hall.path}$`));
        await pastDoubleTap(page);
      }
      // Forward goes in again.
      await page.goForward();
      await arrived(page, hall);
    });

  test('a double tap on the road line opens it once: one Back is the hall', async ({ page }) => {
    await signedIn(page, [], [], towerAt(14));
    await page.goto(TOWER.path);
    await barChapter(page).click();
    await pastDoubleTap(page);
    await roadLine(page).dblclick();
    await arrived(page, TOWER);
    await expect(opened(page)).toHaveAccessibleName('Chapter 2: The Upper Stair');
    await expect(shut(page)).toHaveCount(1);
    await page.goBack();
    await inHall(page, 'Chapter 2: The Upper Stair');
  });
});

test.describe('where you stand (#1532)', () => {
  test('a new player: one open chapter, one gold Go, the next three and no story', async ({
    page,
  }) => {
    await open(page, TOWER, null);
    await expect(journey(page)).toContainText(
      line('The Silent Beacon · step 1 of 75 · chapter 1 of 10'),
    );
    await expect(opened(page)).toHaveAccessibleName('Chapter 1: Embers');
    await expect(opened(page)).toHaveAccessibleDescription(
      line('0 of 10 steps done · you are here'),
    );
    await expect(shut(page)).toHaveCount(0);
    await expect(here(page)).toContainText('You are here');
    await expect(here(page)).toContainText('The First Two Sounds');
    await expect(here(page)).toContainText('Hear your first two sounds, K and M.');
    await expect(journey(page).locator('.btn--main')).toHaveText(['Go']);
    await expect(journey(page).getByRole('heading', { level: 3, name: 'Ahead' })).toBeVisible();
    await expect(journey(page).getByRole('listitem')).toHaveText([
      /The First Two Sounds/,
      'Lamp U',
      'Lamp R',
      'The Warm Key',
    ]);
    await expect(step(page, 4)).toHaveText('The Warm Key');
    await expect(journey(page).getByText('and 71 more steps')).toBeVisible();
    await expect(journey(page).getByRole('button', { name: /again/ })).toHaveCount(0);
    expect(await page.evaluate(() => scrollY), 'already in sight: nothing moves').toBe(0);
    await here(page).getByRole('button', { name: 'Go', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Hear K and M' })).toBeVisible();
  });

  test('step 14 of the Tower: what is done, you are here, and nothing further told', async ({
    page,
  }) => {
    await open(page, TOWER, towerAt(14));
    await expect(journey(page)).toContainText(
      line('The Silent Beacon · step 14 of 75 · chapter 2 of 10'),
    );
    // Only the chapters reached are listed, the first at the top.
    await expect(journey(page).getByRole('button', { name: /^Chapter \d/ })).toHaveText([
      'Chapter 1: Embers',
      'Chapter 2: The Upper Stair',
    ]);
    await expect(chapter(page, 'Chapter 1: Embers')).toHaveAttribute('aria-expanded', 'false');
    await expect(chapter(page, 'Chapter 1: Embers')).toHaveAccessibleDescription(
      'All 10 steps done',
    );
    await expect(chapter(page, 'Chapter 2: The Upper Stair')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(chapter(page, 'Chapter 2: The Upper Stair')).toHaveAccessibleDescription(
      line('3 of 11 steps done · you are here'),
    );
    // 11 to 13 done, 14 here, 15 to 17 ahead: no other step is named.
    await expect(journey(page).getByRole('listitem')).toHaveCount(7);
    for (const n of [11, 12, 13]) {
      await expect(step(page, n)).toContainText(MORSE_ROAD[n - 1]?.title ?? '?');
      await expect(step(page, n)).toContainText(MORSE_ROAD[n - 1]?.beat ?? '?');
    }
    await expect(here(page)).toHaveAttribute('value', '14');
    await expect(here(page)).toContainText('You are here');
    await expect(here(page)).toContainText('Lamp L');
    await expect(here(page)).toContainText('Light the next lamp: learn L.');
    await expect(here(page)).toBeInViewport();
    await expect(journey(page).locator('.btn--main')).toHaveText(['Go']);
    await expect(step(page, 15)).toHaveText('Lamp W');
    await expect(step(page, 16)).toHaveText('A Steadier Hand');
    await expect(step(page, 17)).toHaveText('Lamp I');
    await expect(journey(page).getByText('and 58 more steps')).toBeVisible();
    await expect(visit(page, 'The Logbook’s Words')).toBeVisible();
    // The finished lamps of the open chapter are played again (#1534).
    await expect(step(page, 12).getByRole('button')).toHaveAccessibleName('Play again: Lamp P');
    await expect(journey(page).getByRole('button', { name: /^Play again/ })).toHaveCount(2);
    const told = new Set(MORSE_ROAD.slice(0, 13).map((s) => s.beat));
    for (const s of MORSE_ROAD.slice(13))
      if (s.beat && !told.has(s.beat)) await expect(journey(page)).not.toContainText(s.beat);
    await expect(journey(page)).not.toContainText('The Lantern Room');
    await here(page).getByRole('button', { name: 'Go', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Add T' })).toBeVisible();
  });
});

test.describe('visit again, and back to the same place (#1532)', () => {
  /** Into the room and out: the same rows open, the step's button in sight with the focus. */
  async function visitAndBack(
    page: Page,
    hall: Hall,
    title: string,
    room: string,
    back: 'button' | 'browser',
  ) {
    const rows = await opened(page).allTextContents();
    await visit(page, title).click();
    await expect(page.getByRole('heading', { name: room, exact: true })).toBeVisible();
    await expect(journey(page)).toHaveCount(0);
    await expect(page.getByText(/^Playing again/)).toHaveCount(0);
    await pastDoubleTap(page);
    if (back === 'button') await wayOut(page).click();
    else await page.goBack();
    await arrived(page, hall);
    await expect(opened(page)).toHaveText(rows);
    await expect(visit(page, title)).toBeFocused();
    await expect(visit(page, title)).toBeInViewport();
  }

  test('the Tower: the key, the lamps’ round and the Codebook, then the hall', async ({ page }) => {
    await open(page, TOWER, towerAt(14));
    await press(page, chapter(page, 'Chapter 1: Embers'));
    for (const [title, room] of [
      ['The Warm Key', 'Send with your own hand'],
      ['Before the Lamp Fades', 'Instant Recognition'],
      ['The Logbook’s Words', 'The Codebook'],
    ] as const)
      for (const back of ['button', 'browser'] as const)
        await visitAndBack(page, TOWER, title, room, back);
    await page.goBack();
    await inHall(page, 'Chapter 2: The Upper Stair');
  });
});

test.describe('loading and failed (#1532)', () => {
  const progress = '**/rest/v1/subject_progress?*';

  test('Signal Tower: a slow line shows the lamps, a failed one a way to try again', async ({
    page,
  }) => {
    await signedIn(page, [], [], towerAt(14), WORDS);
    await page.goto(TOWER.path);
    await barChapter(page).click();
    await pastDoubleTap(page);
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    let down = true;
    await page.route(progress, async (route) => {
      await held;
      await (down ? route.fulfill({ status: 500, json: { message: 'no' } }) : route.fallback());
    });
    await roadLine(page).click();
    await expect(page.getByText('Lighting the lamps…')).toBeVisible();
    await expect(page.getByRole('button', { name: TOWER.wayBack, exact: true })).toBeVisible();
    answer();
    await expectFailedCard(page, TOWER.failed);
    down = false;
    await pastDoubleTap(page);
    await tryAgain(page).click();
    await arrived(page, TOWER);
    await page.goBack();
    await expect(barChapter(page)).toBeVisible();
  });
});

test.describe('by keyboard, small and large (#1532)', () => {
  /** Tab until the focus is on it. */
  async function tabTo(page: Page, to: Locator) {
    for (let i = 0; i < 30; i++) {
      if (await to.evaluate((el) => el === document.activeElement)) return;
      await page.keyboard.press('Tab');
    }
    await expect(to).toBeFocused();
  }

  test('by keyboard alone: in, open, close, visit, back and out', async ({ page }) => {
    await signedIn(page, [], [], towerAt(14));
    await page.goto(TOWER.path);
    await barChapter(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Close' })).toBeFocused();
    await pastDoubleTap(page);
    await tabTo(page, roadLine(page));
    await page.keyboard.press('Enter');
    await arrived(page, TOWER);
    const first = chapter(page, 'Chapter 1: Embers');
    await tabTo(page, first);
    for (const [key, expanded] of [
      ['Enter', 'true'],
      [' ', 'false'],
      ['Enter', 'true'],
    ] as const) {
      await page.keyboard.press(key);
      await expect(first).toHaveAttribute('aria-expanded', expanded);
      await expect(first).toBeFocused();
      await pastDoubleTap(page);
    }
    await tabTo(page, visit(page, 'The Warm Key'));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Send with your own hand' })).toBeVisible();
    await pastDoubleTap(page);
    await wayOut(page).focus();
    await page.keyboard.press('Enter');
    await arrived(page, TOWER);
    await expect(visit(page, 'The Warm Key')).toBeFocused();
    await page.getByRole('button', { name: TOWER.wayBack, exact: true }).focus();
    await page.keyboard.press('Enter');
    await inHall(page, 'Chapter 2: The Upper Stair');
  });

  /** Nothing cut off or scrolled sideways, and the panel doesn't scroll inside itself. */
  async function fits(page: Page) {
    const out = await journey(page).evaluate((el) => ({
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      panel: el.scrollWidth - el.clientWidth,
      inside: el.scrollHeight - el.clientHeight,
      cut: [...el.querySelectorAll('button, li, h3, h4, p')]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.left < 0 || r.right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 1;
        })
        .map((e) => e.textContent),
    }));
    expect(out.page).toBeLessThanOrEqual(0);
    expect(out.panel).toBeLessThanOrEqual(1);
    expect(out.inside).toBeLessThanOrEqual(1);
    expect(out.cut).toEqual([]);
  }

  test(
    '320 px, text 32px, Signal Tower: it all fits, your step in sight',
    { tag: '@phone' },
    async ({ page }) => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
      await page.setViewportSize({ width: 320, height: 640 });
      await open(page, TOWER, towerAt(14));
      await expect(here(page).getByText('You are here')).toBeInViewport();
      await press(page, chapter(page, 'Chapter 1: Embers'));
      await fits(page);
      // At double size the number stands over its step.
      await expect(here(page)).toHaveCSS('list-style-position', 'inside');
      const go = here(page).getByRole('button', { name: 'Go', exact: true });
      await go.scrollIntoViewIfNeeded();
      await expect(go).toBeInViewport({ ratio: 1 });
    },
  );

  // As accessibility.spec.ts (ADR 0051): on a release and locally.
  test('an accessibility scan of the journey, closed and opened', async ({ page }) => {
    test.skip(!!process.env.CI && process.env.PHONE_ALL !== '1', 'on a release, and locally');
    const problems = async () => {
      await fadesDone(page);
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      return violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`));
    };
    await open(page, TOWER, towerAt(14));
    expect(await problems()).toEqual([]);
    await press(page, chapter(page, 'Chapter 1: Embers'));
    expect(await problems()).toEqual([]);
    await page.unrouteAll();
    await open(page, INN, innAt(141));
    await press(page, chapter(page, 'Chapters 1 to 10'));
    await press(page, chapter(page, 'Chapter 2: The Carter’s Greeting'));
    expect(await problems()).toEqual([]);
  });
});
