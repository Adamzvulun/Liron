import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { SLATE_IDS } from '../../src/subjects/arabic/ranks.ts';
import { arabicSeed } from '../../src/subjects/arabic/road.ts';
import { morseSeed } from '../../src/subjects/morse/road.ts';
import { aMoment } from './decorating.ts';
import { expect, fadesDone, lineEndsSoon, roundOver, test } from './fixtures.ts';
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

/**
 * A hall is drawn. While it loads, the place’s own icon shows, and goes when the hall comes: a
 * press aimed at that one would wait for it for ever.
 */
const hallThere = (page: Page) => expect(page.locator('.hall-frame')).toBeVisible();

/** The lesson is held under the form, and the frame that was on its way has been drawn. */
async function held(page: Page) {
  await expect(page.locator('html[data-paused]')).toBeAttached();
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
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

// ---- From here and back ----

const STOPS: [name: string, place: RegExp][] = [
  ['square', /^the square$/i],
  ['tower', /^Signal Tower/],
  ['koch-meet', /^Signal Tower, chapter 1\b.*The First Two Sounds/],
  ['morse-trial', /^Signal Tower/],
  ['house', /house/i],
  ['friend-house', /^A friend’s house$/],
  ['market', /Market/],
];

for (const [name, place] of STOPS)
  test(`from ${name}: open, write, send, close, and stand where you stood`, async ({ page }) => {
    await screen(name)(page);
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
    await box(page).fill(`Seen from ${name}`);
    await button(page, 'Send').click();
    await expect(said(page, SENT)).toBeVisible();
    const [sent] = server.calls;
    expect(sent?.p_body).toBe(`Seen from ${name}`);
    expect(sent?.p_place).toMatch(place);
    expect(sent?.p_place.length).toBeLessThanOrEqual(60);
    // The form said the same words before they were sent.
    expect(told).toContain(`where you are (${sent?.p_place})`);

    await close(page);
    await expect(icon(page)).toBeFocused();
    expect(page.url()).toBe(url);
    await expect(page.locator('[data-stood]')).toBeAttached();
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
  });

test('a lesson left behind isn’t named again from the hall or the square', async ({ page }) => {
  const server = await start(page);
  await page.goto('/');
  await link(page, TOWER).click();
  await page.getByRole('button', { name: /^Lessons .*Hear K and M/ }).click();
  await page.getByRole('button', { name: 'Begin' }).click();
  await expect(page.getByText('This is K.')).toBeVisible();
  const send = async (words: string) => {
    await openForm(page);
    await box(page).fill(words);
    await button(page, 'Send').click();
    await expect(said(page, SENT)).toBeVisible();
    await close(page);
  };
  await send('in the lesson');
  await page.getByRole('button', { name: /^← / }).click();
  await hallThere(page);
  await send('in the hall');
  await home(page).click();
  await expect(link(page, TOWER)).toBeVisible();
  await send('on the square');
  const [lesson, hall, square] = server.calls.map((c) => c.p_place);
  expect(lesson).toMatch(/chapter 1\b.*The First Two Sounds/);
  expect(hall).toMatch(/^Signal Tower/);
  expect(hall).not.toContain('The First Two Sounds');
  expect(square).toMatch(/^the square$/i);
});

// ---- The words kept ----

test('one draft: kept through closing, a failure, the limit and Settings; sent once', async ({
  page,
  hasTouch,
}) => {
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
});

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

test('over a window of the house, Escape and Back close the form only', async ({ page }) => {
  await screen('ledger')(page);
  await messageServer(page);
  const ledger = page.getByRole('dialog', { name: 'Ledger' });
  const its = ledger.locator('.message-icon');
  for (const how of ['Escape', 'Back']) {
    await openForm(page, its);
    if (how === 'Back') await page.goBack();
    else await page.keyboard.press('Escape');
    await expect(form(page)).toHaveCount(0);
    await expect(ledger).toBeVisible();
    await expect(its).toBeFocused();
    await aMoment(page);
  }
});

// ---- A hall that is still loading ----

/** The tower’s hall, its records held back until `arrive`. */
async function loadingHall(page: Page) {
  await start(page);
  await page.goto('/');
  let arrive = () => {};
  const records = new Promise<void>((done) => (arrive = done));
  await page.route('**/rest/v1/**', async (route) => {
    await records;
    await route.fallback();
  });
  await link(page, TOWER).click();
  await expect(page.getByText('Lighting the lamps…')).toBeVisible();
  return { arrive };
}

test('a form opened while the hall loads gives the focus to the hall on closing', async ({
  page,
}) => {
  const { arrive } = await loadingHall(page);
  await aMoment(page);
  await openForm(page);
  arrive();
  await hallThere(page);
  await close(page);
  await expect(page.locator('.hall-switch [aria-selected="true"]')).toBeFocused();
});

test('a keyboard on the loading screen’s icon is on the hall’s icon once it comes', async ({
  page,
}) => {
  const { arrive } = await loadingHall(page);
  await icon(page).focus();
  await expect(icon(page)).toBeFocused();
  arrive();
  await hallThere(page);
  await expect(page.locator('.hall-frame .message-icon')).toBeFocused();
});

for (const [hall, sign] of [
  ['Signal Tower', TOWER],
  ['Caravanserai', /^Caravanserai: /],
] as const)
  for (const width of [1280, 375])
    test(`a keyboard on the ${hall}’s loading screen keeps its way back (${width} wide)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await start(page);
      await page.goto('/');
      await expect(link(page, sign)).toBeVisible();
      let arrive = () => {};
      const records = new Promise<void>((done) => (arrive = done));
      await page.route('**/rest/v1/**', async (route) => {
        await records;
        await route.fallback();
      });
      await link(page, sign).focus();
      await page.keyboard.press('Enter');
      const back = link(page, '← Back to the square');
      await expect(back).toBeVisible();
      // The loading screen’s title takes the focus; the way back is a Tab or two away.
      for (let i = 0; i < 4; i++) {
        if (await back.evaluate((el) => el === document.activeElement)) break;
        await page.keyboard.press('Shift+Tab');
      }
      await expect(back).toBeFocused();
      arrive();
      await hallThere(page);
      await expect(
        page.locator('.hall-frame').getByRole('link', { name: /square$/i }),
      ).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(link(page, sign)).toBeVisible();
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

test('a Morse run stands still under the form, takes no key, and goes on', async ({ page }) => {
  test.setTimeout(60_000);
  await listenForTones(page);
  await signedIn(page, [], [], { unlocked: 2, met: ['K', 'M'] });
  await messageServer(page);
  await page.goto('/signal-tower?open=koch&run=short');
  await forgetTones(page);
  await page.getByRole('button', { name: 'Begin' }).click();
  await expect(page.getByText('Listening… copy what you hear')).toBeVisible();
  await page.locator('.lesson__key', { hasText: /^K$/ }).click();
  const copied = page.getByTestId('copied');
  const bar = page.locator('.lesson__progress');
  const progress = async () => Number(await bar.getAttribute('aria-valuenow'));

  await openForm(page);
  await held(page);
  const stopped = await progress();
  expect(stopped).toBeLessThan(75);
  // The lesson's keys, typed as words: they go in the box.
  await box(page).pressSequentially('KM K');
  for (const key of ['Backspace', 'Enter']) await page.keyboard.press(key);
  await expect(box(page)).toHaveValue('KM \n');
  // And with the focus on a control of the form that isn't a text field.
  await button(page, 'Close').focus();
  for (const key of ['k', 'm', 'Backspace']) await page.keyboard.press(key);
  // Longer than the whole short run.
  await page.waitForTimeout(8_000);
  expect((await tones(page)).made).toBeGreaterThan(0);
  expect((await tones(page)).sounding).toBe(0);
  expect(await progress()).toBeLessThanOrEqual(stopped + 2);
  await expect(page.getByText('Listening… copy what you hear')).toBeVisible();
  await expect(page.locator('.lesson__pct')).toHaveCount(0);
  await expect(copied).toHaveText('K');

  await close(page);
  // From where it was, not from where the wall clock is.
  expect(await progress()).toBeLessThan(stopped + 35);
  await expect(copied).toHaveText('K');
  await expect(page.locator('.lesson__pct')).toBeVisible({ timeout: 30_000 });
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

test('letters typed in a word drill are still there, and no more', async ({ page }) => {
  await screen('codebook-round')(page);
  await messageServer(page);
  const copied = page.getByTestId('copied');
  // The keys take letters once the word has been heard.
  const first = page.locator('.lesson__pad .lesson__key').first();
  await expect(first).toBeEnabled({ timeout: 20_000 });
  const letter = await first.innerText();
  await first.click();
  await openForm(page);
  await box(page).pressSequentially(`${letter}${letter}`);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Enter');
  await expect(box(page)).toHaveValue(`${letter}\n`);
  await close(page);
  await expect(copied).toHaveText(letter);
  await expect(page.getByRole('button', { name: 'Answer' })).toBeVisible();
});

test('a lesson reached by “Go” on the square is still there after the form closes', async ({
  page,
}) => {
  await signedIn(page);
  await messageServer(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Go', exact: true }).or(link(page, 'Go')).first().click();
  const lesson = page.getByRole('button', { name: 'Begin' });
  await expect(lesson).toBeVisible();
  await openForm(page);
  await close(page);
  await expect(page).toHaveURL(/\/signal-tower\?open=koch/);
  await expect(lesson).toBeVisible();
});

for (const name of ['codebook-round', 'rush'])
  test(`Enter on the icon in ${name} opens the form and answers nothing`, async ({ page }) => {
    const saved = savedMinutes(page);
    await screen(name)(page);
    await messageServer(page);
    const drill = () => page.locator('.place-screen').innerText();
    const before = await drill();
    await icon(page).focus();
    await page.keyboard.press('Enter');
    await expect(form(page)).toBeVisible();
    await close(page);
    await expect(icon(page)).toBeFocused();
    expect((await drill()).match(/\d+ of \d+/)?.[0]).toBe(before.match(/\d+ of \d+/)?.[0]);
    await expect(page.getByTestId('copied')).toHaveText('Your copy appears here');
    expect(saved).toEqual([]);
  });

test('a finished room visited again isn’t named by the road’s current chapter', async ({
  page,
}) => {
  // Step 14 of the road, so chapter 1 has finished rooms to visit.
  await signedIn(page, [], [], morseSeed(13) as object);
  await messageServer(page);
  await page.goto('/signal-tower?open=journey');
  await expect(page.getByRole('region', { name: 'Your journey' })).toBeVisible();
  const rows = page.locator('.journey .settings__press[aria-expanded="false"]');
  const visit = page.getByRole('button', { name: /^Visit again: / }).first();
  await openForm(page);
  await expect(form(page)).toContainText('(Signal Tower, your journey)');
  await close(page);
  while (!(await visit.isVisible())) await rows.first().click();
  await aMoment(page);
  await visit.click();
  await expect(page.getByRole('button', { name: '← Your journey' })).toBeVisible();
  await openForm(page);
  await expect(form(page).locator('strong')).toHaveText(/^Signal Tower, [^,]+, from your journey$/);
  await close(page);
  // Still in the room, and the way back still goes to the journey.
  await page.getByRole('button', { name: '← Your journey' }).click();
  await expect(page.getByRole('region', { name: 'Your journey' })).toBeVisible();
});

// ---- Every screen says its own name ----

const place = (page: Page) => form(page).locator('strong');

test('Settings is what its icon sends, and its own row still says the place visited last', async ({
  page,
}) => {
  await signedIn(page);
  const server = await messageServer(page);
  await page.goto('/');
  await link(page, /^Market: /).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Market' })).toBeVisible();
  await home(page).click();
  await link(page, 'Settings').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  // Settings' link and its icon share a corner: a tap this soon is the second of a double tap.
  await aMoment(page);
  await openForm(page);
  await expect(place(page)).toHaveText('Settings');
  await box(page).fill('From the icon');
  await button(page, 'Send').click();
  await expect(said(page, SENT)).toBeVisible();
  await close(page);
  await page
    .getByRole('button', { name: NAME, exact: true })
    .and(page.locator('[aria-expanded]'))
    .click();
  const row = page.getByRole('main');
  await row.getByRole('textbox', { name: 'Your message' }).fill('From the row');
  await row.getByRole('button', { name: 'Send', exact: true }).click();
  await expect.poll(() => server.calls.map((c) => c.p_place)).toEqual(['Settings', 'Market']);
});

for (const [path, name] of [
  ['/settings', 'Settings'],
  ['/guidebook', 'Guidebook'],
  ['/whats-new', 'What’s new'],
  ['/nowhere', 'a page that doesn’t exist'],
  ['/house#roof', 'Your roof'],
  ['/house#ledger', 'Your House, Ledger'],
] as const)
  test(`the form on ${path} says it is from ${name}`, async ({ page }) => {
    if (path.endsWith('roof')) await screen('roof')(page);
    else await signedIn(page);
    await messageServer(page);
    if (!path.endsWith('roof')) await page.goto(path);
    const panel = page.getByRole('dialog', { name: 'Ledger' });
    if (path.endsWith('ledger')) await expect(panel).toBeVisible();
    else await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await aMoment(page);
    await openForm(page, path.endsWith('ledger') ? panel.locator('.message-icon') : icon(page));
    await expect(place(page)).toHaveText(name);
  });

for (const [hall, path, seed, closed] of [
  // In the Tower the road stands in chapter 2, so chapter 1’s row is closed.
  ['Signal Tower', 'signal-tower', morseSeed(13), true],
  ['Caravanserai', 'caravanserai', arabicSeed(13), false],
] as const) {
  test(`a step of the ${hall} played again is named, with its own chapter`, async ({ page }) => {
    await signedIn(page, [], [], seed as object);
    await messageServer(page);
    await page.goto(`/${path}?open=journey`);
    const rows = page.locator('.journey .settings__press[aria-expanded="false"]');
    const again = page.getByRole('button', { name: /^Play again: / }).first();
    // Chapter 1’s, finished; its rows are closed once the road stands further on.
    await expect(rows.or(again).first()).toBeVisible();
    if (closed) await rows.first().click();
    const title = (await again.getAttribute('aria-label'))?.replace('Play again: ', '');
    await aMoment(page);
    await again.click();
    await aMoment(page);
    await openForm(page);
    await expect(place(page)).toHaveText(`${hall}, chapter 1, ${title}`.slice(0, 60));
  });
}

test('Space on the icon in a Koch run opens the form and adds no gap to the copy', async ({
  page,
}) => {
  await screen('koch-run')(page);
  await messageServer(page);
  const copied = page.getByTestId('copied');
  const before = await copied.innerText();
  await icon(page).focus();
  await page.keyboard.press('Space');
  await expect(form(page)).toBeVisible();
  // The one-minute run (#1547) stands still under the form, and goes on after.
  const run = page.getByRole('progressbar', { name: 'Run' });
  const at = () => run.getAttribute('aria-valuenow').then(Number);
  await held(page);
  const stood = await at();
  await page.waitForTimeout(2000);
  expect(await at()).toBe(stood);
  await close(page);
  await expect(copied).toHaveText(before);
  await expect.poll(at).toBeGreaterThan(stood);
});

test('closed by mouse in a Koch run, Space is a gap again, not the form', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'a computer');
  await screen('koch-run')(page);
  await messageServer(page);
  const copied = page.getByTestId('copied');
  const before = await copied.innerText();
  await openForm(page);
  await close(page);
  await page.keyboard.press('Space');
  await expect(copied).not.toHaveText(before);
  await expect(form(page)).toHaveCount(0);
});

// ---- Space in the sending drill (#1574) ----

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

/** By Tab, as a player at a keyboard gets there: from the key down the desk. */
async function tabTo(page: Page, to: ReturnType<typeof inDrill>) {
  await morseKey(page).focus();
  for (let i = 0; i < 8; i++) {
    if (await to.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(to).toBeFocused();
}

test('Space on the icon in the sending drill opens the form and keys nothing', async ({ page }) => {
  await listenForTones(page);
  await sitAtKey(page);
  await icon(page).focus();
  await page.keyboard.press('Space', { delay: 80 });
  await expect(form(page)).toBeVisible();
  await close(page);
  await expect(icon(page)).toBeFocused();
  await expect(reading(page)).toHaveText('…');
  await expect(inDrill(page, 'Done')).toBeDisabled();
});

test('Space on Start over wipes the line, and keys nothing', async ({ page }) => {
  await sitAtKey(page);
  await dot(page);
  await tabTo(page, inDrill(page, 'Start over'));
  await page.keyboard.press('Space', { delay: 80 });
  await expect(inDrill(page, 'Done')).toBeDisabled();
  await expect(reading(page)).toHaveText('…');
});

test('Space on Hear it plays the line, and keys nothing', async ({ page }) => {
  await listenForTones(page);
  await sitAtKey(page);
  const read = await dot(page);
  await tabTo(page, inDrill(page, 'Hear it'));
  await forgetTones(page);
  await page.keyboard.press('Space', { delay: 80 });
  await expect.poll(async () => (await tones(page)).made).toBeGreaterThan(0);
  await expect(reading(page)).toHaveText(read);
});

test('Space on Done ends the drill with what was keyed, and nothing more', async ({ page }) => {
  await sitAtKey(page);
  const read = await dot(page);
  await tabTo(page, inDrill(page, 'Done'));
  await page.keyboard.press('Space', { delay: 80 });
  await expect(page.getByRole('heading', { name: 'Your fist' })).toBeVisible();
  await expect(page.locator('.send__compare div', { hasText: 'The tower read' })).toContainText(
    new RegExp(`read${read.replace('?', '\\?')}$`),
  );
});

test('Space on the key, the page or the words of the desk still keys', async ({ page }) => {
  await sitAtKey(page);
  for (const [where, focus] of [
    ['the key', () => morseKey(page).focus()],
    ['the page', () => page.evaluate(() => (document.activeElement as HTMLElement).blur())],
    ['the line to key', () => page.getByRole('group', { name: /^Key: / }).focus()],
    ['what the tower read', () => reading(page).focus()],
  ] as const) {
    await focus();
    await page.keyboard.press('Space', { delay: 60 });
    await expect(reading(page), where).toHaveText(/^[A-Z?]$/);
    await inDrill(page, 'Start over').click();
    await expect(reading(page), where).toHaveText('…');
  }
});

test('after a click on Start over or Hear it, or a form closed by mouse, Space keys', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'a computer');
  await sitAtKey(page);
  const keys = async (after: string) => {
    await page.keyboard.press('Space', { delay: 60 });
    await expect(reading(page), after).toHaveText(/^[A-Z?]$/);
    await expect(form(page), after).toHaveCount(0);
  };
  await inDrill(page, 'Start over').click();
  await keys('a click on Start over');
  await inDrill(page, 'Start over').click();
  await aMoment(page);
  await inDrill(page, 'Hear it').click();
  await keys('a click on Hear it');
  await inDrill(page, 'Start over').click();
  await aMoment(page);
  await openForm(page);
  await close(page);
  await keys('the form, closed by mouse');
});

test('a click there, then keying with the mouse on the brass key: Space still keys', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'a computer');
  await sitAtKey(page);
  const both = async (after: string) => {
    await morseKey(page).click({ delay: 60 });
    await page.keyboard.press('Space', { delay: 60 });
    await expect(reading(page), after).toHaveText(/^([IAMN]|[ET] ?[ET])$/);
    await expect(form(page), after).toHaveCount(0);
  };
  await inDrill(page, 'Start over').click();
  await both('a click on Start over');
  await inDrill(page, 'Start over').click();
  await aMoment(page);
  await inDrill(page, 'Hear it').click();
  await both('a click on Hear it');
  await inDrill(page, 'Start over').click();
  await aMoment(page);
  await openForm(page);
  await close(page);
  await both('the form, closed by mouse');
});

test('“Hear it” in the sending drill is silent under the form', async ({ page }) => {
  await listenForTones(page);
  await sitAtKey(page);
  await forgetTones(page);
  await inDrill(page, 'Hear it').click();
  await expect.poll(async () => (await tones(page)).sounding).toBeGreaterThan(0);
  await openForm(page);
  await expect.poll(async () => (await tones(page)).sounding).toBe(0);
});

// ---- The form's own file, loaded apart from the first load ----

const FORM_FILE = /\/assets\/MessageBoard-[^/]*\.js/;
const paused = (page: Page) => page.locator('html[data-paused]');

test('pressed before the form has come: the lesson waits at once, Escape and Back cancel', async ({
  page,
}) => {
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  await page.route(FORM_FILE, async (route) => {
    await held;
    await route.fallback();
  });
  await screen('codebook-round')(page);
  await messageServer(page);
  const count = async () =>
    (await page.locator('.place-screen').innerText()).match(/\d+ of \d+/)?.[0];
  const before = await count();
  await icon(page).focus();
  await page.keyboard.press('Enter');
  await expect(form(page).getByRole('status')).toHaveText('Opening…');
  await expect(paused(page)).toHaveCount(1);
  await page.keyboard.press('e');
  await aMoment(page);
  await page.keyboard.press('Escape');
  await expect(form(page)).toHaveCount(0);
  await expect(paused(page)).toHaveCount(0);
  await expect(icon(page)).toBeFocused();
  await aMoment(page);
  await icon(page).click();
  await expect(form(page)).toBeVisible();
  await page.goBack();
  await expect(form(page)).toHaveCount(0);
  await expect(paused(page)).toHaveCount(0);
  await aMoment(page);
  await openForm(page);
  arrive();
  await expect(box(page)).toBeVisible();
  await expect(paused(page)).toHaveCount(1);
  await close(page);
  expect(await count()).toBe(before);
  await expect(paused(page)).toHaveCount(0);
});

test('the form that didn’t load is said in its own dialog, and asked again there', async ({
  page,
}) => {
  let down = true;
  await page.route(FORM_FILE, (route) => (down ? route.abort() : route.fallback()));
  await screen('codebook-round')(page);
  await messageServer(page);
  const url = page.url();
  const said = form(page).getByRole('status');
  const focusInside = () =>
    form(page).evaluate((e) => e === document.activeElement || e.contains(document.activeElement));
  await icon(page).focus();
  await page.keyboard.press('Enter');
  await expect(said).toHaveText('The message form couldn’t open. Check your connection.');
  expect(await focusInside()).toBe(true);
  // The lesson waits until the dialog is closed, as under the form.
  await expect(paused(page)).toHaveCount(1);
  await expect(button(page, 'Reload')).toHaveCount(0);
  await aMoment(page);
  await button(page, 'Try again').press('Enter');
  // Failed again: now with a reload, for a release since.
  await expect(button(page, 'Reload')).toBeVisible();
  expect(await focusInside()).toBe(true);
  down = false;
  await aMoment(page);
  await button(page, 'Try again').press('Enter');
  await expect(box(page)).toBeVisible();
  expect(await focusInside()).toBe(true);
  await close(page);
  await expect(icon(page)).toBeFocused();
  await expect(paused(page)).toHaveCount(0);
  expect(page.url()).toBe(url);
});

test('the line drops and comes back: “Try again” opens the form, and the lesson is where it was (#1612)', async ({
  page,
}) => {
  // Two files the form imports, which nothing on this screen has loaded. Aborting them alone is the
  // dropped line (see places.spec.ts).
  const imported = /\/assets\/(said|noAnswer)-[\w-]{8}\.js/;
  let down = true;
  await page.route(imported, (route) => (down ? route.abort() : route.fallback()));
  await signedIn(page);
  await messageServer(page);
  await page.goto('/signal-tower?open=koch&run=short');
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.getByRole('button', { name: 'I’ve got it' }).click();
  const place = page.getByText('Which one was it? 1 / 10');
  await expect(place).toBeVisible();
  await page.evaluate(() => Object.assign(window, { stayed: true }));
  await icon(page).click();
  await expect(form(page).getByRole('status')).toContainText('couldn’t open');
  down = false;
  await aMoment(page);
  await button(page, 'Try again').click();
  await expect(box(page)).toBeVisible();
  await close(page);
  await expect(place).toBeVisible();
  expect(await page.evaluate(() => 'stayed' in window)).toBe(true);
});

test('from a room’s panel, a keyboard reaches the failed load and closes it', async ({ page }) => {
  await page.route(FORM_FILE, (route) => route.abort());
  await screen('ledger')(page);
  await messageServer(page);
  const own = page.getByRole('dialog', { name: 'Ledger' }).locator('.message-icon');
  // The panel has just opened: a key this soon is taken for a double press.
  await aMoment(page);
  await own.focus();
  await page.keyboard.press('Enter');
  await expect(form(page).getByRole('status')).toContainText('couldn’t open');
  await aMoment(page);
  await page.keyboard.press('Tab');
  await expect(button(page, 'Try again')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(button(page, 'Close')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(form(page)).toHaveCount(0);
  await expect(own).toBeFocused();
});

test('the form stands in what a phone’s keyboard leaves', async ({ page }) => {
  await signedIn(page);
  await messageServer(page);
  await page.goto('/guidebook');
  await openForm(page);
  await expect(box(page)).toBeVisible();
  // As a keyboard does: less to see, the window the same.
  await page.evaluate(() => {
    const view = window.visualViewport;
    if (!view) return;
    Object.defineProperty(view, 'height', { get: () => window.innerHeight - 200 });
    view.dispatchEvent(new Event('resize'));
  });
  await expect(page.locator('.dialog.message')).toHaveAttribute('style', /--below: 200px/);
});

// ---- The time under the form isn't counted ----

/** The minutes of each session the screen saves. */
function savedMinutes(page: Page) {
  const minutes: number[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_session_on'))
      minutes.push((r.postDataJSON() as { p_minutes: number }).p_minutes);
  });
  return minutes;
}

/** Opens the form, lets ten minutes pass under it, and closes it. */
async function tenMinutesAway(page: Page) {
  await openForm(page);
  await page.clock.fastForward('10:00');
  await close(page);
}

test('ten minutes under the form are no part of a spelling round’s minutes', async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.install();
  const minutes = savedMinutes(page);
  await signedIn(page, [], [], { lesson: 8, done: true, met: SLATE_IDS, sessions: 9 }, LESSON_ROWS);
  await messageServer(page);
  await page.goto('/caravanserai?open=write');
  await page.getByRole('button', { name: 'Spell it' }).click();
  const spelling = page.getByRole('textbox', { name: 'Your spelling, in Arabic' });
  await expect(spelling).toBeVisible();
  await tenMinutesAway(page);
  const done = page.getByText('Spell it · done');
  // Two wrong tries show the word, so any letters finish the round.
  for (;;) {
    await expect(spelling.or(done)).toBeVisible();
    if (await done.isVisible()) break;
    for (let i = 0; i < 2; i++) {
      await spelling.fill('ككك');
      await page.getByRole('button', { name: 'Check' }).click();
    }
    // “Next” takes no press in its first moment.
    await aMoment(page);
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect.poll(() => minutes.length).toBe(1);
  // Whole minutes or not: ten of them would be in it.
  expect(minutes[0]).toBeLessThan(5);
});

test('ten minutes under the form are no part of a Codebook round’s minutes', async ({ page }) => {
  test.setTimeout(90_000);
  await page.clock.install();
  const minutes = savedMinutes(page);
  await screen('codebook-round')(page);
  await messageServer(page);
  const key = page.locator('.lesson__pad .lesson__key').first();
  await expect(key).toBeEnabled({ timeout: 20_000 });
  await tenMinutesAway(page);
  const done = page.getByRole('button', { name: 'See the round' });
  for (let last = false; !last;) {
    await expect(key).toBeEnabled({ timeout: 20_000 });
    await key.click();
    await page.getByRole('button', { name: 'Answer' }).click();
    await aMoment(page);
    last = await done.isVisible();
    // By key: the faked clock is minutes ahead of a tap’s own time, which the button compares.
    await (last ? done : page.getByRole('button', { name: 'Next word' })).press('Enter');
  }
  await expect.poll(() => minutes.length).toBe(1);
  // Whole minutes or not: ten of them would be in it.
  expect(minutes[0]).toBeLessThan(5);
});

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

test('ten minutes under the form are no part of Forty Winters’ minutes', async ({ page }) => {
  test.setTimeout(90_000);
  await movableClock(page);
  await lineEndsSoon(page, 1);
  await page.addInitScript(() => (Math.random = () => 0));
  const minutes = savedMinutes(page);
  await signedIn(page, [], [], {
    unlocked: 41,
    met: [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'],
    ranks: ['listener', 'keyer', 'operator', 'telegraphist', 'signal-master', 'ghost'],
    rankTrials: ['lamp-signal', 'far-station', 'night-watch'],
  });
  await messageServer(page);
  await page.goto('/signal-tower?open=beacon&run=short');
  await page.getByRole('button', { name: 'Listen' }).click();
  await page.getByRole('button', { name: 'I have it' }).click({ timeout: 20_000 });
  for (const answer of ['Forty winters', 'The light', 'Whether she is there'])
    await page.getByLabel(answer, { exact: true }).check();
  await page.getByRole('button', { name: 'Answer it' }).click();
  await expect(morseKey(page)).toBeVisible();
  await openForm(page);
  await moveClock(page, 600_000);
  await close(page);
  await page.keyboard.press('Space', { delay: 60 });
  await inDrill(page, 'Done').click();
  await expect(page.getByRole('heading', { name: 'Not tonight' })).toBeVisible();
  await expect.poll(() => minutes.length).toBe(1);
  expect(minutes[0]).toBeLessThan(5);
});

// The YouTube stand-in: a player that keeps its state, and what it was asked to do.
const YT = `
window.__yt = { calls: [], state: -1 };
window.YT = { Player: class {
  constructor(el, o) {
    const f = document.createElement('iframe');
    f.title = 'YouTube video player';
    el.replaceWith(f);
    window.__yt.player = this;
    this.changed = (s) => { window.__yt.state = s; o.events.onStateChange?.({ data: s }); };
    setTimeout(o.events.onReady, 0);
  }
  getPlayerState() { return window.__yt.state; }
  getCurrentTime() { return 1; }
  getDuration() { return 200; }
  seekTo() { window.__yt.calls.push('seek'); }
  playVideo() { window.__yt.calls.push('play'); this.changed(1); }
  pauseVideo() { window.__yt.calls.push('pause'); this.changed(2); }
  destroy() {}
} };
window.onYouTubeIframeAPIReady();
`;

test('a playing song is paused under the form, takes no key, and goes on after', async ({
  page,
}) => {
  await page.route('**/iframe_api', (r) => r.fulfill({ contentType: 'text/javascript', body: YT }));
  await page.route('**/api/song', (r) => r.fulfill({ json: { state: 'ready', settled: true } }));
  const video = 'abcdefghijk';
  const song = {
    songbook: [{ video_id: video, opened_at: '2026-11-28T10:00:00Z', nudge: 0 }],
    songbook_lines: [],
    songs: [
      {
        video_id: video,
        title: 'Made-up song',
        state: 'ready',
        source: 'lrclib',
        lines: [{ start: 0, end: 4, ar: 'بيت كبير' }],
        explained: [],
        dialect: null,
      },
    ],
    song_fixes: [],
  };
  const state = {
    lesson: 8,
    done: true,
    guest: true,
    ranks: ['guest'],
    words: { chapter: 6, trials: [2, 3, 4, 5] },
  };
  await signedIn(page, [], [], state, [], { song });
  await messageServer(page);
  await page.goto('/caravanserai?open=song');
  const link = page.getByLabel('A YouTube link to a song in Arabic');
  await link.fill(`https://youtu.be/${video}`);
  await page.getByRole('button', { name: 'Sing it' }).click();
  await expect(page.getByTitle('YouTube video player')).toBeAttached();
  type Yt = { calls: string[]; state: number; player: { playVideo(): void } };
  const yt = () =>
    page.evaluate(() => {
      const { calls, state } = (window as unknown as { __yt: Yt }).__yt;
      return { calls: [...calls], state };
    });
  // As the player pressing play in the video.
  await page.evaluate(() => (window as unknown as { __yt: Yt }).__yt.player.playVideo());
  const typed = await link.inputValue();

  await openForm(page);
  await expect.poll(async () => (await yt()).state).toBe(2);
  const paused = await yt();
  // YouTube’s own keys, typed as words.
  await box(page).pressSequentially('k j l');
  for (const key of ['Backspace', 'Enter']) await page.keyboard.press(key);
  expect(await yt()).toEqual(paused);
  await expect(link).toHaveValue(typed);

  await close(page);
  await expect.poll(async () => (await yt()).state).toBe(1);
  expect((await yt()).calls).toEqual([...paused.calls, 'play']);
});

