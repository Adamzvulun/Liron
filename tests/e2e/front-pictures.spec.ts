import { writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import corner from '../../src/assets/corner/corner.json' with { type: 'json' };
import { GUIDE_IDS } from '../../src/core/guide/seen.ts';
import { STARTER, type Layout } from '../../src/core/home/layout.ts';
import { NEW_PROGRESS } from '../../src/subjects/arabic/progress.ts';
import { expect, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, friendCard, GUIDE_SAID, signedIn } from './fake-supabase.ts';

// Takes the front page's pictures (welcome/img/) from the app, with a made-up player some way in.
// Not a test: it runs only when asked, and again when the city's art changes. Look at them after.
//
//   FRONT_PICTURES=write npx playwright test front-pictures --project=desktop

const FRIENDS = [
  ['Dalia', { build: 'slim', skin: 'olive', hair: 'long' }],
  ['Basma', { skin: 'umber', hair: 'curly', hairColour: 'black' }],
  ['Chen', { skin: 'porcelain', hair: 'swept', hairColour: 'black', gear: { torso: 'coat' } }],
  [
    'Emil',
    { build: 'broad', hairColour: 'blond', beard: 'full', gear: { torso: 'operator-coat' } },
  ],
] as const;

// The app's own bars and buttons; the picture's signs stay.
const BARE = '.city__overlay, .hall-next, .hall-frame__top, .square-quests { visibility: hidden }';

const PICTURES = [
  ['city', '/'],
  ['caravanserai', '/caravanserai'],
  ['signal-tower', '/signal-tower'],
] as const;

// The window as it is, written to welcome/img/.
async function take(page: Page, name: string) {
  const shot = (await page.screenshot()).toString('base64');
  const webp = await page.evaluate(async (png) => {
    const img = new Image();
    img.src = `data:image/png;base64,${png}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    // About 1.6 times the frame at a 1280 px window; the page’s 400 kB limit holds it there.
    [canvas.width, canvas.height] = [1024, 576];
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No canvas to draw on');
    context.imageSmoothingQuality = 'high';
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', 0.62).split(',')[1] ?? '';
  }, shot);
  writeFileSync(
    new URL(`../../welcome/img/${name}.webp`, import.meta.url),
    Buffer.from(webp, 'base64'),
  );
}

// The starting room on the bigger floor: today's, with the cupboard clear of the shelf and desk.
// shortcut: moved here by hand, until content/core/home.json holds these places (#1029).
const HOUSE: Layout = {
  ...STARTER,
  pieces: STARTER.pieces.map((p) => (p.id === 'home:cupboard' ? { ...p, at: [13, 0] } : p)),
};

for (const [name, path] of PICTURES) {
  test(`the front page’s picture: ${name}`, async ({ page, hasTouch }) => {
    // Desktop only: its window is 1280 × 720, the 16:9 of the page's frame.
    test.skip(process.env.FRONT_PICTURES !== 'write' || hasTouch);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await signedIn(page, [], [], { unlocked: 8, runs: 6 }, [], {
      // Every card read, so none lies over the picture.
      guideSeen: [...GUIDE_SAID, ...Object.values(GUIDE_IDS)],
      fellowship: {
        friends: FRIENDS.map(([friend, look], i) =>
          friendCard(`00000000-0000-0000-0000-00000000001${i}`, friend, { look }),
        ),
      },
    });
    // Four lessons in, so half the road's milestones in the courtyard are lit.
    await page.route(`${FAKE_SUPABASE_URL}/rest/v1/subject_progress?*subject_id=eq.arabic*`, (r) =>
      r.fulfill({ json: { xp: 0, minutes: 0, state: { ...NEW_PROGRESS, lesson: 5 } } }),
    );
    await page.goto(path);
    await expect(page.locator('.place-picture--in').first()).toBeAttached();
    if (path === '/') {
      await expect(page.locator('.city__friend [data-part="head"]')).toHaveCount(FRIENDS.length);
      await expect(page.locator('.city__nour [data-part="head"]')).toBeAttached();
    }
    await page.waitForLoadState('networkidle');
    await page.addStyleTag({ content: BARE });
    // The gold sign points at the next bar's step, and the bar is gone.
    await page.evaluate(() => {
      for (const sign of document.querySelectorAll('.city__plaque--next, .hall-sign.is-next'))
        sign.classList.remove('city__plaque--next', 'is-next');
    });
    await take(page, name);
  });
}

test('the front page’s picture: house', async ({ page, hasTouch }) => {
  test.skip(process.env.FRONT_PICTURES !== 'write' || hasTouch);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signedIn(page, [], [], null, [], {
    guideSeen: [...GUIDE_SAID, ...Object.values(GUIDE_IDS)],
    home: HOUSE,
  });
  await page.goto('/house?view=corner');
  await expect(page.locator('.corner__scene [data-part="head"]').first()).toBeAttached();
  await expect(page.locator('.corner__loading')).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  await page.addStyleTag({
    content: '.corner__ways, .corner__title, .corner__things, .corner__bar { visibility: hidden }',
  });
  // The screen's view follows the figure; the picture is the whole room, in the middle.
  await page.locator('.corner__scene').evaluate((svg, [x = 0, y = 0, w = 0, h = 0]) => {
    const width = (h * 16) / 9;
    svg.setAttribute('viewBox', `${x - (width - w) / 2} ${y} ${width} ${h}`);
  }, corner.box);
  await take(page, 'house');
});
