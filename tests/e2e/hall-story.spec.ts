import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { fakeSession, signedIn, STORY_SEEN_KEY, type Extras } from './fake-supabase.ts';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';
import { MORSE_ROAD, MORSE_ROAD_CHAPTERS, morseSeed } from '../../src/subjects/morse/road.ts';
import { CHAPTERS } from '../../src/subjects/morse/questline.ts';
import questline from '../../content/arabic/questline.json' with { type: 'json' };

// A hall's story opens by itself at a chapter's start and end, once each per player and device
// (#1009). Which part is which, and blocked storage, are unit tests; these are the journeys
// through the halls. Each runs on one project; the phone's size is set here.

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'desktop', 'run once: the sizes are set in the tests');
});

const chapterButton = (page: Page) => page.getByRole('button', { name: /^Chapter \d+: / });
const dialogs = (page: Page) => page.getByRole('dialog');
const story = (page: Page) => page.getByRole('dialog', { name: /^Chapter \d+: / });
const close = (page: Page) => story(page).getByRole('button', { name: 'Close' });
// A panel ignores a press for its first 400 ms (Panel.tsx; keys too, with #1274).
const pastTheDoubleTap = (page: Page) => page.waitForTimeout(400);

/** The story is up without a press, with this line, and a screen reader is put inside it. */
async function opens(page: Page, chapter: string, line: string) {
  const panel = page.getByRole('dialog', { name: chapter });
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute('aria-modal', 'true');
  await expect(panel.getByText('The story', { exact: true })).toBeVisible();
  await expect(panel).toContainText(line);
  await expect(close(page)).toBeFocused();
  await expect(dialogs(page)).toHaveCount(1);
  await pastTheDoubleTap(page);
}

/** Nothing had opened it, so the focus goes to the chapter's name, where the story is kept. */
async function shut(page: Page, by: 'Escape' | 'Close') {
  // The panel is on screen a moment before its focus is: an Escape in between isn’t heard.
  await expect(close(page)).toBeFocused();
  if (by === 'Escape') await page.keyboard.press('Escape');
  else await close(page).click();
  await expect(dialogs(page)).toHaveCount(0);
  await expect(chapterButton(page)).toBeFocused();
}

/** The hall is up and stays clear. Nothing on screen says "it will not open", so it waits a beat. */
async function staysClear(page: Page) {
  await expect(chapterButton(page)).toBeVisible();
  await page.waitForTimeout(600);
  await expect(dialogs(page)).toHaveCount(0);
}

async function arrive(page: Page, path: string, state: object | null, extras: Extras = {}) {
  await signedIn(page, [], [], state, [], { unseenStory: true, ...extras });
  await page.goto(path);
}

const TOWER = '/signal-tower';
const EMBERS = 'Chapter 1: Embers';
const UPPER = 'Chapter 2: The Upper Stair';
const lamp = (letter: string) => CHAPTERS[0]?.lamps.get(letter) ?? `no lamp for ${letter}`;
const KM = { unlocked: 2, met: ['K', 'M'], runs: 1 };
// The hall tells the chapter the road stands in (#1578), so these have every step before walked.
const seed = (walked: number) => morseSeed(walked) as object;
/** The first lamp of chapter 2 is lit, or its first two. */
const atP = { ...seed(11), unlocked: 9, met: [...'KMURESNAP'] };
const atT = { ...seed(11), unlocked: 10, met: [...'KMURESNAPT'] };
const road = (n: number) => MORSE_ROAD_CHAPTERS[n - 1];

const toLessons = async (page: Page) => {
  await page
    .getByRole('tabpanel')
    .getByRole('button', { name: /^Lessons\b/ })
    .click();
  await expect(page.getByRole('button', { name: '← Tower hall' })).toBeVisible();
};
const backToTower = (page: Page) => page.getByRole('button', { name: '← Tower hall' }).click();

test.describe('on a small phone', () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });

  test('a first visit to the Signal Tower opens the story once, and it stays shut', async ({
    page,
  }) => {
    const state = { ...KM };
    await arrive(page, TOWER, state);
    await opens(page, EMBERS, lamp('M'));
    // At its top, the title and Close both on screen without scrolling.
    await expect(story(page).getByRole('heading', { name: EMBERS })).toBeInViewport({ ratio: 1 });
    await expect(close(page)).toBeInViewport({ ratio: 1 });
    await shut(page, 'Escape');

    await page.reload();
    await staysClear(page);
    await toLessons(page);
    await backToTower(page);
    await staysClear(page);
    await page.getByRole('link', { name: '← Square', exact: true }).click();
    await page.getByRole('heading', { name: 'Signal Tower' }).click();
    await staysClear(page);
    // A step further down the road with the same line of story is not news.
    state.runs += 1;
    await page.reload();
    await staysClear(page);

    // Still a press away, and it gives the focus back to the press.
    await chapterButton(page).click();
    await expect(story(page)).toContainText(lamp('M'));
    await shut(page, 'Escape');
  });
});