// ---- Where it is, and where it isn't ----

test('no icon where nobody is signed in, nor in the keeper’s room', async ({ context }) => {
  for (const name of ['front-page', 'sign-in', 'reset', 'join', 'keeper-home', 'keeper-people']) {
    const page = await context.newPage();
    await screen(name)(page);
    await expect(page.locator('.message-icon'), name).toHaveCount(0);
    await expect(page.getByRole('button', { name: NAME }), name).toHaveCount(0);
    await page.close();
  }
});

// One of each way a screen puts it at the top (docs/design/message-icon), from screens.ts.
const LAYOUTS = [
  [
    'square',
    'square-friends',
    'square-done',
    'notice-board',
    'market',
    'arena',
    'arena-challenged',
  ],
  ['house', 'corner', 'house-decorate', 'roof', 'roof-decorate', 'wardrobe', 'ledger'],
  ['friend-house', 'friend-roof', 'friend-shelf', 'fellowship', 'settings', 'guidebook'],
  ['tower', 'koch-meet', 'koch-run', 'recognition-round', 'sending-key', 'codebook-round'],
  [
    'courtyard',
    'arabic-lesson',
    'arabic-spell',
    'arabic-words-session',
    'arabic-chat',
    'journey-tower',
    'journey-courtyard',
  ],
  ['whats-new', 'lost', 'market-failed', 'tower-failed', 'wire', 'arabic-phrases'],
];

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

LAYOUTS.forEach((names, part) => {
  test(`the icon covers nothing: 320 px, sideways, 200% text (${part + 1})`, async ({
    context,
    isMobile,
  }) => {
    test.skip(!isMobile, 'phone sizes');
    test.setTimeout(90_000);
    const wrong: string[] = [];
    for (const name of names) {
      const page = await context.newPage();
      await screen(name)(page);
      for (const [width, height, big] of [
        [320, 700, false],
        [740, 360, false],
        [320, 700, true],
      ] as const) {
        await page.setViewportSize({ width, height });
        const style = big
          ? await page.addStyleTag({ content: ':root { font-size: 225% !important }' })
          : undefined;
        const at = `${name} ${width}x${height}${big ? ' 200%' : ''}`;
        wrong.push(...(await measure(page)).map((w) => `${at}: ${w}`));
        await style?.evaluate((el) => el.parentNode?.removeChild(el));
      }
      await page.close();
    }
    expect(wrong).toEqual([]);
  });
});
