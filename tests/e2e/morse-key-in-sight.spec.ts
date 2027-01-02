import type { Locator, Page } from '@playwright/test';
import { codeFor } from '../../src/subjects/morse/code.ts';
import { safari } from './engine.ts';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { wireRelay } from './fake-realtime.ts';
import { friendCard, signedIn } from './fake-supabase.ts';
import { messageServer } from './message-server.ts';
import { movableClock, moveClock } from './moved-clock.ts';

// The key is in sight wherever a player keys (#1557, docs/design/morse-key-v0): the key, the
// letter to key now, what the tower read and Done stand on one screen with no scroll, and a long
// text moves along instead of pushing the key down. Also here: what a thumb that slips off the key,
// or the message form, must not lose.

const KOCH = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
const beginner = { unlocked: 6, met: [...'KMURES'], trials: [], sending: { drills: 0, ditMs: 60 } };
const listener = {
  unlocked: 41,
  met: [...KOCH],
  trials: [1, 2, 3, 4, 5],
  ranks: ['listener'],
  sending: { drills: 20, ditMs: 60 },
};

// What the player looks at while keying.
const key = (page: Page) => page.getByRole('button', { name: /Morse key/ });
const letter = (page: Page) => page.locator('.send__char.is-current');
const tower = (page: Page) => page.locator('.send__desk .send__read');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const done = (page: Page) => button(page, 'Done');
/** The four things of #1557, where there is a line to key. */
const desk = (page: Page) => ({
  key: key(page),
  'letter to key': letter(page),
  'what the tower read': tower(page),
  Done: done(page),
});

/** Which of `parts` isn't whole on the screen as it stands, or has something over it. */
async function hidden(parts: Record<string, Locator>) {
  const found: string[] = [];
  for (const [name, part] of Object.entries(parts)) {
    const n = await part.count();
    if (n !== 1) {
      found.push(`${name}: ${n} on the page`);
      continue;
    }
    const fault = await part.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const span = (a: number, b: number) => `${Math.round(a)} to ${Math.round(b)}`;
      const at = `x ${span(r.left, r.right)}, y ${span(r.top, r.bottom)} on ${innerWidth}x${innerHeight}`;
      if (
        r.top < -0.5 ||
        r.left < -0.5 ||
        r.bottom > innerHeight + 0.5 ||
        r.right > innerWidth + 0.5
      )
        return `off the screen (${at})`;
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      // The middle and just inside each side: a part cut off by its window fails at that side.
      for (const [px, py] of [
        [x, y],
        [x, r.top + 2],
        [x, r.bottom - 2],
        [r.left + 2, y],
        [r.right - 2, y],
      ] as const) {
        const over = document.elementFromPoint(px, py);
        if (!el.contains(over)) return `covered by "${over?.getAttribute('class')}" (${at})`;
      }
      return '';
    });
    if (fault) found.push(`${name}: ${fault}`);
  }
  return found;
}

/** The faults once the screen has had a moment to settle (a resize, or the text gliding). */
async function settled(page: Page, check: () => Promise<string[]>) {
  let found = await check();
  for (let i = 0; i < 6 && found.length; i++) {
    await page.waitForTimeout(200);
    found = await check();
  }
  return found;
}

async function openDrill(page: Page, state: object = beginner) {
  await signedIn(page, [], [], state);
  await page.goto('/signal-tower?open=sending');
  await button(page, 'Sit at the key').click();
  await expect(letter(page)).toBeVisible();
}

async function openLamp(page: Page) {
  // The same ten words every time, long ones: LIVE YEAR PLACE KNOW WORK and so on.
  await page.addInitScript(() => (Math.random = () => 0.99));
  await signedIn(page, [], [], listener);
  await page.goto('/signal-tower?open=lamp');
  await button(page, 'Work the lamp').click();
  await expect(letter(page)).toBeVisible();
}

/** One short press, then Done: not what was asked, so it moves a contact on. */
async function garble(page: Page) {
  await page.keyboard.press('Space', { delay: 80 });
  await done(page).click();
}

// Keying with exact times.

const DIT = 60;

/**
 * Keys letters on the space bar, each press and release stamped with its planned time, as in
 * forty-winters.spec.ts, so a busy machine can't turn a dit into a dah. Ends with a letter gap.
 */
