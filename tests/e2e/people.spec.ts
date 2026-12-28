import type { Locator, Page } from '@playwright/test';
import { expect, removedByRelease, test, pastDoubleTap } from './fixtures.ts';
import { FAKE_SUPABASE_URL, friendCard, signedIn, type Extras } from './fake-supabase.ts';

// The new people everywhere (#1039): every place that shows a person draws the new figure.
//
// What this spec expects of the app:
// - `[data-part="head"]` inside a drawn figure's <svg> (figure.ts writes it today);
// - to add in figure.ts: `data-wear="<gear id>"` on a <g> around each worn piece's shapes, in every
//   layer it is drawn in, the pet included (`paintFigure` and `paintPet`);
// - kept as they are: the class wardrobe__figure and the accessible names of what wraps a person;
// - the shapes stay one file each, built as assets/<name>-<hash>.json.

const BASMA = '00000000-0000-0000-0000-00000000000b';
const CHEN = '00000000-0000-0000-0000-00000000000c';

/** A saved look with nothing left at its default; what isn't a starter is in OWNED. */
const SAVED = {
  build: 'broad',
  skin: 'umber',
  face: 'calm',
  hair: 'curly',
  hairColour: 'auburn',
  beard: 'full',
  gear: { torso: 'tunic', back: 'satchel', hand: 'lamp', feet: 'boots', pet: 'fennec' },
};
const OWNED = ['boots', 'fennec', 'lamp'];

const me = (more: Extras = {}): Extras => ({ avatar: SAVED, owned: OWNED, ...more });
const open = (page: Page, extras: Extras = me()) => signedIn(page, [], [], null, [], extras);

/** The built files of these shapes (shapes.ts), by name: `head|broad|staff`. */
const shapeFiles = (names: string) => new RegExp(`/assets/(${names})-[\\w-]{8}\\.json$`);

const head = (figure: Locator) => figure.locator('[data-part="head"]');
const wears = (figure: Locator, id: string) => figure.locator(`[data-wear="${id}"]`).first();

const you = (page: Page) => page.getByRole('img', { name: 'Your character' }).locator('svg');
const portrait = (page: Page) => page.getByRole('img', { name: 'Your portrait' }).locator('svg');
const mirror = (page: Page) => page.locator('.wardrobe__figure');
/** The radios are hidden: their labels are what is tapped. */
const radio = (page: Page, group: string, name: string) =>
  page.getByRole('group', { name: group, exact: true }).getByRole('radio', { name, exact: true });
const pick = (page: Page, group: string, name: string) =>
  page
    .getByRole('group', { name: group, exact: true })
    .locator('label')
    .filter({ has: page.getByRole('radio', { name, exact: true }) })
    .click();

function consoleErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => {
    // The fake database answers some calls with a 404 and has no live channel: not the app's.
    const fake = `${m.location().url} ${m.text()}`.includes(new URL(FAKE_SUPABASE_URL).host);
    if (m.type() === 'error' && !fake) errors.push(m.text());
  });
  return errors;
}

/** Nothing scrolls sideways, and every figure on the page is hidden from screen readers. */
async function tidy(page: Page) {
  const width = page.viewportSize()?.width ?? 0;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
  const heard = await page
    .locator('svg:has([data-part="head"])')
    .evaluateAll((all) => all.filter((s) => !s.closest('[aria-hidden="true"]')).length);
  expect(heard, 'figures a screen reader would hear').toBe(0);
}

test.describe('the new people everywhere (#1039)', () => {
  test('in the square you, your friends and Nour are the new figure, and so is the portrait', async ({
    page,
  }) => {
    const errors = consoleErrors(page);
    await open(
      page,
      me({
        fellowship: {
          friends: [
            friendCard(BASMA, 'Basma', { look: { ...SAVED, gear: { head: 'sunhat' } } }),
            friendCard(CHEN, 'Chen'),
          ],
        },
      }),
    );
    await page.goto('/');
    await expect(head(you(page))).toBeVisible();
    await expect(wears(you(page), 'lamp')).toBeAttached();
    await expect(head(portrait(page))).toBeVisible();
    const basma = page.getByRole('link', { name: 'Basma, a friend: visit their house' });
    await expect(head(basma.locator('svg'))).toBeVisible();
    await expect(wears(basma, 'sunhat')).toBeAttached();
    const chen = page.getByRole('link', { name: 'Chen, a friend: visit their house' });
    await expect(head(chen.locator('svg'))).toBeVisible();
    const nour = page.getByRole('button', {
      name: 'Nour, the lamplighter: hear what Nour has to say',
    });
    await expect(head(nour.locator('svg'))).toBeVisible();
    await expect(wears(nour, 'robe')).toBeAttached();
    await tidy(page);
    expect(errors).toEqual([]);
  });

  test(
    'a new look, once saved, is what you wear back in the square and the portrait',
    { tag: '@phone' },
    async ({ page }) => {
      const updates: unknown[] = [];
      await signedIn(page, updates, [], null, [], me());
      await page.goto('/house#wardrobe');
      // It opens on the saved look: saving again would keep these, not the defaults.
      for (const [group, name] of [
        ['Build', 'Broad'],
        ['Hair color', 'Auburn'],
        ['Torso', 'Traveler’s tunic'],
      ] as const)
        await expect(radio(page, group, name)).toBeChecked();
      await expect(page.getByRole('button', { name: 'Save my look' })).toBeDisabled();
      await expect(head(mirror(page))).toBeVisible();
      await pick(page, 'Hand', 'Walking staff');
      await expect(wears(mirror(page), 'staff')).toBeAttached();
      await expect(mirror(page).locator('[data-wear="lamp"]')).toHaveCount(0);
      await page.getByRole('button', { name: 'Save my look' }).click();
      await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
      // Only the hand changed: nothing else of the look went back to a default.
      await expect
        .poll(() => updates)
        .toContainEqual({ avatar: { ...SAVED, gear: { ...SAVED.gear, hand: 'staff' } } });
      // The way back, without loading the page again.
      await page.getByRole('button', { name: '← Back to the room' }).click();
      // The link lies under that button: a press within half a second is a double tap’s second.
      await pastDoubleTap(page);
      await page.getByRole('link', { name: '← Back to the square' }).click();
      await expect(wears(you(page), 'staff')).toBeAttached();
      await expect(wears(portrait(page), 'staff')).toBeAttached();
    },
  );

  // A face can be anywhere, an unsaved look in the wardrobe too, so it never reloads (staleTab.ts).
  test('a shape file gone with a release never reloads the page', async ({ page }) => {
    await page.clock.install();
    await open(page);
    const seen = await removedByRelease(page, shapeFiles('slim|average|broad|head'));
    await page.goto('/');
    await expect.poll(() => seen.missed).toBeGreaterThan(0);
    await page.clock.runFor(10_000);
    await expect(page.getByRole('img', { name: 'Your character' })).toBeAttached();
    expect(seen.loads).toBe(1);
  });
});
