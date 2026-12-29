import type { Page } from '@playwright/test';
import { expect, test, pastDoubleTap } from './fixtures.ts';
import { openStation } from './inn.ts';
import { GREETINGS, signedIn, type Extras } from './fake-supabase.ts';
import { fakeMic, marks, notQuite, record, toSayIt, understood, voice, wrote } from './say-it.ts';

// May your recordings go to Groq? (#1791): asked once, on a Say it card at the coffee corner, with
// a switch in Settings. After a yes each take is checked by itself; otherwise nothing is sent.
test.use(fakeMic);

const QUESTION =
  'May your recordings of words and phrases go to Groq, a company in the US, which writes down what it hears?';
const question = (page: Page) =>
  page.getByRole('group', { name: QUESTION }).or(page.getByRole('region', { name: QUESTION }));
const yes = (page: Page) => question(page).getByRole('button', { name: 'Yes, send them' });
const no = (page: Page) => question(page).getByRole('button', { name: 'No, keep them here' });
/** For a request the app makes within moments, so a missing one fails soon. */
const SOON = { timeout: 5000 };
/** Seen first, so that a missing question fails soon and by its name. */
async function answerWith(page: Page, button: typeof yes) {
  await expect(question(page)).toBeVisible();
  await button(page).click();
}
const ask = (page: Page) => page.getByRole('button', { name: 'Would they understand me?' });
const choiceSwitch = (page: Page) => page.getByRole('switch', { name: 'Feedback on what you say' });
/** What the switch’s row in Settings says aloud. */
const said = (page: Page) =>
  page.locator('.settings__row', { has: choiceSwitch(page) }).getByRole('status');
