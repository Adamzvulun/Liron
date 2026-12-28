import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// Where the focus goes in the halls (#1194 B): a keyboard or screen-reader player keeps their
// place. A screen's title is its card's heading: the hall's own h1 is hidden on a phone.

const sign = (page: Page, name: string | RegExp) =>
  page.getByRole('tabpanel').getByRole('button', {
    name: typeof name === 'string' ? new RegExp(`^${name}`) : name,
  });
const tab = (page: Page, room: string) => page.getByRole('tab', { name: new RegExp(`^${room}`) });
const title = (page: Page, name: string) =>
  page.getByRole('heading', { level: 2, name, exact: true });
const goButton = (page: Page) => page.getByRole('button', { name: 'Go', exact: true });
/** A station's way back to its hall. */
const wayBack = (page: Page) => page.getByRole('button', { name: /^← (Tower hall|Caravanserai)$/ });

async function press(page: Page, on: Locator) {
  await on.focus();
  // A player gets there by a key (Tab), which ends the guard against a doubled press.
  await page.keyboard.press('Shift');
  await page.keyboard.press('Enter');
}

/** Focused, and on the screen: a real box inside the window, with nothing over its middle. */
async function focusedInSight(target: Locator) {
  await expect(target).toBeFocused();
  await expect
    .poll(() =>
      target.evaluate((e) => {
        const r = e.getBoundingClientRect();
        const inWindow =
          r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
        const onTop = e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        return r.width > 20 && r.height > 20 && inWindow && onTop;
      }),
    )
    .toBe(true);
}

const TOWER = { unlocked: 3, met: ['K', 'M', 'U'] };

test('the tower by key: a station’s title on the way in, its sign on the way back', async ({
  page,
}) => {
  await signedIn(page, [], [], TOWER);
  await page.goto('/signal-tower');

  await press(page, sign(page, 'Instant Recognition'));
  await focusedInSight(title(page, 'Instant Recognition'));
  // A slow line back: the focus goes to the sign once the hall has loaded.
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  const progress = '**/rest/v1/subject_progress?*';
  await page.route(progress, async (route) => {
    await held;
    await route.fallback();
  });
  await press(page, wayBack(page));
  await expect(page.getByText('Lighting the lamps…')).toBeVisible();
  // Tabbed to meanwhile: it goes as the hall comes.
  await page.getByRole('link', { name: '← Back to the square' }).focus();
  answer();
  await focusedInSight(sign(page, 'Instant Recognition'));
  await page.unroute(progress);

  // The other room's station leads back into that room.
  await tab(page, 'Lamp room').click();
  await press(page, sign(page, 'Sending'));
  await focusedInSight(title(page, 'Send with your own hand'));
  await press(page, wayBack(page));
  await focusedInSight(sign(page, 'Sending'));

  // Go, from the other room: back to the sign of what it opened, not to Go.
  await press(page, goButton(page));
  await focusedInSight(title(page, 'Add U'));
  await press(page, wayBack(page));
  await focusedInSight(sign(page, 'Lessons'));
});

test('a tower trial just passed: the rank taken by key leaves the focus on the room', async ({
  page,
}) => {
  const all = [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'];
  const lastTrial = { unlocked: 41, met: all, trials: [1, 2, 3, 4] };
  await signedIn(page, [], [], lastTrial);
  await page.goto('/signal-tower');
  await press(page, sign(page, /^Face /));
  await expect(page.getByRole('button', { name: 'Face the trial' })).toBeVisible();

  // Passed, as far as the hall can tell: the gate's sign is gone and a rank is due.
  await signedIn(page, [], [], { ...lastTrial, trials: [1, 2, 3, 4, 5] });
  await page.route('**/rpc/save_session_on', (route) => route.fulfill({ status: 500, json: {} }), {
    times: 1,
  });
  await press(page, wayBack(page));
  const card = page.getByRole('dialog', { name: 'Listener' });
  const take = card.getByRole('button', { name: 'Take the rank' });
  await expect(take).toBeFocused();
  // A card takes no Enter in its first moment, so press until it does.
  const pressUntil = (answered: () => Promise<void>) =>
    expect(async () => {
      await page.keyboard.press('Enter');
      await answered();
    }).toPass({ intervals: [500] });
  // A save that fails keeps the card, and a second go works.
  await pressUntil(() => expect(card.getByRole('alert')).toBeVisible({ timeout: 1000 }));
  await expect(take).toBeFocused();
  await pressUntil(() => expect(card).toHaveCount(0, { timeout: 1000 }));
  await expect(sign(page, /^Face /)).toHaveCount(0);
  await focusedInSight(tab(page, 'Ground floor'));
});
