import type { Browser, Locator, Page } from '@playwright/test';
import { expect, roundOver, test } from './fixtures.ts';
import { safari } from './engine.ts';
import { FAKE_SUPABASE_URL, signedIn, TODAY, WALLET } from './fake-supabase.ts';
import { drawing } from './opening.ts';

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
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/save_session_on`, (route) => {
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
  // Real again, before any dialog: a press says when it was made, and a dialog when it opened.
  await page.evaluate(() =>
    Object.defineProperty(
      Event.prototype,
      'timeStamp',
      (window as unknown as { stamp: PropertyDescriptor }).stamp,
    ),
  );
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
  await settle(page); // past the moment after it opened, when a key presses nothing
  const before = saves;
  return { up, rank, taken: () => saves - before };
}

/** Long enough for a save that had been sent to be counted. */
const settle = (page: Page) => page.waitForTimeout(500);

/** Notes whether each Space’s release was cancelled: Firefox may press on it. */
const spaceReleases = (page: Page) =>
  page.evaluate(() => {
    const ups: boolean[] = [];
    Object.assign(window, { ups });
    addEventListener('keyup', (e) => e.key === ' ' && ups.push(e.defaultPrevented));
  });
const released = (page: Page) => page.evaluate(() => (window as unknown as { ups: boolean[] }).ups);

/** Enter held past the double-press time, with its repeats. */
async function holdEnter(page: Page) {
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter'); // the key repeats while held
  await settle(page); // still the same press
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
}

for (const how of ['held Enter', 'doubled Enter', 'doubled Space'] as const) {
  test(`a ${how} on a level-up leaves the rank card waiting`, async ({ page }) => {
    test.setTimeout(60_000);
    const { up, rank, taken } = await levelUpOverRank(page);
    await spaceReleases(page);
    if (how === 'held Enter') await holdEnter(page);
    else {
      const key = how === 'doubled Enter' ? 'Enter' : 'Space';
      await page.keyboard.press(key);
      await page.keyboard.press(key);
    }
    await expect(up).toHaveCount(0);
    await settle(page);
    expect(taken()).toBe(0);
    if (how === 'doubled Space') expect(await released(page)).toEqual([false, true]);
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
  await settle(page); // past the moment after it opened, when a key presses nothing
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

/** Windows with a field, and words above it. */
const WORDY = {
  'the delete window': async (page: Page) => {
    const panel = await deleteWindow(page);
    const field = panel.getByLabel('Type DELETE to confirm');
    return { panel, field, words: panel.getByText('It is final.') };
  },
  'a room’s panel': async (page: Page) => {
    const panel = await fellowshipPanel(page);
    const field = panel.getByLabel('Add a friend');
    return { panel, field, words: panel.getByText('Type the 8-letter code a friend gave you.') };
  },
};

for (const [name, open] of Object.entries(WORDY)) {
  test(`words dragged over in ${name} stay selected, and Escape closes`, async ({ page }) => {
    const { panel, field, words } = await open(page);
    await field.fill('DEL');
    // Still: the panel pops in.
    await panel.evaluate((d) => Promise.all(d.getAnimations().map((x) => x.finished)));
    const box = await words.boundingBox();
    if (!box) throw new Error('no words');
    await page.mouse.move(box.x + 2, box.y + 4);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 2, box.y + box.height - 4, { steps: 5 });
    await page.mouse.up();
    await settle(page);
    // The dialog holds the focus: the field would clear the selection, the page hears no Escape.
    await expect(panel).toBeFocused();
    expect(await page.evaluate(() => getSelection()?.toString())).not.toBe('');
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
  });
}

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
  await expect(panel.getByRole('button', { name: 'Back to the room' })).toBeFocused();
  await settle(page);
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

/** What opens a dialog, and that dialog's main button. */
const OPENERS = {
  '“5 minutes a day”': async (page: Page) => {
    await signedIn(page);
    await page.goto('/');
    await page.getByRole('button', { name: /^Daily goal/ }).click();
    const reached = page.getByRole('dialog', { name: '3 days' });
    return {
      opener: page.getByRole('button', { name: '5 minutes a day', exact: true }),
      dialog: reached,
      go: reached.getByRole('button', { name: 'Continue' }),
    };
  },
};

for (const [name, at] of Object.entries(OPENERS)) {
  test(`a doubled Enter on ${name} leaves what it opened open`, async ({ page }) => {
    const { opener, dialog, go } = await at(page);
    await opener.focus();
    await page.keyboard.press('Enter');
    await expect(go).toBeFocused();
    await page.keyboard.press('Enter');
    await settle(page);
    await expect(dialog).toBeVisible();
    // A press of its own closes it.
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
  });
}

test('a doubled Enter on the road line opens the journey and presses nothing on it', async ({
  page,
}) => {
  await signedIn(page, [], [], { unlocked: 6, runs: 3 });
  await page.goto('/signal-tower');
  await page.getByRole('button', { name: /^Chapter 1: / }).click();
  await settle(page); // the chapter’s panel has only just opened
  await page.getByRole('button', { name: /· your journey$/ }).focus();
  await page.keyboard.press('Enter');
  const journey = page.getByRole('region', { name: 'Your journey' });
  await expect(journey.getByRole('heading', { name: 'Your journey' })).toBeFocused();
  await page.keyboard.press('Enter');
  await settle(page);
  await expect(journey.getByRole('button', { expanded: true })).toHaveCount(1);
});

test('a held or doubled press on a panel’s Close doesn’t open it again', async ({ page }) => {
  await signedIn(page, [], [], { unlocked: 6, runs: 3 });
  await page.goto('/signal-tower');
  const opener = page.getByRole('button', { name: /^Chapter 1: / });
  const panel = page.getByRole('dialog', { name: 'Chapter 1: Embers' });
  const open = async () => {
    await settle(page);
    // One plain press works at once.
    await page.keyboard.press('Enter');
    await expect(panel.getByRole('button', { name: 'Close' })).toBeFocused();
    await settle(page);
  };
  await spaceReleases(page);
  await opener.focus();

  await open();
  await holdEnter(page);
  await expect(panel).toHaveCount(0);
  await expect(opener).toBeFocused();

  // Closed by Escape, nothing is doubled, though an Enter closed the one before.
  await open();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(panel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);

  for (const key of ['Enter', 'Space']) {
    await open();
    await page.keyboard.press(key);
    await page.keyboard.press(key);
    await expect(panel).toHaveCount(0);
    await expect(opener).toBeFocused();
  }
  expect(await released(page)).toEqual([false, true]);

  // The delete window too: its opener is on the page behind.
  await page.getByRole('link', { name: '← Square' }).click();
  await page.getByRole('link', { name: 'Settings' }).click();
  const remove = page.getByRole('button', { name: 'Delete my account' });
  const keep = page.getByRole('dialog', { name: 'Delete your account?' });
  await remove.focus();
  await page.keyboard.press('Enter');
  await keep.getByRole('button', { name: 'Keep my account' }).focus();
  await settle(page);
  await holdEnter(page);
  await expect(keep).toHaveCount(0);
  await expect(remove).toBeFocused();
});

test('a held Enter on a room panel’s way back doesn’t use the piece again', async ({
  page,
}, info) => {
  test.skip(info.project.name === 'phone', 'no keyboard on the phone');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signedIn(page);
  await page.goto('/house');
  const stage = page.locator('.corner__scene');
  await expect(stage).toHaveAttribute('data-at', '0,4');
  const room = page.getByRole('group', { name: /^Your room/ });
  await room.focus();
  // Along the floor to the desk; the last press is into it, to face it.
  for (const k of 'ddddddddwwww') await page.keyboard.press(k);
  await expect(stage).toHaveAttribute('data-at', '8,1');
  await page.keyboard.press('Enter');
  const panel = page.getByRole('dialog', { name: 'Ledger' });
  await expect(panel.getByRole('button', { name: '← Back to the room' })).toBeFocused();
  await settle(page);
  await holdEnter(page);
  await expect(room).toBeFocused();
  await expect(panel).toHaveCount(0);
});

test('after a tap, a title chosen by key keeps the focus and its ring', async ({
  page,
  hasTouch,
}) => {
  test.skip(!hasTouch, 'a finger: the phone project');
  await signedIn(page, [], [], null, [], { earned: ['overspeed'] });
  await page.goto('/house#trophies');
  const panel = page.getByRole('dialog');
  const title = panel.getByRole('radio', { name: 'the Quick-Eared' });
  await expect(title).toBeEnabled();
  await settle(page); // a room panel takes no finger just as it opens
  await panel.getByText('Your title', { exact: true }).tap();
  // By key from here: Tab to the titles, an arrow chooses one, which disables them while saving.
  await page.keyboard.press('Tab'); // from the panel itself: the way back comes first
  await page.keyboard.press('Tab'); // then the message icon (#1555)
  await page.keyboard.press('Tab');
  await expect(panel.getByRole('radio', { name: 'Your level’s title' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(title).toBeChecked();
  await expect(title).toBeEnabled();
  await expect(title).toBeFocused();
  expect(await title.evaluate((e) => e.matches(':focus-visible'))).toBe(true);
});

test('after a click on its words, the Keeper’s room still hears Escape and Tab', async ({
  page,
}) => {
  await signedIn(page);
  for (const rpc of ['is_admin', 'admin_listed'])
    await page.route(`**/rest/v1/rpc/${rpc}`, (route) => route.fulfill({ json: true }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Keeper’s room' }).click();
  const sheet = page.getByRole('dialog', { name: 'Keeper’s room' });
  const title = sheet.getByRole('heading', { name: 'Keeper’s room' });
  for (const key of ['Tab', 'Shift+Tab']) {
    await title.click();
    await page.keyboard.press(key);
    await expect(sheet.locator(':focus')).toHaveCount(1);
  }
  await title.click();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
});

for (const key of ['Enter', 'Space']) {
  test(`a doubled ${key} neither shuts the Keeper’s room nor opens it again`, async ({ page }) => {
    await signedIn(page);
    for (const rpc of ['is_admin', 'admin_listed'])
      await page.route(`**/rest/v1/rpc/${rpc}`, (route) => route.fulfill({ json: true }));
    await page.goto('/');
    const button = page.getByRole('button', { name: 'Keeper’s room' });
    const sheet = page.getByRole('dialog', { name: 'Keeper’s room' });
    const twice = async () => {
      await page.keyboard.press(key);
      await page.keyboard.press(key);
      await settle(page);
    };
    await spaceReleases(page);
    // Pressed before the drawing leaves, the room's own waiting line hides the page again (#1755).
    await expect(drawing(page)).toHaveCount(0);
    await button.focus();
    await twice();
    await expect(sheet).toBeVisible();
    await twice(); // on Close
    await expect(sheet).toHaveCount(0);
    await expect(button).toBeFocused();
    // Each doubled Space’s release is cancelled: Firefox would press on it.
    if (key === 'Space') expect(await released(page)).toEqual([false, true, false, true]);
  });
}

// Places with no room or station to name: the focus goes to what can be seen (#1194).
for (const path of ['/market', '/house', '/arena']) {
  test(`“Got it” by key on the card at ${path} leaves the focus on the way back, or the house’s title`, async ({
    page,
    isMobile,
  }) => {
    await signedIn(page, [], [], null, [], { guideSeen: [] });
    await page.goto(path);
    const done = page.getByRole('button', { name: 'Got it' });
    await done.focus();
    // Doubled, at once: the second doesn’t follow where the focus went.
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(done).toHaveCount(0);
    const back = page.getByRole('link', { name: '← Back to the square' });
    // The house's title comes first and shows on a wide screen: the focus is there, as on arrival.
    const title = path === '/house' && !isMobile;
    const spot = title ? page.getByRole('heading', { level: 1, name: 'Your House' }) : back;
    await expect(spot).toBeFocused();
    await expect(spot).toBeInViewport();
    if (title) {
      await page.keyboard.press('Tab');
      await expect(back).toBeFocused();
    }
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  });
}

// A screen left by key takes the focus somewhere that can be seen (#1194).
for (const [path, name] of [
  // The hall's own way back, not the one shown while the hall loads.
  ['/signal-tower', '← Square'],
  ['/market', '← Back to the square'],
  ['/settings', '← Back to the square'],
] as const) {
  test(`back to the square from ${path} by key leaves the focus on a way in`, async ({ page }) => {
    await signedIn(page);
    await page.goto(path);
    const back = page.getByRole('link', { name, exact: true });
    await back.focus();
    await page.keyboard.press('Enter');
    const ways = page.locator('.city__place');
    const way = path === '/settings' ? ways.first() : ways.and(page.locator(`[href="${path}"]`));
    await expect(way).toBeFocused();
    if (path !== '/settings') await expect(way.locator('.city__plaque')).toBeInViewport();
    // Doubled, at once: the second doesn’t go in again.
    await page.goto(path);
    await back.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(way).toBeFocused();
    await expect(page).toHaveURL(/:\d+\/$/);
  });
}

test('the square just loaded takes no focus', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  await expect(page.locator('.city__place').first()).toBeAttached();
  await expect(page.locator('body')).toBeFocused();
});

test('the Guidebook opened by key from Settings has the focus on its title', async ({ page }) => {
  await signedIn(page);
  await page.goto('/settings');
  await page.getByRole('link', { name: /Guidebook/ }).focus();
  await page.keyboard.press('Enter');
  const title = page.getByRole('heading', { level: 1, name: 'Guidebook' });
  await expect(title).toBeFocused();
  await expect(title).toBeInViewport();
});

/**
 * A press, `between`, and the press again; and whether it all came close enough together for the
 * guard: under 500 ms. `presses` counts those `between` makes too.
 */
async function twice(
  page: Page,
  press: () => Promise<void>,
  between: () => Promise<void>,
  presses = 2,
) {
  await page.evaluate(() => {
    const at: number[] = [];
    Object.assign(window, { at });
    // On the window, where the guard doesn't stop it: both presses have arrived.
    addEventListener('mousedown', (e) => at.push(e.timeStamp), true);
  });
  const at = () => page.evaluate(() => (window as unknown as { at: number[] }).at);
  await press();
  await between();
  await press();
  await expect.poll(async () => (await at()).length).toBe(presses);
  const times = await at();
  return (times[presses - 1] ?? 0) - (times[0] ?? 0) < 500;
}

/**
 * On a slow machine the second press can come later than a double tap, and then it rightly counts:
 * `play` starts over, in a context with nothing left from the last go, and says if it was quick.
 */
async function untilQuick(browser: Browser, play: (page: Page) => Promise<boolean>) {
  for (let go = 0; go < 5; go++) {
    const context = await browser.newContext();
    if (await play(await context.newPage()).finally(() => context.close())) return;
  }
  throw new Error('the two presses never came within half a second');
}

// The card is no window, and what it lies on differs (#1352 play): a button, a way in, the room.
for (const [path, width, height] of [
  ['/arena', 0, 0],
  ['/house', 360, 640],
  ['/notice-board', 1280, 800],
  ['/caravanserai', 360, 640],
] as const) {
  test(`a double tap on “Got it” at ${path} presses nothing under the card`, async ({
    browser,
    hasTouch,
  }) => {
    test.setTimeout(60_000);
    await untilQuick(browser, async (page) => {
      if (width) await page.setViewportSize({ width, height });
      await signedIn(page, [], [], null, [], { guideSeen: [] });
      await page.goto(path);
      const done = page.getByRole('button', { name: 'Got it' });
      await expect(done).toBeVisible();
      await page.evaluate(() => {
        const seen = window as unknown as { clicks: number };
        seen.clicks = 0;
        document.addEventListener('click', () => seen.clicks++);
      });
      const box = await done.boundingBox();
      if (!box) throw new Error('no button');
      const spot = [box.x + box.width / 2, box.y + box.height / 2] as const;
      const press = () => (hasTouch ? page.touchscreen.tap(...spot) : page.mouse.click(...spot));
      // The card is gone between the two, as for a finger: taps with no gap at all can be dropped.
      if (!(await twice(page, press, () => expect(done).toHaveCount(0)))) return false;
      expect(await page.evaluate(() => (window as unknown as { clicks: number }).clicks)).toBe(1);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole('dialog')).toHaveCount(0);
      return true;
    });
  });
}

// With a window beneath the one closed, the second tap lands on that one (#1352 review).
for (const [width, height, text] of [
  [0, 0, 100],
  [667, 320, 100],
  [320, 480, 200],
  [375, 667, 200],
  [568, 320, 100],
  [568, 320, 200],
] as const) {
  test(`a double tap on a level-up’s Continue leaves the rank untaken ${width} ${text}`, async ({
    browser,
    hasTouch,
  }) => {
    test.setTimeout(120_000);
    await untilQuick(browser, async (page) => {
      if (width) await page.setViewportSize({ width, height });
      const { up, rank, taken } = await levelUpOverRank(page);
      await page.evaluate((t) => (document.documentElement.style.fontSize = `${t}%`), text);
      const go = up.getByRole('button', { name: 'Continue' });
      await go.scrollIntoViewIfNeeded();
      const box = await go.boundingBox();
      const take = await rank.getByRole('button', { name: 'Take the rank' }).boundingBox();
      if (!box || !take) throw new Error('no button');
      // Low on it: there a short screen has the two buttons over each other.
      const spot = [box.x + box.width / 2, box.y + box.height * 0.8] as const;
      const press = () => (hasTouch ? page.touchscreen.tap(...spot) : page.mouse.click(...spot));
      if (!(await twice(page, press, () => expect(up).toHaveCount(0)))) return false;
      await settle(page);
      expect(taken()).toBe(0);
      await expect(rank).toBeVisible();
      return true;
    });
  });
}

// What a key closes wasn’t closed by a tap, though a tap came just before (#1352 review).
test('after a tap and Escape, a tap on the same spot arrives', async ({ page, hasTouch }) => {
  await signedIn(page);
  await page.goto('/house#ledger');
  const panel = page.getByRole('dialog', { name: 'Ledger' });
  // The opening drawing gone, and the panel there and past its first moment.
  await expect(drawing(page)).toHaveCount(0);
  await expect(panel).toBeVisible();
  await expect(page.locator('.room-panel--opening')).toHaveCount(0);
  const box = await panel.getByRole('heading').first().boundingBox();
  if (!box) throw new Error('no words');
  const spot = [box.x + box.width / 2, box.y + box.height / 2] as const;
  await page.evaluate(() => {
    const seen = window as unknown as { clicks: number };
    seen.clicks = 0;
    document.addEventListener('click', () => seen.clicks++);
  });
  const press = () => (hasTouch ? page.touchscreen.tap(...spot) : page.mouse.click(...spot));
  await press();
  // A tap on plain words drops the focus to the page and the panel takes it back a task later, where
  // Escape is heard: no person’s key comes sooner (#1394).
  const count = () => page.evaluate(() => (window as unknown as { clicks: number }).clicks);
  await expect.poll(count).toBe(1);
  await expect.poll(() => panel.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await expect(panel.getByRole('button', { name: 'Back to the room' })).toBeFocused();
  await page.keyboard.press('Escape');
  await press();
  await expect(panel).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { clicks: number }).clicks)).toBe(2);
});

// The focus leaves the button and Escape comes before it is brought back, in one go (#1698).
test('Escape is heard before the focus is back in the dialog', async ({ page }) => {
  await signedIn(page);
  await page.goto('/house#ledger');
  const panel = page.getByRole('dialog', { name: 'Ledger' });
  await expect(page.locator('.room-panel--opening')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: /Back to the room/ })).toBeFocused();
  await page.evaluate(() => {
    (document.activeElement as HTMLElement).blur();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  await expect(panel).toHaveCount(0);
});

// Its button gone, the dialog holds the focus itself: that Escape was heard, so none is sent after it.
test('a held Escape on the dialog itself is heard once', async ({ page }) => {
  await signedIn(page);
  await page.goto('/house#ledger');
  const panel = page.getByRole('dialog', { name: 'Ledger' });
  await expect(page.locator('.room-panel--opening')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: /Back to the room/ })).toBeFocused();
  // Any other control in the window: it takes the focus, then it is gone.
  await panel.evaluate((dialog) => {
    const other = dialog.querySelectorAll<HTMLElement>('button, a[href]')[1];
    other?.focus();
    other?.remove();
  });
  await expect(panel).toBeFocused();
  const heard = await panel.evaluate((dialog) => {
    let keys = 0;
    // Stops a dialog that hears its own copy without end.
    const count = (e: Event) => ++keys > 20 && e.stopImmediatePropagation();
    document.addEventListener('keydown', count, true);
    dialog.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, repeat: true }),
    );
    return keys;
  });
  expect(heard).toBe(1);
});

// A link that changes screen leaves nothing to the second tap (#1194): the dock's Quests went on
// to a quest, the walk to a sign, and the Guidebook's way back.
for (const { name, from, to, press } of [
  {
    name: 'Quests in the dock',
    from: '/',
    to: /\/notice-board$/,
    press: (page: Page) => page.getByRole('link', { name: /^Quests, the Notice Board/ }),
  },
  {
    name: 'the Market’s sign, after the walk',
    from: '/',
    to: /\/market$/,
    press: (page: Page) => page.locator('a.city__place--market .city__plaque'),
  },
  {
    name: 'the Guidebook’s way back',
    from: '/guidebook',
    to: /:\d+\/$/,
    press: (page: Page) => page.getByRole('link', { name: '← Back to the square' }),
  },
]) {
  test(`a double tap on ${name} presses nothing on the next screen`, async ({
    browser,
    hasTouch,
  }) => {
    test.skip(!hasTouch && from === '/' && name.startsWith('Quests'), 'the dock is a phone’s');
    test.setTimeout(60_000);
    await untilQuick(browser, async (page) => {
      await page.setViewportSize({ width: 390, height: 844 });
      // A price may lie under the second tap: with too little gold it is disabled, gets no
      // mousedown to count, and would press nothing with no guard at all (#1080).
      await signedIn(page, [], [], null, [], { gold: 900 });
      await page.goto(from);
      const link = press(page);
      await link.scrollIntoViewIfNeeded();
      // A sign is still coming into view as the square arrives.
      await link.click({ trial: true });
      const box = await link.boundingBox();
      if (!box) throw new Error('no link');
      let spot = [box.x + box.width / 2, box.y + box.height / 2] as [number, number];
      await page.evaluate(() => {
        const seen = window as unknown as { clicks: number };
        seen.clicks = 0;
        document.addEventListener('click', () => seen.clicks++);
      });
      const clicks = () => page.evaluate(() => (window as unknown as { clicks: number }).clicks);
      const tap = () => (hasTouch ? page.touchscreen.tap(...spot) : page.mouse.click(...spot));
      const arrived = async () => {
        await expect(page).toHaveURL(to);
        await expect(page.locator('main h1')).toBeAttached();
      };
      if (!(await twice(page, tap, arrived))) return false;
      expect(await clicks()).toBe(1);
      await expect(page).toHaveURL(to);
      // A tap elsewhere works at once.
      spot = [4, 420];
      await tap();
      await expect.poll(clicks).toBe(2);
      return true;
    });
  });
}

// The step up is a button, not a link: the way to the square comes under its second tap (#1194).
for (const [url, step] of [
  ['/signal-tower?open=koch', '← Tower hall'],
  ['/caravanserai?open=lesson', '← Caravanserai'],
] as const) {
  test(`a double tap on “${step}” stays in the hall`, async ({ browser, hasTouch }) => {
    test.setTimeout(60_000);
    await untilQuick(browser, async (page) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await signedIn(page);
      await page.goto(url);
      const back = page.getByRole('button', { name: step });
      const box = await back.boundingBox();
      if (!box) throw new Error('no way back');
      const spot = [box.x + box.width / 2, box.y + box.height / 2] as const;
      const press = () => (hasTouch ? page.touchscreen.tap(...spot) : page.mouse.click(...spot));
      if (!(await twice(page, press, () => expect(back).toHaveCount(0)))) return false;
      await expect(page).toHaveURL(new RegExp(`${url.split('?')[0]}(\\?.*)?$`));
      return true;
    });
  });
}

// With gold for the price under the finger, the button is live. CDP stamps the presses, and the guard
// reads the stamp: the second comes 400 ms (then 700 ms) on, however slow the machine (#1080).
test('a double tap on the Market’s sign buys nothing, a later tap on the price does', async ({
  page,
  hasTouch,
}) => {
  test.skip(safari, 'stamped through Chromium’s own protocol');
  await page.setViewportSize({ width: 390, height: 844 });
  await signedIn(page, [], [], null, [], { gold: 900 });
  let buys = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/rpc/buy_item')) buys++;
  });
  const cdp = await page.context().newCDPSession(page);
  // `guarded`: stopped by the sign’s guard. `taken`: the price takes it.
  for (const [gap, guarded, taken] of [
    [400, true, false],
    // Past the sign’s half second, but in the stall’s first second (#1695).
    [700, false, false],
    [2000, false, true],
  ] as const) {
    await page.goto('/');
    const link = page.locator('a.city__place--market .city__plaque');
    await link.scrollIntoViewIfNeeded();
    await link.click({ trial: true });
    const box = await link.boundingBox();
    if (!box) throw new Error('no link');
    // Left on the sign's board, where the first price comes to lie: a mouse, unlike a finger, isn’t
    // drawn to a button it just misses. The air above the board, beside the badge, is no part of
    // the sign (#1594).
    const spot = { x: box.x + box.width * 0.2, y: box.y + box.height * 0.45 };
    await page.evaluate(() => {
      const clicks: [boolean, boolean][] = [];
      Object.assign(window, { clicks });
      // Heard after the guard, which cancels what it stops.
      addEventListener(
        'click',
        (e) => clicks.push([!!(e.target as Element).closest('.market__buy'), e.defaultPrevented]),
        true,
      );
    });
    const clicks = () =>
      page.evaluate(() => (window as unknown as { clicks: [boolean, boolean][] }).clicks);
    const tap = (at: number) => {
      const timestamp = at / 1000;
      const mouse = { ...spot, button: 'left', clickCount: 1, timestamp } as const;
      // The finger’s two are sent together: a stalled page mustn’t make a long press of them.
      return hasTouch
        ? Promise.all([
            cdp.send('Input.dispatchTouchEvent', {
              type: 'touchStart',
              touchPoints: [spot],
              timestamp,
            }),
            cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp }),
          ])
        : cdp
            .send('Input.dispatchMouseEvent', { type: 'mousePressed', ...mouse })
            .then(() => cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...mouse }));
    };
    const first = Date.now();
    await tap(first);
    await expect(page.locator('.market__buy').first()).toBeEnabled();
    await tap(first + gap);
    // The second click was on a price, and the sign’s guard stopped it or let it be.
    await expect.poll(async () => (await clicks())[1]).toEqual([true, guarded]);
    if (taken) {
      await expect.poll(() => buys).toBe(1);
    } else {
      // Long enough for a purchase to be asked for.
      await page.waitForTimeout(600);
      expect(buys).toBe(0);
      await expect(page.getByText('900 gold', { exact: true })).toBeVisible();
    }
  }
});

for (const what of ['a tap elsewhere', 'a key press'] as const)
  test(`${what} ends a double tap: the next on the first spot arrives`, async ({
    browser,
    hasTouch,
  }) => {
    test.setTimeout(60_000);
    await untilQuick(browser, async (page) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await signedIn(page);
      await page.goto('/signal-tower?open=koch');
      const back = page.getByRole('button', { name: '← Tower hall' });
      const box = await back.boundingBox();
      if (!box) throw new Error('no way back');
      const spot = [box.x + box.width / 2, box.y + box.height / 2] as const;
      const tap = (x: number, y: number) =>
        hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
      const between = async () => {
        await expect(back).toHaveCount(0);
        if (what === 'a key press') await page.keyboard.press('Tab');
        else await tap(4, 420);
      };
      // A key press is no mouse press, so it isn't counted.
      const presses = what === 'a key press' ? 2 : 3;
      if (!(await twice(page, () => tap(...spot), between, presses))) return false;
      // The hall’s way to the square lies there.
      await expect(page).toHaveURL(/:\d+\/$/);
      return true;
    });
  });

// The house makes room for its card, and takes it back as a tap elsewhere closes it (#1029).
test('a double tap that closes the house’s card presses nothing that moved under it', async ({
  browser,
  hasTouch,
}) => {
  test.setTimeout(60_000);
  await untilQuick(browser, async (page) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signedIn(page, [], [], null, [], { guideSeen: [] });
    await page.goto('/house');
    const card = page.locator('.first-visit');
    await expect(card).toBeVisible();
    // With the card up this is by “The roof…”; with it gone, the way back is here.
    const spot = [80, 60] as const;
    const press = () => (hasTouch ? page.touchscreen.tap(...spot) : page.mouse.click(...spot));
    if (!(await twice(page, press, () => expect(card).toHaveCount(0)))) return false;
    await expect(page).toHaveURL(/\/house$/);
    return true;
  });
});