const couldnt = (page: Page) =>
  page
    .getByRole('alert')
    .or(page.getByRole('status'))
    .filter({ hasText: /couldn[’']t (save|check|read)/i })
    .first();
const card = (page: Page, n: number) => page.getByText(`Say it · ${n} of 15`);
const rate = (page: Page) => page.getByRole('button', { name: 'Close enough' }).click();
const again = (page: Page) => record(page, '● Record again');

type Choice = NonNullable<Extras['recordings']>;
const chose = (send_recordings: boolean | null = null): Choice => ({ send_recordings });

/**
 * Our function, faked: it hears what the card asks for, unless `reply` says otherwise. It counts
 * the requests; `sentTakes` says which recordings they carried.
 */
async function fakeCheck(page: Page) {
  const check = {
    count: 0,
    auth: '',
    reply: null as null | { status?: number; json: object },
  };
  await page.addInitScript(() => {
    const made: unknown[] = [];
    const sent: number[] = [];
    Object.assign(window, { sentTakes: sent });
    const url = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (o) => {
      if (o instanceof Blob && o.type.startsWith('audio/')) made.push(o);
      return url(o);
    };
    const append = FormData.prototype.append as (...a: unknown[]) => void;
    FormData.prototype.append = function (this: FormData, ...a: unknown[]) {
      if (a[0] === 'audio') sent.push(made.indexOf(a[1]));
      append.apply(this, a);
    };
  });
  await page.route('**/api/understood', async (route) => {
    check.count++;
    check.auth = route.request().headers()['authorization'] ?? '';
    const reply = check.reply;
    const text = (await page.locator('.arabic__phrase-ar').textContent()) ?? '';
    await route.fulfill(reply ?? { json: { text, left: 99 } });
  });
  return check;
}

/**
 * The takes sent since the page loaded, by number. 0 is the one `toSayIt` makes while meeting a
 * phrase; 1 is the first on a Say it card.
 */
const sentTakes = (page: Page) =>
  page.evaluate(() => (window as unknown as { sentTakes: number[] }).sentTakes);

async function toCorner(page: Page) {
  await page.goto('/caravanserai');
  await openStation(page, 'Common room', /Coffee corner/);
  await toSayIt(page);
}

/** A player with this choice, on the first Say it card. */
async function onSayIt(page: Page, choice = chose(), writes: unknown[] = []) {
  await signedIn(page, writes, [], null, GREETINGS, { recordings: choice });
  const check = await fakeCheck(page);
  await toCorner(page);
  return check;
}

/** The app's next read of the choice: ask for it before the press that causes it. */
const choiceRead = (page: Page) =>
  page.waitForResponse(
    (r) => r.request().method() === 'GET' && r.url().includes('send_recordings'),
  );

/** The reads or the writes of the choice wait until released, or fail. */
async function onChoice(page: Page, method: 'GET' | 'PATCH') {
  const waiting: (() => void)[] = [];
  const state = {
    mode: 'pass' as 'pass' | 'hold' | 'fail',
    release: () => waiting.splice(0).forEach((go) => go()),
  };
  await page.route('**/rest/v1/profiles?*', async (route) => {
    const r = route.request();
    const about = method === 'GET' ? r.url() : (r.postData() ?? '');
    if (r.method() !== method || !about.includes('send_recordings')) return route.fallback();
    if (state.mode === 'hold') await new Promise<void>((go) => waiting.push(go));
    if (state.mode === 'fail') return route.fulfill({ status: 500, json: { message: 'no' } });
    await route.fallback();
  });
  return state;
}

test('before an answer nothing is sent; a yes sends that take, and each later one without a press', async ({
  page,
}) => {
  const choice = chose();
  const check = await onSayIt(page, choice);
  await expect(question(page)).toHaveCount(0);
  await record(page);
  await expect(question(page)).toContainText(
    'Then you get feedback each time you stop, starting with this recording. You can change this in Settings.',
  );
  await expect(yes(page)).toBeVisible();
  await expect(no(page)).toBeVisible();

  // Recording again and rating work beside it, and passed over it comes again.
  await again(page);
  await expect(question(page)).toBeVisible();
  await pastDoubleTap(page);
  await rate(page);
  await expect(card(page, 2)).toBeVisible();
  await record(page);
  await expect(question(page)).toBeVisible();
  await pastDoubleTap(page);
  expect(check.count).toBe(0);
  expect(choice.send_recordings).toBeNull();

  // The yes covers this recording, and none of the earlier ones.
  await answerWith(page, yes);
  await expect(understood(page)).toBeVisible();
  await expect(question(page)).toHaveCount(0);
  await expect(ask(page)).toHaveCount(0);
  expect(choice.send_recordings).toBe(true);
  expect(check.auth).toMatch(/^Bearer \S+/);
  expect(await sentTakes(page)).toEqual([3]);

  check.reply = { json: { text: 'شكرا كتير', left: 98 } };
  await again(page);
  await expect(notQuite(page)).toBeVisible();

  // The next card asks nothing, and nothing is sent twice.
  check.reply = null;
  await rate(page);
  await record(page);
  await expect(understood(page)).toBeVisible();
  await expect(question(page)).toHaveCount(0);
  await pastDoubleTap(page);
  expect(await sentTakes(page)).toEqual([3, 4, 5]);
  expect(check.count).toBe(3);
});

test('a silent take while meeting sends nothing; switched off on another device, the next take isn’t sent', async ({
  page,
}) => {
  const choice = chose(true);
  const check = await onSayIt(page, choice);
  await record(page);
  await expect(understood(page)).toBeVisible();
  // Take 0, made while meeting the phrase, was silent: it stayed here even after a yes.
  expect(await sentTakes(page)).toEqual([1]);

  choice.send_recordings = false;
  const read = choiceRead(page);
  await again(page);
  await read;
  await expect(ask(page)).toBeVisible();
  await expect(question(page)).toHaveCount(0);
  await pastDoubleTap(page);
  expect(check.count).toBe(1);

  await ask(page).click();
  await expect(understood(page)).toBeVisible();
  expect(await sentTakes(page)).toEqual([1, 2]);
});

// Changed by #1793: meeting a phrase had no question and sent nothing, even after a yes.
test('meeting a phrase asks too, and after the yes each take is checked by itself', async ({
  page,
}) => {
  const choice = chose();
  await signedIn(page, [], [], null, GREETINGS, { recordings: choice });
  const check = await fakeCheck(page);
  await page.goto('/caravanserai');
  await openStation(page, 'Common room', /Coffee corner/);
  await voice(page);
  await page.getByRole('button', { name: 'Meet the phrases' }).click();
  await record(page);
  await expect(question(page)).toBeVisible();
  await pastDoubleTap(page);
  expect(check.count).toBe(0);

  await answerWith(page, yes);
  await expect(understood(page)).toBeVisible();
  await expect(marks(page)).toBeVisible();
  await expect(ask(page)).toHaveCount(0);
  expect(choice.send_recordings).toBe(true);
  expect(await sentTakes(page)).toEqual([0]);

  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Next' }).click();
  await record(page);
  await expect(understood(page)).toBeVisible();
  await expect(question(page)).toHaveCount(0);
  expect(await sentTakes(page)).toEqual([0, 1]);
});

test('Settings has the switch before the question ever came: on sends, off stops', async ({
  page,
}) => {
  test.slow(); // two walks to Say it
  const choice = chose();
  await signedIn(page, [], [], null, GREETINGS, { recordings: choice });
  const check = await fakeCheck(page);
  await page.goto('/settings');
  const toggle = choiceSwitch(page);
  await expect(toggle).not.toBeChecked();
  // What goes where, and that the inn and the songs are apart from it.
  const row = page.locator('.settings__row', { has: toggle });
  await expect(row).toContainText('Groq');
  await expect(row).toContainText(/\binn\b/i);
  await expect(row).toContainText(/song/i);
  // Switching on lands, but its answer is lost: what is held is shown, never off.
  await page.route(
    '**/rest/v1/profiles?*',
    (route) => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      choice.send_recordings = true;
      return route.fulfill({ status: 500, json: { message: 'no' } });
    },
    { times: 1 },
  );
  await toggle.focus();
  const readBack = choiceRead(page);
  await page.keyboard.press('Space');
  await readBack;
  await expect(toggle).not.toHaveAttribute('aria-busy');
  await expect(toggle).toBeChecked();
  await expect(toggle).toBeFocused();
  await expect.poll(() => choice.send_recordings).toBe(true);

  await page.getByRole('link', { name: '← Back to the square' }).click();
  await toCorner(page);
  await record(page);
  await expect(understood(page)).toBeVisible();
  await expect(question(page)).toHaveCount(0);
  expect(await sentTakes(page)).toEqual([1]);

  await page.goto('/settings');
  await expect(toggle).toBeChecked();
  await pastDoubleTap(page);
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect.poll(() => choice.send_recordings).toBe(false);
  // It stays off, and is shown off, after coming back.
  await page.reload();
  await expect(toggle).not.toBeChecked();

  await toCorner(page);
  await record(page);
  await expect(ask(page)).toBeVisible();
  await expect(question(page)).toHaveCount(0);
  await pastDoubleTap(page);
  expect(await sentTakes(page)).toEqual([]);
  expect(check.count).toBe(1);
});

test('in Settings, the switch never shows off while recordings may be going', async ({ page }) => {
  const choice = chose(true);
  await signedIn(page, [], [], null, [], { recordings: choice });
  const saving = await onChoice(page, 'PATCH');
  const reading = await onChoice(page, 'GET');
  const toggle = choiceSwitch(page);
  // Not read at all: said, with no switch to show a yes as off.
  reading.mode = 'fail';
  await page.goto('/settings');
  await expect(page.getByText('Couldn’t check this. Reload to try again.')).toBeVisible();
  await expect(toggle).toHaveCount(0);
  reading.mode = 'pass';
  await page.reload();
  await expect(toggle).toBeChecked();

  // Switching off doesn’t save: still on, and said.
  saving.mode = 'fail';
  await toggle.click();
  await expect(said(page)).toHaveText('Couldn’t save that. Try again.');
  await expect(toggle).toBeChecked();

  // Nor can it be read back.
  reading.mode = 'fail';
  await pastDoubleTap(page);
  await toggle.click();
  await expect(said(page)).toContainText('it may be on');
  await expect(toggle).toBeChecked();
});

test('a choice that can’t be saved or read sends nothing and says so', async ({ page }) => {
  const choice = chose();
  const check = await onSayIt(page, choice);
  const saving = await onChoice(page, 'PATCH');
  const unsaved = page.getByText('Couldn’t save that, so nothing was sent. Try again.');
  const writes = choiceWrites(page);
  saving.mode = 'hold';
  await record(page);
  await answerWith(page, no);
  // A stray “Yes” while the “No” is still on its way changes nothing.
  await pastDoubleTap(page);
  await yes(page).evaluate((b: HTMLElement) => b.click());
  await pastDoubleTap(page);
  expect(writes).toEqual([false]);
  expect(check.count).toBe(0);
  saving.mode = 'fail';
  saving.release();
  await expect(unsaved).toBeVisible();
  await again(page);
  await answerWith(page, yes);
  await expect(unsaved).toBeVisible();

  // Recorded again before the save gave up: the new take says so, and asks again.
  saving.mode = 'hold';
  await pastDoubleTap(page); // the answer before holds presses back for a moment
  await answerWith(page, yes);
  await again(page);
  await expect(page.getByText('One moment…')).toBeVisible(); // the new take, waiting for the save
  saving.mode = 'fail';
  saving.release();
  await expect(question(page)).toBeVisible();
  await expect(unsaved).toBeVisible();
  await pastDoubleTap(page);
  expect(check.count).toBe(0);
  expect(choice.send_recordings).toBeNull();

  saving.mode = 'pass';
  await again(page);
  await answerWith(page, yes);
  await expect(understood(page)).toBeVisible();
  expect(await sentTakes(page)).toEqual([4]);

  // Saved as a yes, but it can’t be read now.
  const reading = await onChoice(page, 'GET');
  reading.mode = 'fail';
  await again(page);
  await expect(couldnt(page)).toBeVisible();
  await pastDoubleTap(page);
  expect(await sentTakes(page)).toEqual([4]);
});

test('recorded again and gone on while the yes is being saved: only the take on the card is sent', async ({
  page,
}) => {
  const choice = chose();
  const check = await onSayIt(page, choice);
  const saving = await onChoice(page, 'PATCH');
  saving.mode = 'hold';
  await record(page);
  await answerWith(page, yes);
  await again(page);
  await pastDoubleTap(page);
  await rate(page);
  await expect(card(page, 2)).toBeVisible();
  // The next card’s take waits for the save too, and isn’t asked again.
  await record(page);
  await pastDoubleTap(page);
  await expect(question(page)).toHaveCount(0);
  expect(check.count).toBe(0);
  saving.mode = 'pass';
  saving.release();
  await expect(understood(page)).toBeVisible();
  await pastDoubleTap(page);
  expect(await sentTakes(page)).toEqual([3]);
  expect(choice.send_recordings).toBe(true);
});

test('a take replaced or left while the choice is being read is never sent', async ({ page }) => {
  const check = await onSayIt(page, chose(true));
  const reading = await onChoice(page, 'GET');
  const firstRead = () => page.waitForRequest((r) => r.url().includes('send_recordings'), SOON);
  const readBack = async () => {
    const read = choiceRead(page);
    reading.mode = 'pass';
    reading.release();
    await read;
    await pastDoubleTap(page);
  };

  // Being replaced: the next take is recording when the read comes back.
  reading.mode = 'hold';
  let first = firstRead();
  await record(page);
  await first;
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '● Record again' }).click();
  await expect(page.getByRole('button', { name: '■ Stop' })).toBeVisible();
  await readBack();
  expect(check.count).toBe(0);
  await page.getByRole('button', { name: '■ Stop' }).click();
  await expect(understood(page)).toBeVisible();
  expect(await sentTakes(page)).toEqual([2]);

  // Left: gone on to the next card.
  reading.mode = 'hold';
  first = firstRead();
  await again(page);
  await first;
  await pastDoubleTap(page);
  await rate(page);
  await expect(card(page, 2)).toBeVisible();
  await readBack();
  expect(check.count).toBe(1);
  await expect(wrote(page)).toHaveCount(0);
});

