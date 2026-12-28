import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { SLATE_IDS } from '../../src/subjects/arabic/ranks.ts';
import { aMoment } from './decorating.ts';
import { expect, fadesDone, roundOver, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { messageServer, start } from './message-server.ts';
import { movableClock, moveClock } from './moved-clock.ts';
import { LESSON_ROWS, SCREENS_AND_STATES } from './screens.ts';
import { doublePress } from './second-tap.ts';

// The message icon at the top right of every signed-in screen (#1555,
// docs/design/message-icon): the form opens over what the player is doing.

// A button that isn't there says so, long before the test's own time is up.
test.use({ actionTimeout: 10_000 });

const NAME = 'Report a problem or send an idea';
const SENT = 'Sent. Adam will read it, and any answer appears in Settings.';
const FAILED = 'Couldn’t send it. Try again.';
const LIMIT = 'You’ve sent 5 in the last day. Try again tomorrow.';

const icon = (page: Page) =>
  page.getByRole('button', { name: NAME, exact: true }).and(page.locator('.message-icon'));
const form = (page: Page) => page.getByRole('dialog', { name: NAME });
const box = (page: Page) => form(page).getByRole('textbox', { name: 'Your message', exact: true });
const kind = (page: Page) => form(page).getByRole('combobox', { name: 'What is it?' });
const button = (page: Page, name: string) => form(page).getByRole('button', { name, exact: true });
const said = (page: Page, words: string) =>
  form(page).getByRole('status').filter({ hasText: words });
const link = (page: Page, name: string | RegExp) => page.getByRole('link', { name });
const TOWER = /^Signal Tower: /;
/** The way back from a place; a hall on a phone says just “Square”. */
const home = (page: Page) => link(page, /square$/i);

async function openForm(page: Page, from = icon(page)) {
  await from.click();
  await expect(form(page)).toBeVisible();
}

async function close(page: Page) {
  await button(page, 'Close').click();
  await expect(form(page)).toHaveCount(0);
  // A window's own history step is taken back after it goes.
  await aMoment(page);
}

const screen = (name: string) => {
  const found = SCREENS_AND_STATES.find((s) => s.name === name);
  if (!found) throw new Error(`no screen ${name}`);
  return found.open;
};

/** A hall is drawn: the loading screen’s own icon goes when it comes. */
const hallThere = (page: Page) => expect(page.locator('.hall-frame')).toBeVisible();

test('open, write, send, close, and stand where you stood; a friend’s house names no friend', async ({
  page,
}) => {
  await screen('friend-house')(page);
  const server = await messageServer(page);
  const url = page.url();
  // The same heading, not one drawn again: nothing under the form was thrown away.
  const heading = page.locator('h1, h2').first();
  await heading.evaluate((el) => el.setAttribute('data-stood', ''));
  const scroll = await page.evaluate(() => window.scrollY);

  await openForm(page);
  await expect(kind(page).getByRole('option')).toHaveText([
    'Something is broken',
    'An idea or a fix',
    'A complaint or something else',
  ]);
  await expect(form(page)).toContainText('0 / 1,000');
  await expect(form(page)).toContainText(/Please leave out passwords and other people.s/);
  const line = form(page).getByText('Sent with your name');
  await expect(line).toContainText('Nothing you typed or recorded in a lesson goes along.');
  const told = await line.innerText();
  await box(page).fill('Seen from a friend');
  await button(page, 'Send').click();
  await expect(said(page, SENT)).toBeVisible();
  const [sent] = server.calls;
  expect(sent?.p_body).toBe('Seen from a friend');
  expect(sent?.p_place).toMatch(/^A friend’s house$/);
  expect(sent?.p_place.length).toBeLessThanOrEqual(60);
  // The form said the same words before they were sent.
  expect(told).toContain(`where you are (${sent?.p_place})`);

  await close(page);
  await expect(icon(page)).toBeFocused();
  expect(page.url()).toBe(url);
  await expect(page.locator('[data-stood]')).toBeAttached();
  expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
});

// ---- The words kept ----

test(
  'one draft: kept through closing, a failure, the limit and Settings; sent once',
  { tag: '@phone' },
  async ({ page, hasTouch }) => {
    test.setTimeout(60_000);
    const server = await start(page);
    await page.goto('/');
    // A hurried second tap neither shuts it again nor opens two.
    await doublePress(page, icon(page), hasTouch);
    await aMoment(page);
    await expect(form(page)).toHaveCount(1);
    await button(page, 'Send').click();
    await expect(said(page, 'Write your message first.')).toBeVisible();
    await kind(page).selectOption({ label: 'An idea or a fix' });
    await box(page).fill('Half a thought');
    await close(page);

    // Another screen, then the Settings row, and back again from its icon.
    await link(page, TOWER).click();
    await hallThere(page);
    await openForm(page);
    await expect(box(page)).toHaveValue('Half a thought');
    await expect(kind(page).locator('option:checked')).toHaveText('An idea or a fix');
    await close(page);
    await home(page).click();
    await link(page, 'Settings').click();
    await page
      .getByRole('button', { name: NAME, exact: true })
      .and(page.locator('[aria-expanded]'))
      .click();
    const rowBox = page.getByRole('main').getByRole('textbox', { name: 'Your message' });
    await expect(rowBox).toHaveValue('Half a thought');
    await rowBox.fill('Half a thought, and more');
    await openForm(page);
    await expect(box(page)).toHaveValue('Half a thought, and more');

    // A failing server, then the day's limit: each says so and keeps the words.
    server.next = ['down', 'limit'];
    for (const words of [FAILED, LIMIT]) {
      await button(page, 'Send').click();
      await expect(said(page, words)).toBeVisible();
      await close(page);
      await openForm(page);
      await expect(box(page)).toHaveValue('Half a thought, and more');
    }

    // A slow one, tapped twice and closed on the way.
    let answer = () => {};
    server.hold = new Promise((done) => (answer = done));
    const before = server.calls.length;
    await doublePress(page, button(page, 'Send'), hasTouch);
    await close(page);
    await openForm(page);
    await expect(button(page, 'Sending…')).toBeVisible();
    answer();
    await expect(said(page, SENT)).toBeVisible();
    await expect(box(page)).toHaveValue('');
    expect(server.calls).toHaveLength(before + 1);
    expect(server.rows.map((r) => r.body)).toEqual(['Half a thought, and more']);
    // It stays until the player closes it; opened again, it starts over.
    await aMoment(page);
    await expect(form(page)).toBeVisible();
    await close(page);
    await openForm(page);
    await expect(box(page)).toHaveValue('');
    await expect(said(page, SENT)).toHaveCount(0);
  },
);

// ---- Keyboard, focus, Back ----

test('by keyboard: it holds the focus, and Escape, Close and Back give it back', async ({
  page,
}) => {
  await start(page);
  await page.goto('/');
  await link(page, 'Settings').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  const inForm = () => page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
  await icon(page).focus();
  await page.evaluate(() => window.scrollTo(0, 12));
  const at = await page.evaluate(() => window.scrollY);
  const back = async () => {
    await expect(form(page)).toHaveCount(0);
    await expect(icon(page)).toBeFocused();
    await expect(page).toHaveURL(/\/settings$/);
    expect(await page.evaluate(() => window.scrollY)).toBe(at);
    await aMoment(page);
  };

  await page.keyboard.press('Enter');
  await expect(form(page)).toBeVisible();
  expect(await inForm()).toBe(true);
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    expect(await inForm(), 'Tab left the form').toBe(true);
  }
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`))).toEqual(
    [],
  );
  await page.keyboard.press('Escape');
  await back();

  await page.keyboard.press('Enter');
  // As in every dialog, an Enter this soon after it opens presses nothing (#1194).
  await aMoment(page);
  await button(page, 'Close').press('Enter');
  await back();

  await page.keyboard.press('Enter');
  await expect(form(page)).toBeVisible();
  await page.goBack();
  await back();

  // A phone held sideways: Send and Close can both be reached.
  await page.setViewportSize({ width: 740, height: 360 });
  await openForm(page);
  for (const name of ['Send', 'Close']) {
    await button(page, name).scrollIntoViewIfNeeded();
    await expect(button(page, name)).toBeInViewport({ ratio: 1 });
  }
  await close(page);

  // No step left over: one Back leaves Settings.
  await page.goBack();
  await expect(link(page, TOWER)).toBeVisible();
});

// ---- Time and sound stop ----

/** The audio contexts that made a tone, one entry each: empty the list before the lesson starts. */
const listenForTones = (page: Page) =>
  page.addInitScript(() => {
    const tones: BaseAudioContext[] = [];
    (window as unknown as { __tones: BaseAudioContext[] }).__tones = tones;
    const make = BaseAudioContext.prototype.createOscillator;
    BaseAudioContext.prototype.createOscillator = function () {
      tones.push(this);
      return make.call(this);
    };
  });
const forgetTones = (page: Page) =>
  page.evaluate(() => (window as unknown as { __tones: unknown[] }).__tones.splice(0));
const tones = (page: Page) =>
  page.evaluate(() => {
    const all = (window as unknown as { __tones: BaseAudioContext[] }).__tones;
    return { made: all.length, sounding: all.filter((c) => c.state === 'running').length };
  });
test('a timed round keeps its seconds under the form, and marks no letter missed', async ({
  page,
}) => {
  await listenForTones(page);
  await page.clock.install();
  await signedIn(page);
  await messageServer(page);
  await page.goto('/signal-tower?run=short');
  await page.getByRole('button', { name: /Instant Recognition/ }).click();
  await forgetTones(page);
  await page.getByRole('button', { name: 'Start round' }).click();
  await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8_000 });
  const status = page.locator('.ir__status');

  await openForm(page);
  await expect(page.locator('html[data-paused]')).toBeAttached();
  // The clock is the test’s: what was on its way is drawn once it moves.
  await page.clock.runFor(1_000);
  const stood = await status.innerText();
  const { made } = await tones(page);
  await box(page).pressSequentially('k');
  await page.clock.runFor(30_000);
  await expect(status).toHaveText(stood, { useInnerText: true });
  // A missed letter would be played again, and the next one after it.
  expect(await tones(page)).toEqual({ made, sounding: 0 });
  await expect(page.locator('.ir__lamp.is-wrong')).toHaveCount(0);
  await expect(page.getByText('points', { exact: true })).toHaveCount(0);

  await close(page);
  // The round goes on, the letter perhaps played over.
  await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8_000 });
  const left = async () => Number(/(\d+) s left/.exec(await status.innerText())?.[1]);
  expect(await left()).toBeGreaterThanOrEqual(Number(/(\d+) s left/.exec(stood)?.[1]) - 1);
  await page.keyboard.press('k');
  await expect(page.locator('.ir__lamp:is(.is-right, .is-wrong)')).toBeVisible();
  await roundOver(page);
  await expect(page.getByText('points', { exact: true })).toBeVisible({ timeout: 10_000 });
});

/** `seconds` of silence: the fake database's own recording is over in a tenth of one. */
function silence(seconds: number) {
  const wav = Buffer.alloc(44 + seconds * 16_000);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(seconds * 16_000, 40);
  return wav;
}
test('an Arabic recording pauses and goes on, and the spelling is still there', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const all: HTMLMediaElement[] = [];
    (window as unknown as { __media: HTMLMediaElement[] }).__media = all;
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (!all.includes(this)) all.push(this);
      return play.call(this);
    };
  });
  const state = { lesson: 8, done: true, met: SLATE_IDS, sessions: 9 };
  await signedIn(page, [], [], state, LESSON_ROWS);
  const server = await messageServer(page);
  const wav = silence(30);
  await page.route('**/storage/v1/object/sign/**', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ contentType: 'audio/wav', body: wav })
      : route.fallback(),
  );
  await page.goto('/caravanserai?open=write');
  await page.getByRole('button', { name: 'Spell it' }).click();
  const spelling = page.getByRole('textbox', { name: 'Your spelling, in Arabic' });
  await spelling.fill('بي');
  await page.getByRole('button', { name: '▶ Hear it' }).click();
  /** The recordings playing now, and how far the newest one is. */
  const media = () =>
    page.evaluate(() => {
      const all = (window as unknown as { __media: HTMLMediaElement[] }).__media;
      return {
        playing: all.filter((a) => !a.paused).length,
        count: all.length,
        at: all.at(-1)?.currentTime ?? 0,
      };
    });
  await expect.poll(async () => (await media()).at).toBeGreaterThan(0.5);

  await openForm(page);
  await expect.poll(async () => (await media()).playing).toBe(0);
  const paused = await media();
  await box(page).pressSequentially('a b');
  for (const key of ['Backspace', 'Enter']) await page.keyboard.press(key);
  await page.waitForTimeout(1_000);
  expect(await media()).toEqual(paused);
  await expect(spelling).toHaveValue('بي');
  await expect(page.getByText(/^Not quite/)).toHaveCount(0);
  await box(page).fill('The word sounds wrong');
  await button(page, 'Send').click();
  await expect(said(page, SENT)).toBeVisible();
  expect(server.calls[0]?.p_place).toMatch(/Caravanserai/);
  expect(Object.values(server.calls[0] ?? {}).join(' ')).not.toContain('بي');

  await close(page);
  // The same one, from where it stopped.
  await expect.poll(async () => (await media()).at).toBeGreaterThan(paused.at + 0.3);
  expect(await media()).toMatchObject({ playing: 1, count: paused.count });
  await expect(spelling).toHaveValue('بي');
});

const morseKey = (page: Page) => page.getByRole('button', { name: /^Morse key/ });
const reading = (page: Page) => page.locator('.send__desk .send__read-text');
const inDrill = (page: Page, name: string) =>
  page.locator('.send__desk').getByRole('button', { name, exact: true });

/** At the key, with K and M to send. */
async function sitAtKey(page: Page) {
  await signedIn(page, [], [], { unlocked: 2, met: ['K', 'M'] });
  await messageServer(page);
  await page.goto('/signal-tower?open=sending');
  await page.getByRole('button', { name: 'Sit at the key' }).click();
  await expect(morseKey(page)).toBeVisible();
  await aMoment(page);
}

/** One press on the space bar, and the letter it makes, read. */
async function dot(page: Page) {
  await page.keyboard.press('Space', { delay: 60 });
  await expect(reading(page)).toHaveText(/^[A-Z?]$/);
  return reading(page).innerText();
}
/** The minutes of each session the screen saves. */
function savedMinutes(page: Page) {
  const minutes: number[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_session_on'))
      minutes.push((r.postDataJSON() as { p_minutes: number }).p_minutes);
  });
  return minutes;
}

test('ten minutes under the form are no part of a sending drill’s minutes', async ({ page }) => {
  await movableClock(page);
  const minutes = savedMinutes(page);
  await sitAtKey(page);
  await dot(page);
  await openForm(page);
  await moveClock(page, 600_000);
  await close(page);
  // The last key's time is the drill's end.
  await page.keyboard.press('Space', { delay: 60 });
  await inDrill(page, 'Done').click();
  await expect(page.getByRole('heading', { name: 'Your fist' })).toBeVisible();
  await expect.poll(() => minutes.length).toBe(1);
  expect(minutes[0]).toBeLessThan(5);
});

/** What is wrong with the icon on the screen as it is now. */
const measure = async (page: Page) => {
  // A window of the house takes no press in its first half second.
  await expect(page.locator('.room-panel--opening')).toHaveCount(0);
  return page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo(0, 0);
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    // Under a window of the house there is the room's own: the one in reach counts.
    const inReach = [...document.querySelectorAll('.message-icon')].filter((el) => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
    const [icon] = inReach;
    if (!icon || inReach.length > 1) return [`${inReach.length} icons in reach`];
    const r = icon.getBoundingClientRect();
    const found: string[] = [];
    if (r.width < 43.5 || r.height < 43.5) found.push(`${r.width}x${r.height}`);
    const wide = document.documentElement.clientWidth;
    if (r.left < 0 || r.top < 0 || r.right > wide + 0.5 || r.bottom > innerHeight + 0.5)
      found.push(`outside the screen at ${r.left},${r.top}`);
    const under = (el: Element, b: DOMRect) => {
      const x = [Math.max(r.left, b.left), Math.min(r.right, b.right)] as const;
      const y = [Math.max(r.top, b.top), Math.min(r.bottom, b.bottom)] as const;
      if (x[1] - x[0] <= 1 || y[1] - y[0] <= 1) return false;
      // Not what is scrolled or clipped out of sight there.
      return document.elementsFromPoint((x[0] + x[1]) / 2, (y[0] + y[1]) / 2).includes(el);
    };
    const seen = (el: Element) =>
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const layer = icon.closest('[role="dialog"]') ?? document.body;
    for (const el of layer.querySelectorAll('a[href], button, input, select, textarea, summary'))
      if (!icon.contains(el) && seen(el) && under(el, el.getBoundingClientRect()))
        found.push(`on ${el.tagName} “${el.getAttribute('aria-label') ?? el.textContent}”`);
    const text = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
    for (let n = text.nextNode(); n; n = text.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent?.trim() || icon.contains(el) || !seen(el)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      if ([...range.getClientRects()].some((b) => under(el, b)))
        found.push(`on the words “${n.textContent.trim()}”`);
    }
    return found;
  });
};
// The tightest screen: a small phone with 200% text. One screen of each way the icon is put there.
test.describe('the tightest screen', () => {
  test.use({ viewport: { width: 320, height: 700 }, hasTouch: true, isMobile: true });

  test('the icon covers nothing at 320 px with 200% text', async ({ context }) => {
    test.slow();
    const wrong: string[] = [];
    for (const name of [
      'square-friends',
      'ledger',
      'friend-house',
      'settings',
      'koch-run',
      'arabic-chat',
      'market-failed',
    ]) {
      const page = await context.newPage();
      await screen(name)(page);
      await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
      wrong.push(...(await measure(page)).map((w) => `${name}: ${w}`));
      await page.close();
    }
    expect(wrong).toEqual([]);
  });
});
