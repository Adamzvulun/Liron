import type { Page } from '@playwright/test';
import { expect, fadesDone, lineEndsSoon, roundOver, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { openStation } from './inn.ts';
import { lateServer, waiting, type LateServer } from './late-server.ts';
import { ADAM, playArabic, startArabic, WORDS } from './two-accounts.ts';

// A round whose save gets no answer at all says so after about 15 seconds, and the send goes on
// (#1887). The page’s clock is moved, not waited for: the app counts with its own timers, and the
// held answer is the test’s to give.

const NOT_SAVED = /Not saved yet/;
const KEPT = /^Not saved yet\. It’s kept on this device/;
const KEEP_OPEN = /^Not saved yet\. Keep this page open/;
const SAVED = 'It’s saved now.';

test.describe.configure({ timeout: 75_000 });

const alarm = (page: Page) => page.getByRole('alert').filter({ hasText: NOT_SAVED });
// A result’s own box says “Save now”: “Try again” there is the round’s or trial’s.
const saveNow = (page: Page) => page.getByRole('button', { name: 'Save now', exact: true });
const next = (page: Page) => page.getByRole('button', { name: /^Next: / });

type Said = Record<'unsaved' | 'saved', { came: number; most: number }>;

/** Counts how often each line came, however briefly, and how many of it were there at once. */
const listen = (page: Page) =>
  page.addInitScript(() => {
    const lines = { unsaved: 'Not saved yet', saved: 'It’s saved now' };
    const said = { unsaved: { came: 0, most: 0 }, saved: { came: 0, most: 0 } };
    const there = { unsaved: 0, saved: 0 };
    Object.assign(window, { said });
    new MutationObserver(() => {
      for (const key of ['unsaved', 'saved'] as const) {
        const n = (document.body?.textContent.split(lines[key]).length ?? 1) - 1;
        if (n && !there[key]) said[key].came++;
        said[key].most = Math.max(said[key].most, n);
        there[key] = n;
      }
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
const said = (page: Page) => page.evaluate(() => (window as never as { said: Said }).said);

/**
 * Where each button is, to see that a line moves none: on the `screen` (under a finger), or on the
 * `page`, whatever was scrolled meanwhile.
 */
async function buttons(page: Page, on: 'screen' | 'page') {
  await fadesDone(page);
  return page.locator('main button').evaluateAll(
    (all, on) =>
      all.map((b) => {
        const r = b.getBoundingClientRect();
        const y = r.y + (on === 'page' ? scrollY : 0);
        return `${b.textContent} at ${Math.round(r.x)},${Math.round(y)}`;
      }),
    on,
  );
}

/**
 * From a result whose save is out: the way on by 5 s, not a word by 9 s, and by about 15 s one box
 * that says `words`, offers no “Save now” (there is nothing it could do) and moves no button.
 */
async function saysItWaits(page: Page, words: RegExp) {
  await expect(page.getByText(NOT_SAVED)).toHaveCount(0);
  const had = (await said(page)).unsaved.came; // from an earlier round of the same page
  await page.clock.runFor(5000);
  await expect(next(page), 'the way on, while the save is out').toBeVisible();
  await page.clock.runFor(4000);
  expect((await said(page)).unsaved.came, 'nothing said by 9 s').toBe(had);
  const before = await buttons(page, 'screen');
  const placed = await buttons(page, 'page');
  await page.clock.runFor(8000);
  await expect(alarm(page), 'said by about 15 s').toHaveText(words, { timeout: 2000 });
  await expect(page.getByText(NOT_SAVED)).toHaveCount(1);
  await expect(saveNow(page)).toHaveCount(0);
  expect(await buttons(page, 'screen'), 'no button moved as it came').toEqual(before);
  await next(page).click({ trial: true }); // nothing lies over it
  return placed;
}

/** A short Codebook round from its start card or its result, every word copied wrong. */
async function codebook(page: Page, button = 'Start a round') {
  await page.getByRole('button', { name: button }).click();
  for (let i = 1; i <= 3; i++) {
    await expect(page.getByText(`Word ${i} of 3 · type what you heard`)).toBeVisible({
      timeout: 10_000,
    });
    await page.keyboard.press('a');
    await page.keyboard.press('Enter');
    await expect(page.getByText(/^Right\.|You copied A\./)).toBeVisible();
    await page.keyboard.press('Enter');
  }
  await expect(page.getByText('Round finished')).toBeVisible();
}

const OPERATOR = { unlocked: 24, met: [...'KMURESNAPTLWI.JZ=FOY,VG5'], trials: [1, 2] };

/** At the Codebook’s start card; `scores` are the rounds recorded for friends. */
async function atTheCodebook(page: Page, server: LateServer) {
  const calls: { fn: string; args: unknown }[] = [];
  server.setState(ADAM, 'morse', OPERATOR);
  await lineEndsSoon(page, 0.2);
  await listen(page);
  await page.clock.install();
  await signedIn(page, [], [], null, [], { fellowship: { calls } });
  await server.use(page);
  await page.goto('/signal-tower?open=words&run=short');
  return () =>
    calls
      .filter((c) => c.fn === 'record_round_score')
      .map((c) => (c.args as { p_session: string }).p_session);
}

test('Codebook: a save answered after 20 s says it waits, then counts, pays, is said and scores, each once', async ({
  page,
}) => {
  const server = lateServer();
  const scores = await atTheCodebook(page, server);
  server.pays = { contracts: ['habit-sessions'], level: 4 };
  server.hangSaves = true;
  await codebook(page);
  const placed = await saysItWaits(page, KEPT);
  await page.clock.runFor(3000);
  expect(server.attempts, 'sent once, and still out').toHaveLength(1);
  expect(server.applied).toEqual([]);
  expect(scores()).toEqual([]);

  server.answer();
  const levelUp = page.getByRole('dialog', { name: 'Level 4' });
  await expect(levelUp).toBeVisible();
  await page.clock.runFor(1000); // a dialog’s first moment takes no press (#1194)
  await levelUp.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('status').filter({ hasText: SAVED })).toBeVisible();
  await expect(page.getByText(NOT_SAVED)).toHaveCount(0);
  await expect(page.getByText(/Daily contract done/)).toHaveCount(1);
  await expect.poll(scores).toEqual([server.applied[0]?.p_session]);
  await expect.poll(() => waiting(page)).toEqual([]);
  expect(await buttons(page, 'page'), 'no button moved as it went').toEqual(placed);

  // Past the app’s own minute for another try: nothing is sent, paid or said again.
  await page.clock.runFor(65_000);
  expect(server.attempts).toHaveLength(1);
  expect(server.applied).toHaveLength(1);
  expect(scores()).toHaveLength(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await said(page)).toEqual({ unsaved: { came: 1, most: 1 }, saved: { came: 1, most: 1 } });
});

test('Arabic, small screen: with the save out the way on is there, and leaving loses nothing', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const server = lateServer();
  await listen(page);
  await page.clock.install();
  await signedIn(page, [], [], null, WORDS);
  await server.use(page);
  await startArabic(page);
  server.hangSaves = true;
  await playArabic(page);
  await saysItWaits(page, KEPT);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  // Its place is below the fold here, so it waits at the bottom edge until scrolled to.
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await expect(alarm(page)).toBeInViewport({ ratio: 1 });
  // The keyboard’s focus comes out from under it (WCAG 2.4.11): “Next:” is put right there first.
  await page.getByRole('button', { name: 'Practice again' }).focus();
  await next(page).evaluate((el) =>
    scrollBy({ top: el.getBoundingClientRect().bottom - innerHeight, behavior: 'instant' }),
  );
  await page.keyboard.press('Tab');
  await expect(next(page)).toBeFocused();
  const under = async () => {
    const [button, box] = [await next(page).boundingBox(), await alarm(page).boundingBox()];
    if (!button || !box) throw new Error('not on the page');
    return button.y >= box.y && button.y + button.height <= box.y + box.height + 12;
  };
  await expect.poll(under, '“Next:” wholly under the box').toBe(false);

  // Back to the hall and to the same table: it goes on from the round just played.
  await page.getByRole('button', { name: '← Caravanserai' }).click();
  await expect(async () => {
    await page.clock.runFor(2000);
    await openStation(page, 'Courtyard', /The scribe’s table/);
  }).toPass({ timeout: 20_000 });
  const practice = page.getByRole('button', { name: 'Practice', exact: true });
  await expect(async () => {
    await page.clock.runFor(2000);
    await expect(practice).toBeVisible({ timeout: 200 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Start from the beginning' })).toHaveCount(0);

  server.answer();
  await expect.poll(() => server.applied.length).toBe(1);
  await expect.poll(() => waiting(page)).toEqual([]);
  await page.clock.runFor(65_000);
  expect(server.attempts).toHaveLength(1);
  await expect(page.getByText(NOT_SAVED)).toHaveCount(0);
});

// Guards what works today: the round waits on the device from before it is sent.
test('a save never answered, then a reload with the connection back: applied exactly once', async ({
  page,
}) => {
  const server = lateServer();
  await atTheCodebook(page, server);
  server.hangSaves = true;
  await codebook(page);
  await page.clock.runFor(20_000);
  expect(server.applied).toEqual([]);

  server.hangSaves = false; // the next send gets through; the first is still out
  await page.reload();
  await expect.poll(() => server.applied.length).toBe(1);
  await expect.poll(() => waiting(page)).toEqual([]);
  // The first one reaches the database at last: it has that round already.
  server.answer();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start a round' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(server.applied).toHaveLength(1);
  expect(server.attempts.map((a) => a.p_session)).toEqual(
    Array(2).fill(server.applied[0]?.p_session),
  );
});

test('a slow save says nothing, a failed one says it once, and a hung one that fails offers “Save now”', async ({
  page,
}) => {
  const server = lateServer();
  server.setState(ADAM, 'morse', { unlocked: 2, met: ['K', 'M'], runs: 1 });
  await listen(page);
  await page.clock.install();
  await signedIn(page);
  await server.use(page);
  await page.goto('/signal-tower?open=recognition&run=short');
  const round = async (button = 'Play again') => {
    await page.getByRole('button', { name: button }).click();
    await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
    await page.getByLabel('Letter keys').getByRole('button', { name: 'K', exact: true }).click();
    await roundOver(page);
    await expect(page.getByText('points', { exact: true })).toBeVisible();
  };
  const savedNow = page.getByRole('status').filter({ hasText: SAVED });
  const withButton = async () => {
    await expect(alarm(page)).toHaveText(KEPT);
    await expect(saveNow(page)).toHaveCount(1);
    await expect(page.getByText(NOT_SAVED)).toHaveCount(1);
  };

  await test.step('answered after 8 s: nothing, then or later', async () => {
    server.hangSaves = true;
    await round('Start round');
    await page.clock.runFor(8000);
    server.answer();
    await expect.poll(() => waiting(page)).toEqual([]);
    await page.clock.runFor(20_000);
    expect((await said(page)).unsaved.came).toBe(0);
  });

  await test.step('failed outright: today’s words, and “Save now”, still once 20 s on', async () => {
    server.refuseSaves = true;
    await round();
    await withButton();
    await page.clock.runFor(20_000);
    await withButton();
    server.refuseSaves = false;
    await saveNow(page).click();
    await expect(savedNow).toBeVisible();
    expect(server.applied).toHaveLength(2);
  });

  await test.step('hung, then failed: the same box gets its button', async () => {
    server.hangSaves = true;
    await round();
    await saysItWaits(page, KEPT);
    server.refuseSaves = true;
    server.answer();
    await expect(saveNow(page)).toBeVisible();
    await withButton();
    server.refuseSaves = false;
    await saveNow(page).click();
    await expect(savedNow).toBeVisible();
    await expect(page.getByText(NOT_SAVED)).toHaveCount(0);
    expect(server.applied).toHaveLength(3);
  });

  await test.step('hung on a device that can’t keep it: it says to keep the page open', async () => {
    await page.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (this === localStorage) throw new DOMException('full', 'QuotaExceededError');
        write.call(this, key, value);
      };
    });
    server.hangSaves = true;
    await round();
    await page.clock.runFor(17_000);
    await expect(alarm(page)).toHaveText(KEEP_OPEN, { timeout: 2000 });
    await expect(page.getByText(/kept on this device/)).toHaveCount(0);
    await expect(saveNow(page)).toHaveCount(0);
    server.answer();
    await expect(savedNow).toBeVisible();
    await expect(page.getByText(NOT_SAVED)).toHaveCount(0);
    expect(server.applied).toHaveLength(4);
  });
});