test('a yes that reaches the server after a saved no leaves the no', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the same on both');
  test.slow(); // the save's own 10 s
  const choice = chose();
  const arrived: unknown[] = []; // every write of the profile that reached the database
  const check = await onSayIt(page, choice, arrived);
  const saving = await onChoice(page, 'PATCH');
  saving.mode = 'hold';
  await record(page);
  await answerWith(page, yes);
  // Let through while still waited for, after a no from another device: not saved, and said.
  await pastDoubleTap(page);
  Object.assign(choice, { send_recordings: false, send_recordings_turn: 1 });
  saving.release();
  await expect(couldnt(page)).toBeVisible();
  expect(choice.send_recordings).toBe(false);

  // Given up on after 10 s, and let through after a no from this card.
  arrived.length = 0;
  choice.send_recordings = null; // so that the card asks again
  await again(page);
  await answerWith(page, yes);
  await expect(couldnt(page)).toBeVisible({ timeout: 15_000 });
  saving.mode = 'pass';
  await again(page);
  await answerWith(page, no);
  await expect.poll(() => choice.send_recordings).toBe(false);
  saving.release();
  await expect
    .poll(() => arrived)
    .toContainEqual(expect.objectContaining({ send_recordings: true }));
  expect(choice.send_recordings).toBe(false);
  expect(check.count).toBe(0);
});

