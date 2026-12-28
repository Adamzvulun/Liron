import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { doubleTapOnto, expect, fadesDone, pastDoubleTap, roundOver, test } from './fixtures.ts';
import { expectFailedCard, tryAgain } from './failed-card.ts';
import { lessonWord, signedIn } from './fake-supabase.ts';
import { localDay } from '../../src/core/road/road.ts';
import { MORSE_ROAD, MORSE_ROAD_CHAPTERS, morseSeed } from '../../src/subjects/morse/road.ts';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';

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
const TOWER_DONE = towerAt(MORSE_ROAD.length + 1);
const INN_DONE = innAt(ARABIC_ROAD.length + 1);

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

// The bar once worked its chapter out from the newest letter, and stayed at 5 (#1578).
test('at step 60 the Tower’s bar and the journey name the same chapter', async ({ page }) => {
  await signedIn(page, [], [], towerAt(60), WORDS);
  await page.goto(TOWER.path);
  const name = MORSE_ROAD_CHAPTERS[6]?.title ?? '';
  await expect(barChapter(page)).toHaveText(`Chapter 7: ${name}`);
  await fromHall(page, TOWER);
  await expect(opened(page)).toHaveAccessibleName(`Chapter 7: ${name}`);
});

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

  test('a new player in the Caravanserai', async ({ page }) => {
    await open(page, INN, null);
    await expect(journey(page)).toContainText(
      line('The Long Road In · step 1 of 297 · chapter 1 of 126'),
    );
    await expect(opened(page)).toHaveAccessibleName('Chapter 1: The Stranger at the Gate');
    await expect(opened(page)).toHaveAccessibleDescription(
      line('0 of 24 steps done · you are here'),
    );
    await expect(shut(page)).toHaveCount(0);
    await expect(journey(page).getByRole('listitem')).toHaveText([
      /A Few Letters/,
      'At the Door',
      'The Slate',
      'Milestone 1',
    ]);
    await expect(journey(page).getByText('and 293 more steps')).toBeVisible();
    await expect(journey(page).locator('.btn--main')).toHaveText(['Go']);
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

  test('a rank is where you stand: Go leads to the hall, where it is taken', async ({ page }) => {
    await signedIn(page, [], [], towerAt(54));
    await page.goto(TOWER.path);
    // The hall offers the new rank as you come in: left for later, it is still where you stand.
    await expect(page.getByRole('dialog')).toContainText('a new rank');
    await pastDoubleTap(page);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await fromHall(page, TOWER);
    await expect(here(page)).toContainText('Rank: Listener');
    await expect(here(page)).toContainText('Take your rank in the hall.');
    await here(page).getByRole('button', { name: 'Go', exact: true }).click();
    await expect(journey(page)).toHaveCount(0);
    await expect(page.getByRole('tablist', { name: 'Rooms' })).toBeVisible();
    await expect(barChapter(page)).toHaveAccessibleName('Chapter 5: The Beacon Speaks');
  });

  test('a waiting step says when it goes on, and offers what the hall offers', async ({ page }) => {
    await open(page, INN, { ...innAt(4), streak: 1, passDay: localDay() });
    await expect(here(page)).toHaveAttribute('value', '4');
    await expect(here(page)).toContainText('Milestone 1');
    await expect(here(page)).toContainText('The road goes on tomorrow: Milestone 1.');
    await expect(journey(page)).not.toContainText('Pass lesson 1');
    await expect(journey(page).getByRole('button', { name: 'Go', exact: true })).toHaveCount(0);
    await expect(journey(page).locator('.btn--main')).toHaveCount(1);
    await here(page)
      .getByRole('button', { name: /^Next: Listen at the fountain: which letter did you hear\?/ })
      .click();
    await expect(page.getByRole('heading', { name: 'Which letter?' })).toBeVisible();
  });

  test('steps done early show in their chapter, and the numbers skip them ahead', async ({
    page,
  }) => {
    const seed = arabicSeed(13) as { echo: object };
    await open(page, INN, {
      ...seed,
      echo: { ...seed.echo, heard: ['ain-hamza', 'sad-seen'] }, // steps 16 and 33
    });
    await expect(journey(page).getByRole('button', { name: /^Chapter \d/ })).toHaveText([
      'Chapter 1: The Stranger at the Gate',
      'Chapter 4: The Clockmender’s Count',
    ]);
    await expect(opened(page)).toHaveAccessibleDescription(
      line('14 of 24 steps done · you are here'),
    );
    await expect(here(page)).toHaveAttribute('value', '14');
    await expect(step(page, 16)).toContainText('A Catch in the Throat');
    const later = chapter(page, 'Chapter 4: The Clockmender’s Count');
    await expect(later).toHaveAttribute('aria-expanded', 'false');
    await expect(later).toHaveAccessibleDescription('1 of 4 steps done early');
    await press(page, later);
    await expect(step(page, 33)).toContainText('The Heavy S');
    await expect(journey(page)).not.toContainText('At the Shop');
    await expect(step(page, 15)).toHaveText('Milestone 6');
    await expect(step(page, 17)).toHaveText('Two Lines of Letters');
    await expect(step(page, 18)).toHaveText('Milestone 7');
    await expect(journey(page).getByText('and 278 more steps')).toBeVisible();
  });

  test('far along the Caravanserai: folded tens, and your step in the middle', async ({ page }) => {
    await open(page, INN, innAt(141));
    await expect(journey(page)).toContainText(
      line('The Long Road In · step 141 of 297 · chapter 50 of 126'),
    );
    // Four tens, chapters 41 to 49, and the one you stand in.
    await expect(shut(page)).toHaveCount(13);
    await expect(opened(page)).toHaveCount(1);
    await expect(opened(page)).toHaveAccessibleName('Chapter 50: Every Tongue');
    await expect(opened(page)).toHaveAccessibleDescription(
      line('1 of 2 steps done · you are here'),
    );
    await expect(here(page)).toContainText('Trial: Elena’s Map');
    await expect(here(page)).toBeInViewport({ ratio: 1 });
    const middle = await here(page).evaluate((el) => {
      const box = el.getBoundingClientRect();
      return { at: (box.top + box.height / 2) / innerHeight, scrolled: scrollY };
    });
    expect(middle.scrolled).toBeGreaterThan(0);
    expect(middle.at).toBeGreaterThan(0.2);
    expect(middle.at).toBeLessThan(0.8);
    await expect(step(page, 140)).toContainText(ARABIC_ROAD[139]?.beat ?? '?');
    await expect(step(page, 142)).toHaveText('The Vet’s Rounds');
    await expect(step(page, 144)).toHaveText('The Neighbors’ Feast');
    await expect(journey(page).getByText('and 153 more steps')).toBeVisible();
    await expect(journey(page)).not.toContainText('Chapter 51');
    await expect(journey(page)).not.toContainText(ARABIC_ROAD[140]?.beat ?? '?');

    const ten = chapter(page, 'Chapters 1 to 10');
    await expect(ten).toHaveAccessibleDescription('All 55 steps done');
    await press(page, ten);
    await expect(ten).toHaveAttribute('aria-expanded', 'true');
    await expect(journey(page).getByRole('heading', { level: 4 })).toHaveCount(10);
    const first = chapter(page, 'Chapter 1: The Stranger at the Gate');
    await expect(first).toHaveAccessibleDescription('All 24 steps done');
    await press(page, first);
    await expect(step(page, 1)).toContainText('A Few Letters');
    await expect(step(page, 24)).toContainText('Rank: Guest');
    // Several can be open, and each closes by itself.
    await expect(opened(page)).toHaveCount(3);
    await press(page, first);
    await expect(step(page, 1)).toBeHidden();
    await press(page, ten);
    await expect(journey(page).getByRole('heading', { level: 4 })).toHaveCount(0);
    await expect(opened(page)).toHaveCount(1);
  });

  test('near the end: one more step', async ({ page }) => {
    await open(page, INN, innAt(ARABIC_ROAD.length - 4));
    await expect(journey(page).getByText('and 1 more step', { exact: true })).toBeVisible();
  });

  test('on the last step: nothing ahead', async ({ page }) => {
    await open(page, TOWER, towerAt(MORSE_ROAD.length));
    await expect(here(page)).toContainText('Finale: Forty Winters');
    await expect(journey(page).getByRole('heading', { name: 'Ahead' })).toHaveCount(0);
    await expect(journey(page)).not.toContainText(/more step/);
  });

  test('a finished road: at the top, all closed; a way back to every step but a rank', async ({
    page,
  }) => {
    await signedIn(page, [], [], TOWER_DONE);
    await page.goto(TOWER.path);
    await barChapter(page).click();
    await expect(roadLine(page)).toHaveAccessibleName(/75 (steps|of 75)/);
    await pastDoubleTap(page);
    await roadLine(page).click();
    await arrived(page, TOWER);
    await expect(journey(page)).toContainText(line('The Silent Beacon · All 75 steps walked'));
    await expect(shut(page)).toHaveCount(10);
    await expect(opened(page)).toHaveCount(0);
    await expect(journey(page).getByRole('listitem')).toHaveCount(0);
    await expect(journey(page).getByText('You have walked the whole road.')).toBeVisible();
    await expect(journey(page).getByRole('heading', { name: 'Ahead' })).toHaveCount(0);
    await expect(journey(page).locator('.btn--main')).toHaveCount(0);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    for (const name of await shut(page).allTextContents()) await press(page, chapter(page, name));
    await expect(journey(page).getByRole('listitem')).toHaveCount(MORSE_ROAD.length);
    // Lamps and trials are played again (#1534), the other rooms visited, ranks neither.
    const names = await journey(page)
      .getByRole('button', { name: / again/ })
      .evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
    expect(names).toEqual(
      MORSE_ROAD.filter((s) => s.kind !== 'rank').map(
        (s) => `${['lesson', 'trial'].includes(s.kind) ? 'Play' : 'Visit'} again: ${s.title}`,
      ),
    );
  });

  test('a finished 297-step road opens at once, never more than 21 rows', async ({ page }) => {
    await signedIn(page, [], [], INN_DONE, WORDS);
    await page.goto(INN.path);
    await barChapter(page).click();
    await pastDoubleTap(page);
    await roadLine(page).click();
    await expect(journey(page).getByText('You have walked the whole road.')).toBeVisible({
      timeout: 2000,
    });
    await expect(journey(page)).toContainText(line('The Long Road In · All 297 steps walked'));
    await expect(shut(page)).toHaveCount(18);
    await expect(opened(page)).toHaveCount(0);
    await expect(chapter(page, 'Chapters 111 to 120')).toHaveAccessibleDescription(
      'All 20 steps done',
    );
    const last = chapter(page, 'Chapter 126: The Stranger at the Gate');
    // One step is not "1 steps".
    await expect(last).not.toHaveAccessibleDescription(/\b1 steps\b/);

    await pastDoubleTap(page);
    await press(page, chapter(page, 'Chapters 1 to 10'));
    await press(page, chapter(page, 'Chapter 1: The Stranger at the Gate'));
    for (const id of ['the-slate', 'the-fountain', 'the-storyteller']) {
      const s = ARABIC_ROAD.find((x) => x.id === id);
      await expect(visit(page, s?.title ?? id)).toBeVisible();
    }
    // A lesson, a phrase set and a sound pair are played again (#1533); a rank has nothing to open.
    for (const title of ['Milestone 1', 'At the Door', 'The Echo Well']) {
      const again = journey(page).getByRole('button', {
        name: `Play again: ${title}`,
        exact: true,
      });
      await expect(again).toBeVisible();
    }
    const rank = journey(page)
      .getByRole('listitem')
      .filter({ has: page.getByText('Rank: Guest', { exact: true }) });
    await expect(rank).toHaveCount(1);
    await expect(rank.getByRole('button')).toHaveCount(0);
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

  test('the Caravanserai: the slate, the fountain and the storyteller', async ({ page }) => {
    await open(page, INN, innAt(141));
    await press(page, chapter(page, 'Chapters 1 to 10'));
    await press(page, chapter(page, 'Chapter 1: The Stranger at the Gate'));
    for (const [title, room] of [
      ['The Slate', 'What will you write?'],
      ['The Fountain', 'Which letter?'],
      ['The Storyteller', 'Short words'],
    ] as const)
      for (const back of ['button', 'browser'] as const)
        await visitAndBack(page, INN, title, room, back);
    await press(page, page.getByRole('button', { name: INN.wayBack, exact: true }));
    await inHall(page, 'Chapter 50: Every Tongue');
  });

  test('a chat: the step opens the regulars’ table', async ({ page }) => {
    await open(page, INN, innAt(141));
    await press(page, chapter(page, 'Chapters 1 to 10'));
    await press(page, chapter(page, 'Chapter 2: The Carter’s Greeting'));
    await visitAndBack(page, INN, 'Sit with Salim', 'Who will you sit with?', 'browser');
  });

  test('a reload inside a visited room shows the journey; one Back is the hall', async ({
    page,
  }) => {
    await open(page, TOWER, towerAt(14));
    await press(page, chapter(page, 'Chapter 1: Embers'));
    await visit(page, 'The Warm Key').click();
    await expect(page.getByRole('heading', { name: 'Send with your own hand' })).toBeVisible();
    await page.reload();
    await arrived(page, TOWER);
    await expect(opened(page)).toHaveCount(2);
    await expect(visit(page, 'The Warm Key')).toBeFocused();
    await page.goBack();
    await expect(page.getByRole('tablist', { name: 'Rooms' })).toBeVisible();
    await expect(journey(page)).toHaveCount(0);
  });

  /** A visited Instant Recognition, a 10-second round played to its end (?run=short). */
  async function roundFromJourney(page: Page, state: object, afterHall?: () => Promise<void>) {
    await page.clock.install();
    await signedIn(page, [], [], state, WORDS);
    await page.goto(`${TOWER.path}?run=short`);
    await afterHall?.();
    await fromHall(page, TOWER);
    await press(page, chapter(page, 'Chapter 1: Embers'));
    await visit(page, 'Before the Lamp Fades').click();
    await pastDoubleTap(page);
    await page.getByRole('button', { name: 'Start round' }).click();
    await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
    await roundOver(page);
    await expect(page.getByText('points', { exact: true })).toBeVisible({ timeout: 10_000 });
    await pastDoubleTap(page);
  }

  test('“Next” from a visited room to another keeps the way back to the journey', async ({
    page,
  }) => {
    await roundFromJourney(page, towerAt(14));
    await page.getByRole('button', { name: 'Next: Light the next lamp: learn L' }).click();
    await expect(page.getByRole('heading', { name: 'Add T' })).toBeVisible();
    await pastDoubleTap(page);
    await page.getByRole('button', { name: '← Your journey' }).click();
    await arrived(page, TOWER);
    await page.goBack();
    await expect(page.getByRole('tablist', { name: 'Rooms' })).toBeVisible();
    await expect(journey(page)).toHaveCount(0);
  });

  test('“Next” from a visited room to the hall leaves no journey behind it', async ({ page }) => {
    // Step 54 is a rank: the hall offers it as you come in, and Next leads to the hall.
    await roundFromJourney(page, towerAt(54), async () => {
      await expect(page.getByRole('dialog')).toContainText('a new rank');
      await pastDoubleTap(page);
      await page.keyboard.press('Escape');
    });
    await page.getByRole('button', { name: /^Next: Take your rank in the hall/ }).click();
    await expect(page.getByRole('tablist', { name: 'Rooms' })).toBeVisible();
    // The entries under the hall are the hall's own: forward again is the journey, not behind it.
    await page.goForward();
    await arrived(page, TOWER);
  });

  test('a visit that finishes your chapter: it is still open, the focus on the button', async ({
    page,
  }) => {
    await open(page, TOWER, towerAt(14));
    await visit(page, 'The Logbook’s Words').click();
    await expect(page.getByRole('heading', { name: 'The Codebook', exact: true })).toBeVisible();
    // As if the visit had finished the chapter: the next read says so.
    await signedIn(page, [], [], towerAt(22), WORDS);
    await page.goBack();
    await arrived(page, TOWER);
    await expect(chapter(page, 'Chapter 2: The Upper Stair')).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(visit(page, 'The Logbook’s Words')).toBeFocused();
  });

  for (const [hall, state, row, title, room] of [
    [TOWER, towerAt(14), 'Chapter 2: The Upper Stair', 'The Logbook’s Words', 'The Codebook'],
    [INN, innAt(141), 'Chapter 50: Every Tongue', 'The Slate', 'What will you write?'],
  ] as const)
    test(`${hall.title}: a double tap into the journey, a room and back presses nothing there`, async ({
      page,
    }) => {
      await signedIn(page, [], [], state, WORDS);
      await page.goto(hall.path);
      await barChapter(page).click();
      await pastDoubleTap(page);
      await doubleTapOnto(page, roadLine(page), row);
      await arrived(page, hall);
      await expect(chapter(page, row)).toHaveAttribute('aria-expanded', 'true');
      if (title === 'The Slate') {
        await press(page, chapter(page, 'Chapters 1 to 10'));
        await press(page, chapter(page, 'Chapter 1: The Stranger at the Gate'));
      }
      const heading = page.getByRole('heading', { name: room, exact: true });
      await doubleTapOnto(page, visit(page, title), '← Your journey');
      await expect(heading).toBeVisible();
      await pastDoubleTap(page);
      await doubleTapOnto(page, wayOut(page), row);
      await arrived(page, hall);
      await expect(chapter(page, row)).toHaveAttribute('aria-expanded', 'true');
    });

  test('a step left in a chapter since folded into a ten: its rows open, the focus on it', async ({
    page,
  }) => {
    await open(page, INN, innAt(30));
    await press(page, chapter(page, 'Chapter 1: The Stranger at the Gate'));
    await visit(page, 'The Slate').click();
    await expect(page.getByRole('heading', { name: 'What will you write?' })).toBeVisible();
    // The next read is far down the road: the first ten chapters are one row by now.
    await signedIn(page, [], [], innAt(141), WORDS);
    await page.goBack();
    await arrived(page, INN);
    await expect(chapter(page, 'Chapters 1 to 10')).toHaveAttribute('aria-expanded', 'true');
    await expect(visit(page, 'The Slate')).toBeFocused();
  });

  test('a double press on Visit again: one Back is the journey', async ({ page }) => {
    await open(page, TOWER, towerAt(14));
    await visit(page, 'The Logbook’s Words').dblclick();
    await expect(page.getByRole('heading', { name: 'The Codebook', exact: true })).toBeVisible();
    await page.goBack();
    await arrived(page, TOWER);
  });
});

test.describe('loading and failed (#1532)', () => {
  const progress = '**/rest/v1/subject_progress?*';

  for (const [hall, state] of [
    [TOWER, towerAt(14)],
    [INN, innAt(141)],
  ] as const)
    test(`${hall.title}: a slow line shows the lamps, a failed one a way to try again`, async ({
      page,
    }) => {
      await signedIn(page, [], [], state, WORDS);
      await page.goto(hall.path);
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
      await expect(page.getByRole('button', { name: hall.wayBack, exact: true })).toBeVisible();
      answer();
      await expectFailedCard(page, hall.failed);
      down = false;
      await pastDoubleTap(page);
      await tryAgain(page).click();
      await arrived(page, hall);
      await page.goBack();
      await expect(barChapter(page)).toBeVisible();
    });
});

test.describe('by keyboard, small, large and in other colors (#1532)', () => {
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

  for (const text of [16, 32])
    for (const [hall, state, ten] of [
      [TOWER, towerAt(14), 'Chapter 1: Embers'],
      [INN, innAt(141), 'Chapters 1 to 10'],
    ] as const)
      test(`320 px, text ${text}px, ${hall.title}: it all fits, your step in sight`, async ({
        page,
      }) => {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Page.setFontSizes', { fontSizes: { standard: text } });
        await page.setViewportSize({ width: 320, height: 640 });
        await open(page, hall, state);
        await expect(here(page).getByText('You are here')).toBeInViewport();
        await press(page, chapter(page, ten));
        await fits(page);
        // At double size the number stands over its step.
        await expect(here(page)).toHaveCSS(
          'list-style-position',
          text === 32 ? 'inside' : 'outside',
        );
        const go = here(page).getByRole('button', { name: 'Go', exact: true });
        await go.scrollIntoViewIfNeeded();
        await expect(go).toBeInViewport({ ratio: 1 });
      });

  test('a step’s button stands beside its words on a computer, under them on a phone', async ({
    page,
    isMobile,
  }) => {
    await open(page, TOWER, towerAt(14));
    const words = await step(page, 11)
      .getByText(MORSE_ROAD[10]?.beat ?? '?')
      .boundingBox();
    const button = await visit(page, 'The Logbook’s Words').boundingBox();
    if (!words || !button) throw new Error('step 11 is not drawn');
    if (isMobile) expect(button.y).toBeGreaterThanOrEqual(words.y + words.height);
    else expect(button.x).toBeGreaterThanOrEqual(words.x + words.width);
    expect(button.height).toBeGreaterThanOrEqual(isMobile ? 44 : 24);
  });

  test('forced colors: buttons, your step and the focus keep an edge', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await open(page, TOWER, towerAt(14));
    const edge = (el: Locator) =>
      el.evaluate((e) => {
        const c = getComputedStyle(e);
        return [c.borderLeftStyle, parseFloat(c.borderLeftWidth)] as const;
      });
    for (const el of [
      here(page).locator('.road-next__done'),
      here(page).getByRole('button', { name: 'Go', exact: true }),
      visit(page, 'The Logbook’s Words'),
    ]) {
      const [style, width] = await edge(el);
      expect(style).not.toBe('none');
      expect(width).toBeGreaterThan(0);
    }
    await chapter(page, 'Chapter 1: Embers').focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    // Settings' row draws its focus ring around the whole row, on the button's ::after.
    const ring = await chapter(page, 'Chapter 1: Embers').evaluate((e) =>
      [getComputedStyle(e), getComputedStyle(e, '::after')].map((c) => c.outlineStyle),
    );
    expect(ring.filter((s) => s !== 'none')).not.toEqual([]);
  });

  test('reduced motion: your step is in sight and nothing moves', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, INN, innAt(141));
    await expect(here(page)).toBeInViewport({ ratio: 1 });
    await press(page, chapter(page, 'Chapter 49: Count Them Twice'));
    const moving = await journey(page).evaluate(
      (el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
    );
    expect(moving).toBe(0);
  });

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