async function hand(page: Page) {
  const cdp = safari ? null : await page.context().newCDPSession(page);
  const send = async (type: 'keyDown' | 'keyUp', at: number) => {
    const wait = at - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    if (!cdp) return page.keyboard[type === 'keyDown' ? 'down' : 'up']('Space');
    await cdp.send('Input.dispatchKeyEvent', {
      type,
      key: ' ',
      code: 'Space',
      windowsVirtualKeyCode: 32,
      ...(type === 'keyDown' ? { text: ' ' } : {}),
      timestamp: at / 1000,
    });
  };
  return async (letters: string) => {
    let at = Date.now() + 20;
    for (const c of letters) {
      for (const element of codeFor(c) ?? '') {
        await send('keyDown', at);
        at += element === '.' ? DIT : 3 * DIT;
        await send('keyUp', at);
        at += DIT;
      }
      at += 3 * DIT;
    }
    const rest = at - Date.now();
    if (rest > 0) await page.waitForTimeout(rest);
  };
}

/** Notes where the key stands at every press. */
const watchKey = (page: Page) =>
  page.evaluate(() => {
    const at: string[] = [];
    Object.assign(window, { keyAt: at });
    addEventListener(
      'keydown',
      (e) => {
        const r = document.querySelector('[aria-label^="Morse key"]')?.getBoundingClientRect();
        if (e.code === 'Space' && r)
          at.push([r.x, r.y, r.width, r.height].map(Math.round).join(' '));
      },
      true,
    );
  });
/** Every place the key stood in (x y width height): one, if it never moved. */
const keyStood = (page: Page) =>
  page.evaluate(() => [...new Set((window as unknown as { keyAt: string[] }).keyAt)]);

// The tightest phone, held upright.
test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });

test('the Lamp Signal on the smallest phone: key, letter, reading and Done on one screen, and they stay as the words move along (#1557)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openLamp(page);
  const text = ((await page.locator('.send__target').getAttribute('aria-label')) ?? '')
    .replace('Key: ', '')
    .replaceAll(' ', '');
  // A page wider than the phone is zoomed out there, which would pass the checks below.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect(await settled(page, () => hidden(desk(page))), 'before the first press').toEqual([]);
  // Nothing keyed yet: Done is there, shut.
  await expect(done(page)).toBeDisabled();

  await test.step('buttons are thumb-sized, and Done stands clear of the key', async () => {
    const boxes = [];
    for (const part of [
      button(page, 'Start over'),
      button(page, 'Hear it'),
      done(page),
      key(page),
    ]) {
      const box = await part.boundingBox();
      if (!box) throw new Error('a button is missing');
      expect.soft(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(43.5);
      boxes.push(box);
    }
    const [, hear, last, pad] = boxes;
    if (!hear || !last || !pad) throw new Error('four boxes');
    // A thumb that slips off the bottom of the key lands on Hear it, which loses nothing (#1598).
    const [x, y] = [pad.x + pad.width / 2, pad.y + pad.height + 30];
    expect(
      x >= hear.x && x <= hear.x + hear.width && y >= hear.y && y <= hear.y + hear.height,
      'Hear it is under the middle of the key',
    ).toBe(true);
    const apart = Math.max(
      pad.x - (last.x + last.width),
      last.x - (pad.x + pad.width),
      pad.y - (last.y + last.height),
      last.y - (pad.y + pad.height),
    );
    expect(apart, 'Done from the key').toBeGreaterThanOrEqual(15.5);
  });

  await watchKey(page);
  const keyIn = await hand(page);
  const letters = page.locator('.send__char');
  const currentAt = () =>
    letters.evaluateAll((all) => all.findIndex((e) => e.classList.contains('is-current')));
  const lost: string[] = [];
  // Several rows: enough that the first one has to leave.
  for (let i = 0; i < 20 && !lost.length; i++) {
    await keyIn(text[i] ?? '');
    await expect.poll(currentAt, { message: `after letter ${i + 1}` }).toBeGreaterThan(i);
    const now = await settled(page, () =>
      hidden({ key: key(page), 'letter to key': letter(page) }),
    );
    lost.push(...now.map((fault) => `after letter ${i + 1}, ${fault}`));
  }
  expect(lost).toEqual([]);
  expect(await keyStood(page), 'the key, at every press').toHaveLength(1);
  expect(await settled(page, () => hidden(desk(page)))).toEqual([]);
  expect(
    await hidden({ 'first letter': letters.first() }),
    'the first row has made way',
  ).not.toEqual([]);

  await button(page, 'Start over').click();
  await expect(letters.first()).toHaveClass(/is-current/);
  await expect(done(page)).toBeDisabled();
  expect(await settled(page, () => hidden(desk(page))), 'after Start over').toEqual([]);
});