/** What each save of the choice asked for, in order. */
function choiceWrites(page: Page) {
  const writes: boolean[] = [];
  page.on('request', (r) => {
    const body = r.method() === 'PATCH' ? r.postData() : null;
    if (body?.includes('send_recordings'))
      writes.push((JSON.parse(body) as { send_recordings: boolean }).send_recordings);
  });
  return writes;
}

// The clock stands still from the first “Stop”, so “not ready yet” lasts as long as the test says.
test('the answers take only a press begun once the question has come to rest', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'the same on both');
  await page.clock.install();
  await onSayIt(page);
  const writes = choiceWrites(page);
  const saving = await onChoice(page, 'PATCH');
  saving.mode = 'fail'; // so the question stays, to be pressed again
  const reading = await onChoice(page, 'GET');
  reading.mode = 'hold';
  const stop = page.getByRole('button', { name: '■ Stop' });
  const scriptClick = () => yes(page).evaluate((b: HTMLElement) => b.click());
  const atRest = async () => {
    await page.clock.runFor(1100);
    await expect(yes(page)).toBeEnabled();
  };
  const nextTake = async () => {
    await page.clock.runFor(600); // past a double tap
    await page.getByRole('button', { name: '● Record again' }).click();
    await page.clock.runFor(600);
    // Real time, which the page’s clock doesn’t hold: a shorter take has no sound in it (#1793).
    await new Promise((go) => setTimeout(go, 500));
    await stop.click();
    await expect(question(page)).toBeVisible();
    await expect(yes(page)).toBeDisabled();
  };
  const saved = (...all: boolean[]) => expect.poll(() => writes).toEqual(all);

  await pastDoubleTap(page);
  await page.getByRole('button', { name: '● Record yourself' }).click();
  await pastDoubleTap(page);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await stop.click();

  await expect(page.getByRole('button', { name: '▶ You' })).toBeVisible();
  reading.mode = 'pass';
  reading.release();
  await expect(question(page)).toBeVisible();

  // A click with no press of its own, too soon; a mouse held from before; a page still scrolling.
  await scriptClick();
  await yes(page).hover();
  await page.mouse.down();
  await page.clock.runFor(900);
  await page.evaluate(() => document.dispatchEvent(new Event('scroll')));
  await page.clock.runFor(900);
  await expect(yes(page)).toBeDisabled();
  await atRest();
  await page.mouse.up();
  await no(page).click();
  await saved(false);

  // Space held from before.
  await nextTake();
  await yes(page).focus();
  await page.keyboard.down(' ');
  await atRest();
  await page.keyboard.up(' ');
  await no(page).click();
  await saved(false, false);

  // Enter held from before, and still repeating after.
  await nextTake();
  await yes(page).focus();
  await page.keyboard.down('Enter');
  await atRest();
  for (let i = 0; i < 3; i++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await no(page).click();
  await saved(false, false, false);

  // Hurried Enters, and a tap beside the buttons, start the second again. Tab doesn’t.
  await nextTake();
  await yes(page).focus();
  for (let i = 0; i < 6; i++) {
    await page.clock.runFor(400);
    await page.keyboard.press('Enter');
  }
  await page.clock.runFor(900);
  await question(page).getByText('May your recordings').click();
  await page.clock.runFor(900);
  await expect(yes(page)).toBeDisabled();
  await page.keyboard.press('Tab');
  await atRest();
  await yes(page).focus();
  await page.keyboard.press('Enter');
  await saved(false, false, false, true);
});