// A story that opens on the way back from a station closes onto that station's button (#1295).
for (const [on, width, height, button] of [
  ['its tag', 360, 640, '.hall-sign'],
  ['the shelf', 320, 568, '.hall-thing'],
] as const) {
  test.describe(`on a phone with ${on}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    test('a story earned at a station gives the focus back to it', async ({ page }) => {
      const state: Record<string, unknown> = { ...KM };
      await arrive(page, TOWER, state);
      await opens(page, EMBERS, lamp('M'));
      await shut(page, 'Escape');

      await toLessons(page);
      Object.assign(state, atP);
      await backToTower(page);
      await opens(page, UPPER, CHAPTERS[1]?.intro ?? 'no intro');
      await page.keyboard.press('Escape');
      await expect(dialogs(page)).toHaveCount(0);
      await expect(page.locator(`${button}[data-station="lessons"]`)).toBeFocused();
    });
  });
}

test('a part in between waits behind the name; a new chapter and the end open', async ({
  page,
}) => {
  const state: Record<string, unknown> = { ...KM };
  await arrive(page, TOWER, state);
  await opens(page, EMBERS, lamp('M'));
  await shut(page, 'Close');

  // A lamp lit at a station is not news by itself: it waits behind the name.
  await toLessons(page);
  Object.assign(state, { unlocked: 3, met: [...'KMU'] });
  await backToTower(page);
  await staysClear(page);
  await chapterButton(page).click();
  await expect(story(page)).toContainText(lamp('U'));
  await expect(story(page)).not.toContainText(CHAPTERS[0]?.intro ?? 'no intro');
  await shut(page, 'Escape');
  // Reading it left the start seen: it doesn't come back.
  await page.reload();
  await staysClear(page);

  Object.assign(state, atP);
  await page.reload();
  await opens(page, UPPER, CHAPTERS[1]?.intro ?? 'no intro');
  await expect(story(page)).toContainText(CHAPTERS[1]?.lamps.get('P') ?? 'no lamp for P');
  await shut(page, 'Escape');
  await page.reload();
  await staysClear(page);

  // The whole road walked: the last words, once.
  Object.assign(state, seed(MORSE_ROAD.length));
  await page.reload();
  await expect(story(page)).toContainText(MORSE_ROAD.at(-1)?.beat ?? 'no end');
  await shut(page, 'Escape');
  await page.reload();
  await staysClear(page);

  // Storage that reads but can't write (full): it can't remember, so it doesn't open by itself.
  await page.addInitScript((prefix) => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith(prefix)) throw new DOMException('full', 'QuotaExceededError');
      write.call(this, key, value);
    };
  }, STORY_SEEN_KEY);
  for (const key of Object.keys(state)) Reflect.deleteProperty(state, key);
  Object.assign(state, seed(21));
  await page.reload();
  await staysClear(page);
  await chapterButton(page).click();
  await expect(story(page)).toContainText(CHAPTERS[2]?.intro ?? 'no intro');
});

test('a chapter whose first lamp the hall never saw still opens with its beginning', async ({
  page,
}) => {
  const state: Record<string, unknown> = { ...KM };
  await arrive(page, TOWER, state);
  await opens(page, EMBERS, lamp('M'));
  await shut(page, 'Close');

  // The trial's result leads straight on to the next station, so two lamps are lit on return.
  Object.assign(state, atT);
  await page.reload();
  await opens(page, UPPER, CHAPTERS[1]?.intro ?? 'no intro');
  await expect(story(page)).toContainText(CHAPTERS[1]?.lamps.get('T') ?? 'no lamp for T');
  await expect(story(page).locator('blockquote')).toHaveCount(2);
  await shut(page, 'Escape');
  await page.reload();
  await staysClear(page);
});

test('a chapter past the lamps opens once, under its own name', async ({ page }) => {
  const state: Record<string, unknown> = { ...KM };
  await arrive(page, TOWER, state);
  await opens(page, EMBERS, lamp('M'));
  await shut(page, 'Close');

  Object.assign(state, seed(59));
  await page.reload();
  await opens(page, `Chapter 7: ${road(7)?.title}`, road(7)?.intro ?? 'no intro');
  await shut(page, 'Escape');
  await page.reload();
  await staysClear(page);
});

test('Nour’s card comes first; the story waits for the next visit', async ({ page }) => {
  // Nour has said nothing yet: the hall's own card is due.
  await arrive(page, TOWER, { ...KM }, { guideSeen: [] });
  const card = page.getByRole('region', { name: /^About / });
  await expect(card).toBeVisible();
  await staysClear(page);
  // Put away, the story still doesn't take its place on the same visit.
  await card.getByRole('button', { name: 'Got it' }).click();
  await expect(card).toHaveCount(0);
  await staysClear(page);

  await page.reload();
  await opens(page, EMBERS, lamp('M'));
  await expect(card).toHaveCount(0);
});

const arabicIntro = () => {
  const chapter = questline.items.find((i) => i.id === 'road:1')?.data as { intro: string };
  // Past the Arabic in it, which the page sets apart.
  return chapter.intro.split(/[\u0600-\u06ff“]/)[0] ?? '';
};

// A new player: Nour's card is in front on the first visit, and they play on before the next one.
for (const hall of [
  {
    path: TOWER,
    name: 'Signal Tower',
    chapter: EMBERS,
    state: { unlocked: 2, met: ['K', 'M'], runs: 1 },
    later: { unlocked: 3, met: [...'KMU'] },
    lines: [CHAPTERS[0]?.intro ?? 'no intro', lamp('U')],
  },
  {
    path: '/caravanserai',
    name: 'Caravanserai',
    chapter: 'Chapter 1: The Stranger at the Gate',
    state: { lesson: 1, met: [] },
    later: { lesson: 2 },
    lines: [arabicIntro()],
  },
]) {
  test(`a start held back by Nour’s card opens on the next visit (${hall.name})`, async ({
    page,
  }) => {
    const state: Record<string, unknown> = { ...hall.state };
    await arrive(page, hall.path, state, { guideSeen: [] });
    const card = page.getByRole('region', { name: /^About / });
    await expect(card).toBeVisible();
    await staysClear(page);
    await card.getByRole('button', { name: 'Got it' }).click();

    Object.assign(state, hall.later);
    await page.getByRole('link', { name: '← Square', exact: true }).click();
    await page.getByRole('heading', { name: hall.name }).click();
    await opens(page, hall.chapter, hall.lines[0] ?? '');
    for (const line of hall.lines) await expect(story(page)).toContainText(line);
    // Today's line under the opening.
    await expect(story(page).locator('blockquote')).toHaveCount(2);
    await shut(page, 'Escape');
    await page.reload();
    await staysClear(page);
  });
}

// The square’s Go leads straight to a station, so a new player can be mid-chapter already.
test('a new player’s first visit to the hall mid-chapter is not taken for an old one', async ({
  page,
}) => {
  await arrive(page, TOWER, { unlocked: 3, met: [...'KMU'], runs: 1 }, { guideSeen: [] });
  const card = page.getByRole('region', { name: /^About / });
  await expect(card).toBeVisible();
  await staysClear(page);
  await card.getByRole('button', { name: 'Got it' }).click();
  await page.reload();
  await opens(page, EMBERS, CHAPTERS[0]?.intro ?? 'no intro');
  await expect(story(page)).toContainText(lamp('U'));
});

test('nothing opens in the middle of a chapter, and each player has their own', async ({
  page,
}) => {
  const intro = arabicIntro();
  const CHAPTER = 'Chapter 1: The Stranger at the Gate';
  // Lesson 4: three milestones lit, none of their lines seen.
  const state = { lesson: 4, met: [] };
  await arrive(page, '/caravanserai', state);
  await staysClear(page);
  // They were there before stories opened: nothing later in this chapter either.
  state.lesson = 5;
  await page.reload();
  await staysClear(page);
  state.lesson = 1;

  // Another player signs in on the same device.
  const signInAs = async (id: string) => {
    await page.evaluate(
      (session) => {
        const key = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'));
        if (key) localStorage.setItem(key, session);
      },
      JSON.stringify(fakeSession(id)),
    );
    await page.reload();
  };
  await signInAs('00000000-0000-0000-0000-000000000002');
  await opens(page, CHAPTER, intro);
  await shut(page, 'Escape');
  await page.reload();
  await staysClear(page);
  // And the first one still has nothing new.
  await signInAs('00000000-0000-0000-0000-000000000001');
  await staysClear(page);
});

test('a new rank comes first; the story waits for a visit without it', async ({ page }) => {
  const atRank = ARABIC_ROAD.findIndex((s) => s.id === 'rank-guest');
  await arrive(page, '/caravanserai', arabicSeed(atRank) as object);
  const rank = page.getByRole('dialog', { name: 'Guest' });
  await expect(rank).toBeVisible();
  await expect(dialogs(page)).toHaveCount(1);
  // Put off with Escape: nothing takes its place.
  await pastTheDoubleTap(page);
  await page.keyboard.press('Escape');
  await staysClear(page);
  // It is back on the next visit; taken, nothing follows it on that visit either.
  await page.reload();
  await expect(rank).toBeVisible();
  await expect(dialogs(page)).toHaveCount(1);
  await pastTheDoubleTap(page);
  await rank.getByRole('button', { name: 'Take the rank' }).click();
  await expect(rank).toHaveCount(0);
  await staysClear(page);

  await page.reload();
  await expect(story(page).getByText('The story', { exact: true })).toBeVisible();
  await expect(dialogs(page)).toHaveCount(1);
});

test('the story never opens over what the player pressed while the hall loaded', async ({
  page,
}) => {
  await signedIn(page, [], [], { ...KM }, [], { unseenStory: true });
  // Whether Nour's card is due comes with the profile: held back, the hall is up without it.
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(/\/rest\/v1\/profiles/, async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto(TOWER);
  await page.getByRole('tab', { name: /^Lamp room/ }).click();
  await page
    .getByRole('tabpanel')
    .getByRole('button', { name: /^Codebook\b/ })
    .click();
  const locked = page.getByRole('dialog', { name: 'Codebook' });
  await expect(locked).toBeVisible();

  release();
  await page.waitForTimeout(600);
  await expect(dialogs(page)).toHaveCount(1);
  await expect(locked).toBeVisible();
  await pastTheDoubleTap(page);
  await locked.getByRole('button', { name: 'Close' }).click();
  // Nor the moment theirs is shut.
  await staysClear(page);

  await page.reload();
  await opens(page, EMBERS, lamp('M'));
});

// The second press of a double press on Close lands on whatever the panel covered (#1350).
for (const { where, size, high, under, open } of [
  {
    where: 'the Signal Tower',
    size: { width: 1280, height: 800 },
    // High on Close: its middle is level with the Sending sign’s lower edge.
    high: 1 / 4,
    under: (page: Page) => page.getByRole('tabpanel').getByRole('button', { name: /^Sending\b/ }),
    // A new player mid-chapter gets the long story, whose Close lies on the Sending sign.
    open: async (page: Page) => {
      const state = { unlocked: 4, met: [...'KMUR'], runs: 1 };
      await arrive(page, TOWER, state, { guideSeen: [] });
      await page.getByRole('button', { name: 'Got it' }).click();
      await page.reload();
    },
  },
  {
    where: 'the Caravanserai',
    size: { width: 360, height: 640 },
    // Low on Close: higher up, the chapter’s name moves from under the finger and gets no click.
    high: 3 / 4,
    under: chapterButton,
    open: async (page: Page) => {
      await signedIn(page, [], [], arabicSeed(ARABIC_ROAD.length) as object);
      await page.goto('/caravanserai');
      await chapterButton(page).click();
    },
  },
]) {
  for (const hasTouch of [false, true]) {
    test.describe(`${where}, by ${hasTouch ? 'touch' : 'mouse'}`, () => {
      test.use({ viewport: size, hasTouch });

      test('a double press on Close presses nothing beneath', async ({ page }) => {
        await open(page);
        await expect(story(page)).toBeVisible();
        await pastTheDoubleTap(page);
        const box = await close(page).boundingBox();
        if (!box) throw new Error('no Close');
        const spot = [box.x + box.width / 2, box.y + box.height * high] as const;
        const press = () => (hasTouch ? page.touchscreen.tap(...spot) : page.mouse.click(...spot));
        await press();
        await press();
        // Long enough for what a press would open to show.
        await page.waitForTimeout(600);
        await expect(dialogs(page)).toHaveCount(0);
        // Still the hall, with something to press where Close was: or this proves nothing.
        await expect(under(page)).toBeEnabled();
        const covered = await under(page).evaluate(
          (e, [x, y]) => e.contains(document.elementFromPoint(x, y)),
          spot,
        );
        expect(covered, 'pressable under Close').toBe(true);
      });
    });
  }
}