/** The drill on the table: its save fails while the next line is being keyed (#1698). */
async function failsWhileYouKey(page: Page) {
  await page.goto('/signal-tower?open=sending');
  await button(page, 'Sit at the key').click();
  await expect(letter(page)).toBeVisible();
  // The save of the drill is slow, and then fails: the next drill is on the table by then.
  let fail: (() => Promise<void>) | undefined;
  await page.route('**/rest/v1/rpc/save_session_on', (route) => {
    fail = () => route.fulfill({ status: 500, json: { message: 'down' } });
  });
  await pastDoubleTap(page);
  await garble(page);
  const another = button(page, 'Key another');
  await expect(another).toBeVisible();
  await pastDoubleTap(page);
  await another.click();
  await expect(letter(page)).toBeVisible();
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  const startOver = button(page, 'Start over');
  const stand = async () => ({
    key: await key(page).boundingBox(),
    startOver: (await startOver.boundingBox())?.y,
  });
  const fresh = await stand();
  await pastDoubleTap(page);
  await key(page).click();
  await expect(done(page)).toBeEnabled();
  const before = await stand();
  expect.soft(before, 'the first press itself moves nothing').toEqual(fresh);
  const alert = page.getByRole('alert');
  await expect(alert).toHaveCount(0);
  await expect.poll(() => !!fail, { message: 'the save was sent' }).toBe(true);
  await fail?.();
  await expect(alert).toContainText('Not saved yet.');
  const after = await stand();
  expect.soft(after, 'the key and Start over, before and after the alert').toEqual(before);
  // Start over stays under where the thumb was.
  expect
    .soft(after.startOver)
    .toBeGreaterThanOrEqual((before.key?.y ?? 0) + (before.key?.height ?? 0));
  await key(page).click();
  expect.soft(await stand(), 'after a second press').toEqual(before);
  // The message is on the screen with no scroll, on top of nothing (#1413).
  const seen = () =>
    hidden({
      ...desk(page),
      'way back': page.getByRole('button', { name: '← Tower hall' }),
      message: alert,
      'Try again': button(page, 'Try again'),
    });
  expect.soft(await settled(page, seen), 'not saved').toEqual([]);
  // It gets through while you key: pressed without scrolling to it.
  await page.unroute('**/rest/v1/rpc/save_session_on');
  await button(page, 'Try again').dispatchEvent('click');
  await expect(page.getByText('It’s saved now.')).toBeVisible();
  expect.soft(await stand(), 'once it is saved').toEqual(before);
}

const drillStands = async (page: Page) => ({
  key: await key(page).boundingBox(),
  startOver: await button(page, 'Start over').boundingBox(),
  done: await done(page).boundingBox(),
});

/** The browser’s bars come and go, or the window is dragged: the desk fits anew, and the same. */
async function resizedAndBack(page: Page) {
  const size = page.viewportSize() ?? { width: 0, height: 0 };
  const stands = async () => ({
    ...(await drillStands(page)),
    text: await page.locator('.send__target').boundingBox(),
    scrolled: await page.locator('.send__target').evaluate((el) => el.scrollTop),
  });
  const { scrolled, ...before } = await stands();
  await page.setViewportSize({ ...size, height: size.height - 40 });
  await page.waitForTimeout(300);
  await page.setViewportSize(size);
  await page.waitForTimeout(300);
  const { scrolled: now, ...after } = await stands();
  expect.soft(after, 'resized and back').toEqual(before);
  // The same row of the text on top, give or take a rounding.
  expect.soft(Math.abs(now - scrolled), 'the text, resized').toBeLessThanOrEqual(1);
  const seen = () => hidden({ 'letter to key': letter(page) });
  expect.soft(await settled(page, seen), 'the letter in hand, resized').toEqual([]);
}