test('by keyboard: the question is announced, and the answer keeps the focus', async ({ page }) => {
  await onSayIt(page);
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '● Record yourself' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: '■ Stop' })).toBeFocused();
  // The places a screen reader is already listening to, before anything is put in them.
  await page.evaluate(() => {
    for (const live of document.querySelectorAll(
      '[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"], [role="log"], output',
    ))
      live.setAttribute('data-listening', '');
  });
  await pastDoubleTap(page);
  await page.keyboard.press('Enter');
  await expect(question(page)).toBeVisible();
  // Said by a region that was there, by an alert, or by the focus going to it.
  await expect
    .poll(() =>
      question(page).evaluate(
        (q) =>
          !!q.closest('[data-listening], [role="alert"]') ||
          q.contains(document.activeElement) ||
          [...document.querySelectorAll('[data-listening], [role="alert"]')].some((l) =>
            l.textContent.includes('May your recordings'),
          ),
      ),
    )
    .toBe(true);

  const button = yes(page);
  for (let i = 0; i < 8; i++) {
    if (await button.evaluate((b) => b === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(button).toBeFocused();
  await expect(button).toBeEnabled();
  // Every frame from here on: was the focus ever on the body?
  await page.evaluate(() => {
    const look = () => {
      if (document.activeElement === document.body) document.body.dataset.lost = 'yes';
      requestAnimationFrame(look);
    };
    look();
  });
  await pastDoubleTap(page);
  await page.keyboard.press('Enter');
  await expect(understood(page)).toBeVisible();
  await expect(question(page)).toHaveCount(0);
  await pastDoubleTap(page);
  await expect(page.locator('body')).not.toHaveAttribute('data-lost');
  await expect(card(page, 1)).toBeVisible();
});

test('on the smallest phone, both answers are in reach and weigh the same', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await onSayIt(page);
  await record(page);
  await expect(question(page)).toBeVisible();
  // While they aren’t ready both are drawn as off, and nothing would tell them apart.
  await expect(yes(page)).toBeEnabled();
  await expect(no(page)).toBeEnabled();
  const looks: string[] = [];
  for (const button of [yes(page), no(page)]) {
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport({ ratio: 1 });
    const box = await button.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    looks.push(
      await button.evaluate((b) => {
        const s = getComputedStyle(b);
        const r = b.getBoundingClientRect();
        // Nothing lies over it.
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return JSON.stringify([
          b.contains(top),
          s.backgroundColor,
          s.backgroundImage,
          // A button’s look is its drawn art and the color of its words (button.css).
          s.borderImageSource,
          s.color,
          s.borderColor,
          s.fontSize,
          s.fontWeight,
        ]);
      }),
    );
  }
  expect(looks[0]).toContain('[true,');
  expect(looks[1]).toBe(looks[0]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await answerWith(page, yes);
  await expect(understood(page)).toBeVisible();
});
