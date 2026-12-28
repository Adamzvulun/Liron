import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn, type Extras } from './fake-supabase.ts';
import { morseSeed } from '../../src/subjects/morse/road.ts';
import { CHAPTERS } from '../../src/subjects/morse/questline.ts';

// A hall's story opens by itself at a chapter's start and end, once each per player and device
// (#1009). Which part is which, who has seen what and blocked storage are unit tests
// (src/core/hall/storySeen.test.ts, src/subjects/*/hall/storyId.test.ts); this is the way through.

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
/** The first lamp of chapter 2 is lit. */
const atP = { ...(morseSeed(11) as object), unlocked: 9, met: [...'KMURESNAP'] };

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

  test('a first visit to the Signal Tower opens the story once, and the next chapter opens its own', async ({
    page,
  }) => {
    const state: Record<string, unknown> = { ...KM };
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
    state.runs = KM.runs + 1;
    await page.reload();
    await staysClear(page);

    // Still a press away, and it gives the focus back to the press.
    await chapterButton(page).click();
    await expect(story(page)).toContainText(lamp('M'));
    await shut(page, 'Escape');

    // A new chapter is news again, once.
    Object.assign(state, atP);
    await page.reload();
    await opens(page, UPPER, CHAPTERS[1]?.intro ?? 'no intro');
    await shut(page, 'Close');
    await page.reload();
    await staysClear(page);
  });
});