/** A drill keyed, its save held back or refused, and the next one on the table. */
async function nextDrill(page: Page, save: Parameters<Page['route']>[1]) {
  await page.goto('/signal-tower?open=sending');
  await button(page, 'Sit at the key').click();
  await expect(letter(page)).toBeVisible();
  await page.route('**/rest/v1/rpc/save_session_on', save);
  await pastDoubleTap(page);
  await garble(page);
  const another = button(page, 'Key another');
  await expect(another).toBeVisible();
  await pastDoubleTap(page);
  await another.click();
  await expect(letter(page)).toBeVisible();
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
}

const refused = { status: 500, json: { message: 'down' } };

/** The warning was up when the desk opened: “It’s saved now.” is shorter, and draws nothing up. */
async function upThenSaved(page: Page) {
  await nextDrill(page, (route) => route.fulfill(refused));
  await expect(page.getByRole('alert')).toContainText('Not saved yet.');
  await pastDoubleTap(page);
  await key(page).click();
  await expect(done(page)).toBeEnabled();
  const before = await drillStands(page);
  await page.unroute('**/rest/v1/rpc/save_session_on');
  await button(page, 'Try again').dispatchEvent('click');
  await expect(page.getByText('It’s saved now.')).toBeVisible();
  await page.waitForTimeout(300);
  expect.soft(await drillStands(page), 'saved, after a warning already up').toEqual(before);
  await resizedAndBack(page);
}

/** It fails while a thumb is on its way to the key, which stays where it was. */
async function failsBeforeTheFirstPress(page: Page) {
  let fail: (() => Promise<void>) | undefined;
  await nextDrill(page, (route) => {
    fail = () => route.fulfill(refused);
  });
  const before = await drillStands(page);
  await expect.poll(() => !!fail, { message: 'the save was sent' }).toBe(true);
  await fail?.();
  await expect(page.getByRole('alert')).toContainText('Not saved yet.');
  await page.waitForTimeout(300);
  expect.soft(await drillStands(page), 'before the first press').toEqual(before);
  const seen = () =>
    hidden({
      ...desk(page),
      'way back': page.getByRole('button', { name: '← Tower hall' }),
      message: page.getByRole('alert'),
      'Try again': button(page, 'Try again'),
    });
  expect.soft(await settled(page, seen), 'nothing covered').toEqual([]);
  await resizedAndBack(page);
  await page.unroute('**/rest/v1/rpc/save_session_on');
}

/** Keyed into the second row, then it fails: the row the window gives up isn’t the one in hand. */
async function failsInTheSecondRow(page: Page) {
  let fail: (() => Promise<void>) | undefined;
  await nextDrill(page, (route) => {
    fail = () => route.fulfill(refused);
  });
  // Text a quarter larger: the message takes more of the window than one row.
  await page.addStyleTag({ content: ':root { font-size: 125% !important }' });
  const row = () => letter(page).evaluate((el) => (el as HTMLElement).offsetTop);
  const first = await row();
  await pastDoubleTap(page);
  for (let i = 0; i < 14 && (await row()) === first; i++) {
    await page.keyboard.press('Space', { delay: 60 });
    await page.waitForTimeout(600);
  }
  expect(await row(), 'in the second row').toBeGreaterThan(first);
  await expect.poll(() => !!fail, { message: 'the save was sent' }).toBe(true);
  await fail?.();
  await expect(page.getByRole('alert')).toContainText('Not saved yet.');
  const seen = () => hidden({ 'letter to key': letter(page) });
  await page.waitForTimeout(600);
  expect.soft(await settled(page, seen), 'the letter in hand').toEqual([]);
  await resizedAndBack(page);
  // Nor does drawing the message again scroll it away: “Try again”, then “It’s saved now.”
  await page.unroute('**/rest/v1/rpc/save_session_on');
  await button(page, 'Try again').dispatchEvent('click');
  await expect(page.getByText('It’s saved now.')).toBeVisible();
  await page.waitForTimeout(300);
  expect.soft(await hidden({ 'letter to key': letter(page) }), 'once saved').toEqual([]);
}

