import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { fakeSession, signedIn, STORY_SEEN_KEY, type Extras } from './fake-supabase.ts';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';
import { MORSE_ROAD, morseSeed } from '../../src/subjects/morse/road.ts';
import { CHAPTERS } from '../../src/subjects/morse/questline.ts';
import questline from '../../content/arabic/questline.json' with { type: 'json' };

// A hall's story opens by itself, once, when it has something this player hasn't seen on this
// device (#1009). What counts as new, a second player and blocked storage are unit tests; these
// are the journeys through the halls. Each runs on one project; the phone's size is set here.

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

test('a new line opens the story once more, and so does a new chapter and the end', async ({
  page,
}) => {
  const state: Record<string, unknown> = { ...KM };
  await arrive(page, TOWER, state);
  await opens(page, EMBERS, lamp('M'));
  await shut(page, 'Close');

  // Earned at a station: it is there on the way back.
  await toLessons(page);
  Object.assign(state, { unlocked: 3, met: [...'KMU'] });
  await backToTower(page);
  await opens(page, EMBERS, lamp('U'));
  await expect(story(page)).not.toContainText(lamp('M'));
  // Back from a station its sign had the focus (#1194), so that is where closing returns.
  await close(page).click();
  await expect(dialogs(page)).toHaveCount(0);
  await expect(page.locator('[data-spot="lessons"]')).toBeFocused();
  await page.reload();
  await staysClear(page);

  Object.assign(state, { unlocked: 9, met: [...'KMURESNAP'], trials: [1] });
  await page.reload();
  await opens(page, UPPER, CHAPTERS[1]?.lamps.get('P') ?? 'no lamp for P');
  await shut(page, 'Escape');
  await page.reload();
  await staysClear(page);

  // The whole road walked: the last words, once.
  Object.assign(state, morseSeed(MORSE_ROAD.length));
  await page.reload();
  await expect(story(page)).toContainText('The beacon blazes');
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
  Object.assign(state, { unlocked: 4, met: [...'KMUR'], runs: 1 });
  await page.reload();
  await staysClear(page);
  await chapterButton(page).click();
  await expect(story(page)).toContainText(lamp('R'));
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

test('a player already on the way sees only today’s line, and each player their own', async ({
  page,
}) => {
  const line = (lesson: number) => {
    const item = questline.items.find((i) => i.id === `road:1:milestone:${lesson}`);
    // Past the Arabic in it, which the page sets apart.
    return (item?.data as { text: string }).text.split(/[\u0600-\u06ff“]/)[0] ?? '';
  };
  const CHAPTER = 'Chapter 1: The Stranger at the Gate';
  // Lesson 4: three milestones lit, none of their lines seen.
  await arrive(page, '/caravanserai', { lesson: 4, met: [] });
  await opens(page, CHAPTER, line(3));
  await expect(story(page)).not.toContainText(line(2));
  await shut(page, 'Close');
  // No older line queued behind it.
  await staysClear(page);
  await page.reload();
  await staysClear(page);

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
  await opens(page, CHAPTER, line(3));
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
