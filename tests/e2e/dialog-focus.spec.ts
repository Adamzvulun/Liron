import type { Locator, Page } from '@playwright/test';
import { expect, roundOver, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, signedIn, TODAY, WALLET } from './fake-supabase.ts';

// A dialog's focus and keys (#1194, #1209 point 2).

/** A level-up over the Caravanserai's due Guest rank, as when a round's save answers late. */
async function levelUpOverRank(page: Page) {
  let saves = 0;
  // Kept from before the clock, which makes an event's `timeStamp` the time it is first read.
  await page.addInitScript(() => {
    const stamp = Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp');
    Object.assign(window, { stamp });
  });
  await page.clock.install();
  await signedIn(page, [], [], { lesson: 8, done: true, guest: true });
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/save_session`, (route) => {
    saves++;
    return route.fulfill({
      json: {
        duplicate: false,
        award: {
          ...WALLET,
          xp: 140,
          xp_earned: 12,
          gold_earned: 26,
          gems_earned: 1,
          level_before: 4,
          level: 5,
          today: TODAY,
        },
      },
    });
  });
  const go = (to: string) =>
    page.evaluate((path) => {
      history.pushState(null, '', path);
      dispatchEvent(new Event('wm:navigate'));
    }, to);
  await page.goto('/signal-tower?run=short');
  await page.getByRole('button', { name: /Instant Recognition/ }).click();
  await page.getByRole('button', { name: 'Start round' }).click();
  await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
  await page
    .getByRole('group', { name: 'Letter keys' })
    .or(page.getByLabel('Letter keys'))
    .getByRole('button', { name: 'K', exact: true })
    .click();
  await roundOver(page);
  const up = page.getByRole('dialog', { name: 'Level 5' });
  await expect(up).toBeVisible({ timeout: 20_000 });
  await go('/caravanserai');
  const rank = page.getByRole('dialog', { name: 'Guest' });
  await expect(rank).toBeVisible();
  await expect(up.getByRole('button', { name: 'Continue' })).toBeFocused();
  // Real again: a press says when it was made.
  await page.evaluate(() =>
    Object.defineProperty(
      Event.prototype,
      'timeStamp',
      (window as unknown as { stamp: PropertyDescriptor }).stamp,
    ),
  );
  const before = saves;
  return { up, rank, taken: () => saves - before };
}

/** Long enough for a save that had been sent to be counted. */
const settle = (page: Page) => page.waitForTimeout(500);

for (const how of ['held Enter', 'doubled Enter', 'doubled Space'] as const) {
  test(`a ${how} on a level-up leaves the rank card waiting`, async ({ page }) => {
    test.setTimeout(60_000);
    const { up, rank, taken } = await levelUpOverRank(page);
    // Whether each Space’s release was cancelled: Firefox may press on it.
    await page.evaluate(() => {
      const ups: boolean[] = [];
      Object.assign(window, { ups });
      addEventListener('keyup', (e) => e.key === ' ' && ups.push(e.defaultPrevented));
    });
    if (how === 'held Enter') {
      await page.keyboard.down('Enter');
      await page.keyboard.down('Enter'); // the key repeats while held
      await page.waitForTimeout(600); // past the double-press window: still the same press
      await page.keyboard.down('Enter');
      await page.keyboard.up('Enter');
    } else {
      const key = how === 'doubled Enter' ? 'Enter' : 'Space';
      await page.keyboard.press(key);
      await page.keyboard.press(key);
    }
    await expect(up).toHaveCount(0);
    await settle(page);
    expect(taken()).toBe(0);
    if (how === 'doubled Space')
      expect(await page.evaluate(() => (window as unknown as { ups: boolean[] }).ups)).toEqual([
        false,
        true,
      ]);
    const take = rank.getByRole('button', { name: 'Take the rank' });
    await expect(take).toBeFocused();
    // A press of its own takes it.
    await page.keyboard.press('Enter');
    await expect(rank).toHaveCount(0);
    expect(taken()).toBe(1);
  });
}

test('a click on a dialog’s words or surround keeps the button ready for Enter', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const { up, rank } = await levelUpOverRank(page);
  const onward = up.getByRole('button', { name: 'Continue' });
  await up.getByRole('heading', { name: 'Level 5' }).click();
  await expect(onward).toBeFocused();
  await page.mouse.click(5, 5);
  await expect(onward).toBeFocused();
  // Words can still be selected.
  const box = await up.getByRole('heading', { name: 'Level 5' }).boundingBox();
  if (!box) throw new Error('no title');
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(onward).toBeFocused();
  expect(await page.evaluate(() => getSelection()?.toString())).toContain('evel');
  await page.keyboard.press('Enter');
  await expect(up).toHaveCount(0);
  await expect(rank).toBeVisible();
});

/** "Delete your account?", filled in with a password that will be refused. */
async function deleteWindow(page: Page) {
  await signedIn(page);
  await page.goto('/');
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Delete my account' }).click();
  return page.getByRole('dialog', { name: 'Delete your account?' });
}

test('after a refused delete, focus is back on its button and Escape closes', async ({ page }) => {
  const dialog = await deleteWindow(page);
  await dialog.getByLabel('Your password', { exact: true }).fill('not the one');
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE');
  const go = dialog.getByRole('button', { name: 'Delete my account for good' });
  await go.click();
  await expect(dialog.getByRole('alert')).toHaveText('That password isn’t right.');
  await expect(go).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('a click on the delete window’s backdrop keeps the field and Escape', async ({ page }) => {
  const dialog = await deleteWindow(page);
  const password = dialog.getByLabel('Your password', { exact: true });
  await password.pressSequentially('half');
  await page.keyboard.press('ArrowLeft');
  await page.mouse.click(2, 2);
  await expect(password).toBeFocused();
  await page.keyboard.type('X');
  await expect(password).toHaveValue('halXf');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('a tap on the delete window’s words puts the keyboard away, and Escape closes', async ({
  page,
  hasTouch,
}) => {
  test.skip(!hasTouch, 'a finger: the phone project');
  const dialog = await deleteWindow(page);
  const word = dialog.getByLabel('Type DELETE to confirm');
  await word.fill('DEL');
  await dialog.getByRole('heading').tap();
  await settle(page);
  await expect(word).not.toBeFocused();
  await expect(dialog).toBeFocused();
  // A mouse still gets the field back.
  await dialog.getByRole('heading').click();
  await expect(word).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

/** The Fellowship, as a panel over the room. */
async function fellowshipPanel(page: Page) {
  await signedIn(page);
  await page.goto('/house#fellowship');
  const panel = page.getByRole('dialog', { name: 'Fellowship' });
  await expect(panel.getByRole('button', { name: 'Back to the room' })).toBeFocused();
  return panel;
}

test('a tap on a room panel’s words leaves its field, and Tab and Escape still work', async ({
  page,
  hasTouch,
}) => {
  test.skip(!hasTouch, 'a finger: the phone project');
  const panel = await fellowshipPanel(page);
  const field = panel.getByLabel('Add a friend');
  await field.fill('ABCD');
  await panel.getByText('Type the 8-letter code a friend gave you.').tap();
  await settle(page);
  await expect(field).not.toBeFocused();
  await expect(panel).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(panel).not.toBeFocused();
  await expect(panel.locator(':focus')).toHaveCount(1);
  await field.focus();
  await panel.getByText('Type the 8-letter code a friend gave you.').tap();
  await expect(panel).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

test('words dragged over while a field is in use stay selected', async ({ page }) => {
  const dialog = await deleteWindow(page);
  await dialog.getByLabel('Type DELETE to confirm').fill('DEL');
  const words = dialog.getByText('It is final.');
  // Still: the panel pops in.
  await dialog.evaluate((d) => Promise.all(d.getAnimations().map((x) => x.finished)));
  const box = await words.boundingBox();
  if (!box) throw new Error('no words');
  await page.mouse.move(box.x + 2, box.y + 4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 2, box.y + box.height - 4, { steps: 5 });
  await page.mouse.up();
  await settle(page);
  expect(await page.evaluate(() => getSelection()?.toString())).toContain('final');
});

test('a doubled Enter on “Make a new code” leaves the panel open', async ({ page }) => {
  const panel = await fellowshipPanel(page);
  await panel.getByRole('button', { name: 'Make a new code' }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await settle(page);
  await expect(panel).toBeVisible();
  await expect(panel).toBeFocused();
  await expect(panel.getByRole('button', { name: 'Yes, make a new code' })).toBeVisible();
});

test('after “Make a new code”, a later Enter keeps the question, and Tab shows where it is', async ({
  page,
}) => {
  const panel = await fellowshipPanel(page);
  await panel.getByRole('button', { name: 'Make a new code' }).focus();
  await page.keyboard.press('Enter');
  await settle(page);
  await page.keyboard.press('Enter');
  await settle(page);
  await expect(panel.getByRole('button', { name: 'Yes, make a new code' })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(panel).not.toBeFocused();
  expect(
    await panel
      .locator(':focus')
      .evaluate((e) => e.matches(':focus-visible') && getComputedStyle(e).outlineStyle !== 'none'),
  ).toBe(true);
});

/** A panel over the room after pressing a button that then stays disabled. */
const SPENT = {
  'Send a request': async (page: Page) => {
    const panel = await fellowshipPanel(page);
    await panel.getByLabel('Add a friend').fill('ABCD-EFGH');
    return { panel, words: panel.getByText('Type the 8-letter code a friend gave you.') };
  },
  'Save my look': wardrobe,
  'Undo changes': wardrobe,
};

async function wardrobe(page: Page) {
  await signedIn(page);
  await page.goto('/house#wardrobe');
  const panel = page.getByRole('dialog');
  await panel.locator('label', { hasText: 'Curls' }).click();
  return { panel, words: panel.getByRole('heading').first() };
}

for (const [name, open] of Object.entries(SPENT)) {
  test(`after “${name}” by key, Escape still closes the panel`, async ({ page }) => {
    const { panel } = await open(page);
    const button = panel.getByRole('button', { name });
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(button).toBeDisabled();
    await settle(page);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
  });

  test(`after “${name}” and a press on the words, Escape still closes`, async ({
    page,
    hasTouch,
  }) => {
    const { panel, words } = await open(page);
    const button = panel.getByRole('button', { name });
    const press = (on: Locator) => (hasTouch ? on.tap() : on.click());
    await press(button);
    await expect(button).toBeDisabled();
    await press(words);
    await settle(page);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
  });
}

test('Enter mashed on a level-up never takes the rank; one after a pause does', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const { up, rank, taken } = await levelUpOverRank(page);
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Enter');
    await page.waitForTimeout(60);
  }
  await expect(up).toHaveCount(0);
  await settle(page);
  expect(taken()).toBe(0);
  await page.keyboard.press('Enter');
  await expect(rank).toHaveCount(0);
  expect(taken()).toBe(1);
});

/** Keeps the page's one thread busy, as a slow phone drawing a screen. */
function busy(ms: number) {
  const from = new Event('t').timeStamp;
  while (new Event('t').timeStamp - from < ms);
}

/** Down and up, without waiting for the page to handle either. */
const tap = (page: Page, key: string) =>
  Promise.all([page.keyboard.down(key), page.keyboard.up(key)]);

for (const key of ['Enter', 'Space']) {
  test(`a second ${key} handled late, while the next screen draws, takes nothing`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const { up, rank, taken } = await levelUpOverRank(page);
    await page.addScriptTag({ content: String(busy) });
    await up.evaluate((dialog) => {
      const gone = new MutationObserver(() => {
        if (dialog.isConnected) return;
        gone.disconnect();
        busy(600);
      });
      gone.observe(document, { subtree: true, childList: true });
    });
    await Promise.all([tap(page, key), tap(page, key)]);
    await expect(up).toHaveCount(0);
    await settle(page);
    expect(taken()).toBe(0);
    await expect(rank).toBeVisible();
  });
}

test('presses made while the page is busy closing take nothing', async ({ page }) => {
  test.setTimeout(60_000);
  const { up, rank, taken } = await levelUpOverRank(page);
  await page.addScriptTag({ content: String(busy) });
  // Busy before the first press closes the dialog: the others were all made before it went.
  await page.evaluate(() => addEventListener('keydown', () => busy(1500), { once: true }));
  const first = Promise.all([tap(page, 'Enter'), tap(page, 'Enter')]);
  await page.waitForTimeout(700);
  await Promise.all([first, tap(page, 'Enter')]);
  await expect(up).toHaveCount(0);
  await settle(page);
  expect(taken()).toBe(0);
  await expect(rank).toBeVisible();
});

// The pause runs from when the swallowed press was handled: the next is made after that wait.
test('a press after one that was handled late takes nothing', async ({ page }) => {
  test.setTimeout(60_000);
  const { up, rank, taken } = await levelUpOverRank(page);
  await page.addScriptTag({ content: String(busy) });
  await page.evaluate(() => {
    let downs = 0;
    addEventListener('keydown', () => ++downs === 2 && busy(600), true);
  });
  for (let i = 0; i < 3; i++) await page.keyboard.press('Enter');
  await expect(up).toHaveCount(0);
  await settle(page);
  expect(taken()).toBe(0);
  await expect(rank).toBeVisible();
});

test('a Space held with nothing closed before presses once', async ({ page }) => {
  test.setTimeout(60_000);
  const { up, rank, taken } = await levelUpOverRank(page);
  await page.keyboard.down('Space');
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  await expect(up).toHaveCount(0);
  await expect(rank).toBeVisible();
  expect(taken()).toBe(0);
});

// Not every browser says so when the focused button is removed.
test('with no focusout for a removed button, Escape still closes the panel', async ({ page }) => {
  const panel = await fellowshipPanel(page);
  await page.evaluate(() =>
    addEventListener('focusout', (e) => e.stopImmediatePropagation(), true),
  );
  await panel.getByRole('button', { name: 'Make a new code' }).focus();
  await page.keyboard.press('Enter');
  await expect(panel).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

test('words that change while the mouse is held don’t take the focus', async ({ page }) => {
  const dialog = await deleteWindow(page);
  const word = dialog.getByLabel('Type DELETE to confirm');
  await word.fill('DEL');
  await dialog.getByRole('heading').hover();
  await page.mouse.down();
  await expect(word).not.toBeFocused();
  await dialog.evaluate((d) => d.append(document.createElement('span')));
  await settle(page);
  await expect(word).not.toBeFocused();
  await page.mouse.up();
  await expect(word).toBeFocused();
});