test('a save that fails while you key says so in sight, doesn’t push the key, and Try again saves it', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await signedIn(page, [], [], beginner);
  // Lower than the smallest phone’s 568, a phone with the browser’s bars; and a taller one,
  // where the message came below the screen (#1413).
  for (const height of [548, 667]) {
    await test.step(`375x${height}`, async () => {
      await page.setViewportSize({ width: 375, height });
      await failsWhileYouKey(page);
    });
  }
  await test.step('into the second row, 320x640', async () => {
    await page.setViewportSize({ width: 320, height: 640 });
    await failsInTheSecondRow(page);
  });
  // The shortest and narrowest phone, where “It’s saved now.” was lowest beside the warning.
  await test.step('already up, then saved, and before a press, 320x568', async () => {
    await page.setViewportSize({ width: 320, height: 568 });
    await upThenSaved(page);
    await failsBeforeTheFirstPress(page);
  });
});

test.describe('on a computer', () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false });

  test('a save that fails while you key says so without pushing the desk and the key down (#1413)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await signedIn(page, [], [], beginner);
    await failsWhileYouKey(page);
    await resizedAndBack(page);
    // A dragged window wraps the words anew: “It’s saved now.” takes its own height, and no key moves.
    const before = await drillStands(page);
    await page.setViewportSize({ width: 1240, height: 800 });
    await page.waitForTimeout(300);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(300);
    expect.soft(await drillStands(page), 'narrower and back').toEqual(before);
    // A window here shows two rows, so the resize can scroll the one in hand’s place away.
    await failsInTheSecondRow(page);
    // Narrowed to a phone’s width and back: the taller warning there leaves no trace here.
    await failsBeforeTheFirstPress(page);
    const text = () => page.locator('.send__target').boundingBox();
    const wide = await text();
    await page.setViewportSize({ width: 400, height: 800 });
    await page.waitForTimeout(300);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(300);
    expect.soft(await text(), 'narrow and back, the warning up').toEqual(wide);
    // Nor does a long reading widen the desk, and the keys with it.
    const narrow = await drillStands(page);
    await page.locator('.send__read-text').evaluate((el) => el.append('E '.repeat(40)));
    expect.soft(await drillStands(page), 'a long reading').toEqual(narrow);
  });
});

// Sideways the desk holds its height from the first press, so a message had no room (#1737).
test('sideways, a save that fails while you key says so in sight, with Try again, and moves nothing', async ({
  page,
}) => {
  test.setTimeout(150_000);
  // The lamp passed, so that the Far Station is open too.
  await signedIn(page, [], [], { ...beginner, rankTrials: ['lamp-signal'] });
  const alert = page.getByRole('alert');
  const tryAgain = button(page, 'Try again');
  const startOver = button(page, 'Start over');
  const SAVE = '**/rest/v1/rpc/save_session_on';
  const stand = async () => ({
    key: await key(page).boundingBox(),
    startOver: await startOver.boundingBox(),
    done: await done(page).boundingBox(),
  });
  const sideways = [
    // The narrowest with the message in the top row.
    [640, 360],
    [667, 375],
    [844, 390],
    [932, 430],
  ] as const;
  for (const [width, height] of sideways) {
    await test.step(`${width}x${height}`, async () => {
      await page.setViewportSize({ width, height });
      await page.goto('/signal-tower?open=sending');
      await button(page, 'Sit at the key').click();
      await expect(letter(page)).toBeVisible();
      // The save of the first drill is slow, and then fails: you are keying the next one by then.
      let fail: (() => Promise<void>) | undefined;
      await page.route(SAVE, (route) => {
        fail = () => route.fulfill({ status: 500, json: { message: 'down' } });
      });
      await pastDoubleTap(page);
      await key(page).tap();
      await done(page).click();
      const another = button(page, 'Key another');
      await expect(another).toBeVisible();
      await pastDoubleTap(page);
      await another.click();
      await expect(letter(page)).toBeVisible();
      await pastDoubleTap(page);
      await key(page).tap();
      await expect(done(page)).toBeEnabled();
      const before = await stand();
      await expect(alert).toHaveCount(0);
      await expect.poll(() => !!fail, { message: 'the save was sent' }).toBe(true);
      await fail?.();
      await expect(alert).toContainText('Not saved yet.');
      const seen = () =>
        hidden({ ...desk(page), 'Start over': startOver, message: alert, 'Try again': tryAgain });
      expect.soft(await settled(page, seen), `${width}x${height}, not saved`).toEqual([]);
      expect.soft(await stand(), `${width}x${height}, as the message comes`).toEqual(before);
      // With larger text it doesn't stand off the top of the page, where no scroll goes (168.75%
      // is where a wide row once took it there; at 225%, 200% text, it is in the desk or under it).
      for (const size of ['168.75%', '225%']) {
        const large = await page.addStyleTag({
          content: `:root { font-size: ${size} !important }`,
        });
        const top = await page.locator('.not-saved').evaluate((el) => {
          return el.getBoundingClientRect().top + scrollY;
        });
        expect.soft(top, `${width}x${height}, at ${size}`).toBeGreaterThanOrEqual(0);
        await large.evaluate((el) => (el as Element).remove());
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      }
      // It gets through while you key.
      await page.unroute(SAVE);
      await tryAgain.tap();
      const saved = page.getByText('It’s saved now.');
      await expect(saved).toBeVisible();
      expect
        .soft(
          await settled(page, () => hidden({ ...desk(page), 'saved line': saved })),
          `${width}x${height}, saved`,
        )
        .toEqual([]);
      expect.soft(await stand(), `${width}x${height}, once it is saved`).toEqual(before);
    });
  }

  // The Radio Room's words are in the top row: there the message stays in the desk, and the
  // text gives its second row to it (one already up when the turn begins). Low screens, with the browser's bars.
  await page.route(SAVE, (route) => route.fulfill({ status: 500, json: { message: 'down' } }));
  await page.setViewportSize({ width: 667, height: 331 });
  await page.goto('/signal-tower?open=far');
  const turn = async () => {
    await page.getByLabel('Their call').fill('X');
    await button(page, 'Over').click();
    await expect(letter(page)).toBeVisible();
  };
  const press = async () => {
    await pastDoubleTap(page);
    await key(page).tap();
    await done(page).click();
  };
  // A first contact with nothing right: its save fails.
  await button(page, 'Tune in').click();
  await turn();
  await press();
  await expect(page.getByText('AGN?')).toBeVisible();
  await press();
  for (const field of ['Signal report (RST)', 'Their name', 'Their town (QTH)'])
    await page.getByLabel(field).fill('X');
  await button(page, 'Over').click();
  await press();
  await press();
  await page.getByRole('radio', { name: 'KN' }).check();
  await button(page, 'Over').click();
  await expect(alert).toContainText('Not saved yet.');
  await page.locator('.send__result').getByRole('button', { name: 'Try again' }).click();
  await turn();
  for (const [width, height] of [
    [667, 331],
    [844, 340],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    const seen = () => hidden({ ...desk(page), message: alert, 'Try again': tryAgain });
    expect.soft(await settled(page, seen), `Far Station ${width}x${height}`).toEqual([]);
  }
});

// In the radio rooms a message that arrived once the desk held its height lay under it (#1413).
test('sideways in the radio rooms, a save that fails while you key says so in sight and moves nothing', async ({
  page,
}) => {
  test.setTimeout(120_000);
  // The Far Station passed and no station set up yet: naming it is the Radio Room’s first save.
  await signedIn(page, [], [], { ...beginner, rankTrials: ['lamp-signal', 'far-station'] });
  const alert = page.getByRole('alert');
  const SAVE = '**/rest/v1/rpc/save_session_on';
  let fail: (() => Promise<void>) | undefined;
  /** From here a save is slow, and fails only when the test says. */
  const holdSaves = async () => {
    fail = undefined;
    await page.route(SAVE, (route) => {
      fail = () => route.fulfill({ status: 500, json: { message: 'down' } });
    });
  };
  const press = async () => {
    await expect(letter(page)).toBeVisible();
    await pastDoubleTap(page);
    await key(page).tap();
    await done(page).click();
  };
  const over = async () => {
    await pastDoubleTap(page);
    await button(page, 'Over').click();
  };
  const theirCall = async () => {
    await page.getByLabel('Their call').fill('X');
    await over();
  };
  /** The save held back fails after the first press of this turn. */
  const arrives = async (at: string) => {
    await expect(letter(page)).toBeVisible();
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    const stand = async () => ({
      key: await key(page).boundingBox(),
      startOver: await button(page, 'Start over').boundingBox(),
      done: await done(page).boundingBox(),
    });
    await pastDoubleTap(page);
    await key(page).tap();
    await expect(done(page)).toBeEnabled();
    const before = await stand();
    await expect(alert).toHaveCount(0);
    await expect.poll(() => !!fail, { message: 'the save was sent' }).toBe(true);
    await fail?.();
    await expect(alert).toContainText('Not saved yet.');
    const parts = {
      ...desk(page),
      'Start over': button(page, 'Start over'),
      'way back': page.getByRole('button', { name: '← Tower hall' }),
      'what is said': page.locator('.qso__say'),
    };
    const seen = () => hidden({ ...parts, message: alert, 'Try again': button(page, 'Try again') });
    expect.soft(await settled(page, seen), `${at}, not saved`).toEqual([]);
    expect.soft(await stand(), `${at}, as the message comes`).toEqual(before);
    // It gets through while you key: pressed without scrolling to it.
    await page.unroute(SAVE);
    await button(page, 'Try again').dispatchEvent('click');
    const saved = page.getByText('It’s saved now.');
    await expect(saved).toBeVisible();
    expect
      .soft(await settled(page, () => hidden({ ...parts, 'saved line': saved })), `${at}, saved`)
      .toEqual([]);
    expect.soft(await stand(), `${at}, once it is saved`).toEqual(before);
  };

  // Low screens, with the browser’s bars.
  for (const [width, height] of [
    [667, 331],
    [844, 340],
  ] as const) {
    await test.step(`Radio Room ${width}x${height}`, async () => {
      await page.setViewportSize({ width, height });
      await page.goto('/signal-tower?open=radio');
      await holdSaves();
      const first = width === 667;
      if (first) {
        await page.getByLabel('Your name on the air').fill('ADAM');
        await page.getByLabel('Your town (QTH)').fill('HAIFA');
        await button(page, 'Get my callsign').click();
      } else {
        await button(page, 'Change name or town').click();
        await button(page, 'Save').click();
      }
      await pastDoubleTap(page);
      await button(page, 'Answer NILS').click();
      await theirCall();
      await arrives(`Radio Room ${width}x${height}`);
    });
  }

  await test.step('Far Station 667x331', async () => {
    await page.setViewportSize({ width: 667, height: 331 });
    await page.goto('/signal-tower?open=far');
    await button(page, 'Tune in').click();
    // A first contact with nothing right: its save is the one that fails.
    await theirCall();
    await press();
    await expect(page.getByText('AGN?')).toBeVisible();
    await press();
    for (const field of ['Signal report (RST)', 'Their name', 'Their town (QTH)'])
      await page.getByLabel(field).fill('X');
    await over();
    await press();
    await press();
    await page.getByRole('radio', { name: 'KN' }).check();
    await holdSaves();
    await over();
    // On to the next contact before the save has answered.
    const next = page.locator('.send__result').getByRole('button', { name: 'Try again' });
    await expect(next).toBeVisible();
    await pastDoubleTap(page);
    await next.click();
    await theirCall();
    await arrives('Far Station 667x331');
  });
});

// Where there is no Hear it, nothing is under the middle of the key (#1598, reached the live site).
// A finger, not a mouse: a phone gives a tap near a button to that button.
test('on the wire, a tap just under the middle of the key keeps your line and sends nothing', async ({
  page,
}) => {
  const relay = wireRelay();
  await relay.connect(page);
  await signedIn(page, [], [], listener, [], {
    fellowship: {
      friends: [friendCard('00000000-0000-0000-0000-0000000000b2', 'Basma')],
    },
  });
  await page.goto('/signal-tower?open=wire');
  await button(page, 'Open a line to Basma').click();
  await expect(page.getByRole('status').filter({ hasText: 'Waiting for Basma' })).toBeVisible();
  const mine = page.locator('.send__desk .send__read-text');
  await page.keyboard.press('Space', { delay: 80 });
  await expect(mine).toHaveText('E');
  const sent = relay.sent.length;
  await key(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const pad = await key(page).boundingBox();
  if (!pad) throw new Error('no key');
  await page.touchscreen.tap(pad.x + pad.width / 2, pad.y + pad.height + 30);
  await page.waitForTimeout(300);
  await expect(button(page, 'Hang up')).toBeVisible();
  await expect(mine).toHaveText('E');
  expect(relay.sent.length).toBe(sent);
});

/** A slow hand's dit, so that a player can reach the form and back within a letter's gap. */
const SLOW = 280;

// The message form stops a lesson's clock (#1574, reached the live site).
test('a letter half keyed on the brass key is there after the message form (#1574)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await movableClock(page);
  await messageServer(page);
  // K and M only: whatever the line starts with has two presses or more.
  await openDrill(page, { unlocked: 2, met: ['K', 'M'], sending: { drills: 0, ditMs: 60 } });
  // Past the double tap a screen just opened takes no press in.
  await pastDoubleTap(page);
  const mine = page.locator('.send__desk .send__read-text');
  await expect(mine).toHaveText('…');
  const line = (await page.locator('.send__target').getAttribute('aria-label')) ?? '';
  const asked = line.replace('Key: ', '')[0] ?? '';
  const code = [...(codeFor(asked) ?? '')];
  expect(code.length, `“${asked}” has two presses`).toBeGreaterThan(1);
  await key(page).scrollIntoViewIfNeeded();
  const pad = await key(page).boundingBox();
  if (!pad) throw new Error('no key');
  await page.mouse.move(pad.x + pad.width / 2, pad.y + pad.height / 2);
  const press = async (element: string) => {
    await page.mouse.down();
    await page.waitForTimeout(element === '.' ? SLOW : 3 * SLOW);
    await page.mouse.up();
  };
  for (const [i, element] of code.slice(0, -1).entries()) {
    if (i) await page.waitForTimeout(SLOW);
    await press(element);
  }
  const form = page.getByRole('dialog', { name: 'Report a problem or send an idea' });
  await page.locator('.message-icon').click();
  await expect(form).toBeVisible();
  await moveClock(page, 600_000);
  await form.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(form).toHaveCount(0);
  await page.mouse.move(pad.x + pad.width / 2, pad.y + pad.height / 2);
  await press(code.at(-1) ?? '');
  // One letter, and the one asked: not the start of it read as one, and the rest as another.
  await expect(mine).toHaveText(asked);
});

// A send with no answer has not failed: the desk says so all the same (#1887).
test('a save with no answer is said on the desk, and moves no key as it comes, fails and gets through', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.clock.install();
  await signedIn(page, [], [], beginner);
  await page.goto('/signal-tower?open=sending');
  await button(page, 'Sit at the key').click();
  await expect(letter(page)).toBeVisible();
  let fail: (() => Promise<void>) | undefined;
  await page.route('**/rest/v1/rpc/save_session_on', (route) => {
    fail = () => route.fulfill(refused);
  });
  await pastDoubleTap(page);
  await garble(page);
  await pastDoubleTap(page);
  await button(page, 'Key another').click();
  await pastDoubleTap(page);
  await key(page).click();
  await expect(done(page)).toBeEnabled();
  const before = await drillStands(page);
  const alert = page.getByRole('alert');
  const seen = (more: Record<string, Locator>) =>
    settled(page, () => hidden({ ...desk(page), ...more }));

  await page.clock.runFor(17_000);
  await expect(alert).toContainText('still sending it');
  expect.soft(await seen({ message: alert }), 'still sending').toEqual([]);
  expect.soft(await drillStands(page), 'still sending').toEqual(before);
  await fail?.();
  await expect(alert).toContainText('tries again');
  expect
    .soft(await seen({ message: alert, 'Try again': button(page, 'Try again') }), 'failed')
    .toEqual([]);
  expect.soft(await drillStands(page), 'failed').toEqual(before);
  await page.unroute('**/rest/v1/rpc/save_session_on');
  await button(page, 'Try again').dispatchEvent('click');
  await expect(page.getByText('It’s saved now.')).toBeVisible();
  expect.soft(await drillStands(page), 'saved').toEqual(before);
});
