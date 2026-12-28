import type { Page } from '@playwright/test';
import { expect, test, pastDoubleTap } from './fixtures.ts';
import { openStation } from './inn.ts';
import { GREETINGS, signedIn, type Extras } from './fake-supabase.ts';
import { doublePress, heldEnter } from './second-tap.ts';
import { fakeMic, record, toSayIt } from './say-it.ts';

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
const understood = (page: Page) => page.getByText('Understood ✓ · Groq heard');
const notQuite = (page: Page) => page.getByText('Not quite · Groq heard');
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

/** A read of the answer itself, not the count a save reads before it writes (#1861). */
const readsAnswer = (url: string) =>
  url.includes('send_recordings') && !url.includes('send_recordings_turn');

/** The app's next read of the choice: ask for it before the press that causes it. */
const choiceRead = (page: Page) =>
  page.waitForResponse((r) => r.request().method() === 'GET' && readsAnswer(r.url()));

/** The reads or the writes of the choice wait until released, or fail. */
async function onChoice(page: Page, method: 'GET' | 'PATCH') {
  const waiting: (() => void)[] = [];
  const state = {
    mode: 'pass' as 'pass' | 'hold' | 'fail',
    release: () => waiting.splice(0).forEach((go) => go()),
  };
  await page.route('**/rest/v1/profiles?*', async (route) => {
    const r = route.request();
    const ours =
      method === 'GET' ? readsAnswer(r.url()) : r.postData()?.includes('send_recordings');
    if (r.method() !== method || !ours) return route.fallback();
    if (state.mode === 'hold') await new Promise<void>((go) => waiting.push(go));
    if (state.mode === 'fail') return route.fulfill({ status: 500, json: { message: 'no' } });
    await route.fallback();
  });
  return state;
}

/** The take really plays. */
async function hearsSelf(page: Page) {
  await page.evaluate(() => {
    delete document.body.dataset.played;
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = async function (this: HTMLMediaElement) {
      await play.call(this);
      if (this.src.startsWith('blob:')) document.body.dataset.played = 'you';
    };
  });
  await page.getByRole('button', { name: '▶ You' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-played', 'you');
}

test('before an answer nothing is sent, the card works on, and the question comes again', async ({
  page,
}) => {
  const choice = chose();
  const check = await onSayIt(page, choice);
  await expect(question(page)).toHaveCount(0);

  await record(page);
  await expect(question(page)).toBeVisible();
  await expect(question(page)).toContainText(
    'Then you get feedback each time you stop, starting with this recording. You can change this in Settings.',
  );
  await expect(yes(page)).toBeVisible();
  await expect(no(page)).toBeVisible();

  // Playing back, recording again and rating all work beside it.
  await hearsSelf(page);
  await again(page);
  await expect(question(page)).toBeVisible();
  await pastDoubleTap(page);
  await rate(page);
  await expect(card(page, 2)).toBeVisible();

  // Passed over, it comes again.
  await record(page);
  await expect(question(page)).toBeVisible();
  await pastDoubleTap(page);
  expect(check.count).toBe(0);
  expect(choice.send_recordings).toBeNull();

  // The yes covers this recording, and none of the earlier ones.
  await answerWith(page, yes);
  await expect(understood(page)).toBeVisible();
  expect(await sentTakes(page)).toEqual([3]);
});

test('a yes sends that take once, and each later one without a press', async ({ page }) => {
  const choice = chose();
  const check = await onSayIt(page, choice);
  await record(page);
  // A tap too soon is refused, and leaves nothing behind: a screen reader’s click, which has no
  // press of its own, then answers at the first go.
  await expect(yes(page)).toBeVisible();
  await yes(page).click({ force: true });
  await expect(yes(page)).toBeEnabled();
  expect(choice.send_recordings).toBeNull();
  await yes(page).evaluate((b: HTMLElement) => b.click());
  await expect(understood(page)).toBeVisible();
  await expect(question(page)).toHaveCount(0);
  await expect(ask(page)).toHaveCount(0);
  expect(choice.send_recordings).toBe(true);
  expect(check.auth).toMatch(/^Bearer \S+/);

  // Listening again sends nothing again.
  await hearsSelf(page);
  await page.getByRole('button', { name: '▶ Speaker' }).click();
  await pastDoubleTap(page);
  expect(await sentTakes(page)).toEqual([1]);

  check.reply = { json: { text: 'شكرا كتير', left: 98 } };
  await again(page);
  await expect(notQuite(page)).toBeVisible();
  expect(await sentTakes(page)).toEqual([1, 2]);

  // The learner still rates, and the next card asks nothing.
  check.reply = null;
  await rate(page);
  await expect(card(page, 2)).toBeVisible();
  await record(page);
  await expect(understood(page)).toBeVisible();
  await expect(question(page)).toHaveCount(0);
  await pastDoubleTap(page);
  expect(await sentTakes(page)).toEqual([1, 2, 3]);
  expect(check.count).toBe(3);
});

test('a no sends nothing by itself, and the button checks the one recording', async ({ page }) => {
  const choice = chose();
  const check = await onSayIt(page, choice);
  await record(page);
  await answerWith(page, no);
  await expect(question(page)).toHaveCount(0);
  await expect(ask(page)).toBeVisible();
  await expect(page.getByText('Sends this recording to Groq')).toBeVisible();
  await expect.poll(() => choice.send_recordings).toBe(false);
  await pastDoubleTap(page);
  expect(check.count).toBe(0);

  await ask(page).click();
  await expect(understood(page)).toBeVisible();
  expect(await sentTakes(page)).toEqual([1]);

  await again(page);
  await pastDoubleTap(page);
  await expect(ask(page)).toBeVisible();
  expect(check.count).toBe(1);

  await rate(page);
  await record(page);
  await pastDoubleTap(page);
  await expect(ask(page)).toBeVisible();
  await expect(question(page)).toHaveCount(0);
  expect(check.count).toBe(1);
});

for (const answer of [true, false])
  test(`answered ${answer ? 'yes' : 'no'} on one device, a second doesn’t ask`, async ({
    page,
    browser,
  }) => {
    test.slow(); // two walks to Say it
    const choice = chose();
    await onSayIt(page, choice);
    await record(page);
    await answerWith(page, answer ? yes : no);
    await expect.poll(() => choice.send_recordings).toBe(answer);

    const other = await (await browser.newContext()).newPage();
    const check = await onSayIt(other, choice);
    const read = choiceRead(other);
    await record(other);
    await read;
    await expect(answer ? understood(other) : ask(other)).toBeVisible();
    await pastDoubleTap(other);
    await expect(question(other)).toHaveCount(0);
    expect(await sentTakes(other)).toEqual(answer ? [1] : []);
    expect(check.count).toBe(answer ? 1 : 0);
    await other.context().close();
  });

test('switched off on another device while the card is open, the next take isn’t sent', async ({
  page,
}) => {
  const choice = chose(true);
  const check = await onSayIt(page, choice);
  await record(page);
  await expect(understood(page)).toBeVisible();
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

test('meeting a phrase has no question and sends nothing, even after a yes', async ({ page }) => {
  await signedIn(page, [], [], null, GREETINGS, { recordings: chose(true) });
  const check = await fakeCheck(page);
  await page.goto('/caravanserai');
  await openStation(page, 'Common room', /Coffee corner/);
  await page.getByRole('button', { name: 'Meet the phrases' }).click();
  await record(page);
  await expect(page.getByRole('button', { name: '▶ You' })).toBeVisible();
  await pastDoubleTap(page);
  await expect(question(page)).toHaveCount(0);
  await expect(ask(page)).toHaveCount(0);
  expect(check.count).toBe(0);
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
  await toggle.focus();
  await page.keyboard.press('Space');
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

test('in Settings, a choice that can’t be saved says so and stays off', async ({ page }) => {
  const choice = chose();
  await signedIn(page, [], [], null, [], { recordings: choice });
  const saving = await onChoice(page, 'PATCH');
  saving.mode = 'fail';
  await page.goto('/settings');
  const toggle = choiceSwitch(page);
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(said(page)).toHaveText('Couldn’t save that. Try again.');
  await expect(toggle).not.toBeChecked();
  expect(choice.send_recordings).toBeNull();

  saving.mode = 'pass';
  await pastDoubleTap(page);
  await toggle.click();
  await expect.poll(() => choice.send_recordings).toBe(true);
  await expect(toggle).toBeChecked();
});

test('in Settings, a save that can’t be checked never shows the switch off', async ({ page }) => {
  const choice = chose(true);
  await signedIn(page, [], [], null, [], { recordings: choice });
  const saving = await onChoice(page, 'PATCH');
  const reading = await onChoice(page, 'GET');
  // Not read at all: said, with no switch to show a yes as off.
  reading.mode = 'fail';
  await page.goto('/settings');
  const toggle = choiceSwitch(page);
  await expect(page.getByText('Couldn’t check this. Reload to try again.')).toBeVisible();
  await expect(toggle).toHaveCount(0);
  reading.mode = 'pass';
  await page.reload();
  await expect(toggle).toBeChecked();
  saving.mode = 'fail';
  reading.mode = 'fail';
  await toggle.click();
  await expect(said(page)).toContainText('it may be on');
  await expect(toggle).toBeChecked();
});

test('in Settings, a save that landed with its answer lost isn’t called failed', async ({
  page,
}) => {
  const choice = chose(true);
  await signedIn(page, [], [], null, [], { recordings: choice });
  await page.route('**/rest/v1/profiles?*', (route) => {
    const r = route.request();
    if (r.method() !== 'PATCH' || !r.postData()?.includes('send_recordings'))
      return route.fallback();
    choice.send_recordings = false;
    return route.fulfill({ status: 500, json: { message: 'no' } });
  });
  await page.goto('/settings');
  const toggle = choiceSwitch(page);
  await expect(toggle).toBeChecked();
  const read = choiceRead(page);
  await toggle.click();
  await read;
  await expect(toggle).not.toHaveAttribute('aria-busy');
  await expect(toggle).not.toBeChecked();
  await expect(page.getByText(/couldn[’']t (save|check)/i)).toHaveCount(0);
});

test('an answer that can’t be saved sends nothing and says so', async ({ page }) => {
  const choice = chose();
  const check = await onSayIt(page, choice);
  const saving = await onChoice(page, 'PATCH');
  saving.mode = 'fail';

  await record(page);
  await answerWith(page, no);
  await expect(couldnt(page)).toBeVisible();

  await again(page);
  await answerWith(page, yes);
  await expect(couldnt(page)).toBeVisible();
  await hearsSelf(page); // comparing by ear works
  await pastDoubleTap(page);
  expect(check.count).toBe(0);
  expect(choice.send_recordings).toBeNull();

  // Still not asked, as far as the profile knows: it comes again, and can be saved now.
  saving.mode = 'pass';
  await again(page);
  await answerWith(page, yes);
  await expect(understood(page)).toBeVisible();
  expect(await sentTakes(page)).toEqual([3]);
});

test('a yes given up on, landing after a saved no, leaves the no', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the same on both');
  test.slow(); // the save's own 10 s
  const choice = chose();
  const arrived: unknown[] = []; // every write of the profile that reached the database
  const check = await onSayIt(page, choice, arrived);
  const saving = await onChoice(page, 'PATCH');
  saving.mode = 'hold';
  await record(page);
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

test('a save that fails after the player went on is said, until one works', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'the same on both');
  await onSayIt(page);
  const writes = choiceWrites(page);
  const saving = await onChoice(page, 'PATCH');
  const unsaved = page.getByText('Couldn’t save that, so nothing was sent. Try again.');

  // Recorded again on the same card before the save gave up.
  saving.mode = 'hold';
  await record(page);
  await answerWith(page, yes);
  // A second answer while the first is on its way saves nothing.
  await no(page).evaluate((b: HTMLElement) => b.click());
  await again(page);
  saving.mode = 'fail';
  saving.release();
  await expect(question(page)).toBeVisible();
  await expect(unsaved).toBeVisible();
  expect(writes).toEqual([true]);

  // Gone on to the next card.
  saving.mode = 'hold';
  await answerWith(page, yes);
  await pastDoubleTap(page);
  await rate(page);
  await expect(card(page, 2)).toBeVisible();
  await record(page);
  saving.mode = 'fail';
  saving.release();
  await expect(question(page)).toBeVisible();
  await expect(unsaved).toBeVisible();

  saving.mode = 'pass';
  await answerWith(page, yes);
  await expect(understood(page)).toBeVisible();
  await again(page);
  await expect(understood(page)).toBeVisible();
  await expect(unsaved).toHaveCount(0);
});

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

  // A slow read is said, after a second.
  const moment = page.getByText('One moment…');
  await expect(page.getByRole('button', { name: '▶ You' })).toBeVisible();
  await expect(moment).toHaveCount(0);
  await page.clock.runFor(1100);
  await expect(moment).toBeVisible();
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

  // A press let go elsewhere leaves nothing behind: the next click answers at the first go.
  await nextTake();
  await yes(page).hover();
  await page.mouse.down();
  await page.mouse.move(0, 0);
  await page.mouse.up();
  await atRest();
  await scriptClick();
  await saved(false, false, false, true, true);

  // Nor does a Space let go after the focus has left.
  await nextTake();
  await yes(page).focus();
  await page.keyboard.down(' ');
  await no(page).focus();
  await page.keyboard.up(' ');
  await atRest();
  await scriptClick();
  await saved(false, false, false, true, true, true);
});

test('a choice that can’t be read sends nothing and says so, even after a yes', async ({
  page,
}) => {
  const check = await onSayIt(page, chose(true));
  const reading = await onChoice(page, 'GET');
  reading.mode = 'fail';

  await record(page);
  await expect(couldnt(page)).toBeVisible();
  await hearsSelf(page);
  await pastDoubleTap(page);
  await rate(page);
  await expect(card(page, 2)).toBeVisible();
  await record(page);
  await expect(couldnt(page)).toBeVisible();
  await pastDoubleTap(page);
  expect(check.count).toBe(0);

  reading.mode = 'pass';
  await again(page);
  await expect(understood(page)).toBeVisible();
  expect(await sentTakes(page)).toEqual([3]);
});

test('recording again while the yes is being saved never sends the old take', async ({ page }) => {
  const choice = chose();
  await onSayIt(page, choice);
  const saving = await onChoice(page, 'PATCH');
  saving.mode = 'hold';
  await record(page);
  await answerWith(page, yes);
  await again(page);
  await pastDoubleTap(page); // long enough for a read that didn’t wait for the save
  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH');
  saving.mode = 'pass';
  saving.release();
  await saved;
  // The take made while it was being saved waited for the save, and goes.
  await expect(understood(page)).toBeVisible();
  await pastDoubleTap(page);
  expect(await sentTakes(page)).toEqual([2]);
  await expect.poll(() => choice.send_recordings).toBe(true);

  await again(page);
  await expect(understood(page)).toBeVisible();
  await expect.poll(async () => (await sentTakes(page)).at(-1)).toBe(3);
  expect(await sentTakes(page)).not.toContain(1);
});

test('going on while the yes is being saved sends no take that is gone', async ({ page }) => {
  const choice = chose();
  const check = await onSayIt(page, choice);
  const saving = await onChoice(page, 'PATCH');
  saving.mode = 'hold';
  await record(page);
  await answerWith(page, yes);
  await pastDoubleTap(page);
  await rate(page);
  await expect(card(page, 2)).toBeVisible();
  // The next card's take waits for the save too, and isn't asked again.
  await record(page);
  await pastDoubleTap(page);
  await expect(question(page)).toHaveCount(0);
  expect(check.count).toBe(0);
  saving.mode = 'pass';
  saving.release();
  await expect(understood(page)).toBeVisible();
  expect(await sentTakes(page)).toEqual([2]);
});

test('recording again while the choice is being read sends only the new take', async ({ page }) => {
  await onSayIt(page, chose(true));
  const reading = await onChoice(page, 'GET');
  reading.mode = 'hold';
  const first = page.waitForRequest((r) => r.url().includes('send_recordings'), SOON);
  await record(page);
  await first;
  await again(page);
  reading.mode = 'pass';
  reading.release();
  await expect(understood(page)).toBeVisible();
  await pastDoubleTap(page);
  expect(await sentTakes(page)).toEqual([2]);
});

test('a take being replaced isn’t sent when its read comes back', async ({ page }) => {
  const check = await onSayIt(page, chose(true));
  const reading = await onChoice(page, 'GET');
  reading.mode = 'hold';
  const first = page.waitForRequest((r) => r.url().includes('send_recordings'), SOON);
  await record(page);
  await first;
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '● Record again' }).click();
  await expect(page.getByRole('button', { name: '■ Stop' })).toBeVisible();
  const read = choiceRead(page);
  reading.mode = 'pass';
  reading.release();
  await read;
  await pastDoubleTap(page);
  expect(check.count).toBe(0);

  await page.getByRole('button', { name: '■ Stop' }).click();
  await expect(understood(page)).toBeVisible();
  expect(await sentTakes(page)).toEqual([2]);
});

test('going on while the choice is being read sends nothing', async ({ page }) => {
  const check = await onSayIt(page, chose(true));
  const reading = await onChoice(page, 'GET');
  reading.mode = 'hold';
  const first = page.waitForRequest((r) => r.url().includes('send_recordings'), SOON);
  await record(page);
  await first;
  await pastDoubleTap(page);
  await rate(page);
  await expect(card(page, 2)).toBeVisible();
  const read = choiceRead(page);
  reading.mode = 'pass';
  reading.release();
  await read;
  await pastDoubleTap(page);
  expect(check.count).toBe(0);
  await expect(page.getByText('Groq heard')).toHaveCount(0);
});

test('a slow check never writes over the take after it', async ({ page }) => {
  const check = await onSayIt(page, chose(true));
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(
    '**/api/understood',
    async (route) => {
      await held;
      await route.fallback();
    },
    { times: 1 },
  );
  const first = page.waitForRequest('**/api/understood', SOON);
  await record(page);
  await first;
  check.reply = { json: { text: 'شكرا كتير', left: 98 } };
  await again(page);
  await expect(notQuite(page)).toBeVisible();
  check.reply = null; // the first take's late answer would be "Understood"
  const late = page.waitForResponse('**/api/understood');
  release();
  await late;
  await pastDoubleTap(page);
  await expect(notQuite(page)).toBeVisible();
  await expect(understood(page)).toHaveCount(0);
});

test('a check that can’t run by itself says why, and the card goes on', async ({ page }) => {
  const check = await onSayIt(page, chose(true));
  check.reply = { status: 429, json: { error: 'site-limit' } };
  await record(page);
  await expect(
    page.getByText('Today’s checks are used up for everyone. Compare by ear; more tomorrow.'),
  ).toBeVisible();
  await hearsSelf(page);
  await pastDoubleTap(page);
  await rate(page);
  await expect(card(page, 2)).toBeVisible();

  check.reply = null;
  await record(page);
  await expect(understood(page)).toBeVisible();
  expect(await sentTakes(page)).toEqual([1, 2]);
});

test('a double tap on “Stop” answers nothing; on “Yes” it sends once and rates nothing', async ({
  page,
  isMobile,
}) => {
  const choice = chose();
  const check = await onSayIt(page, choice);
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '● Record yourself' }).click();
  await pastDoubleTap(page);
  await doublePress(page, page.getByRole('button', { name: '■ Stop' }), isMobile);
  await expect(question(page)).toBeVisible();
  expect(choice.send_recordings).toBeNull();

  await expect(yes(page)).toBeEnabled();
  await doublePress(page, yes(page), isMobile);
  await expect(understood(page)).toBeVisible();
  await expect(card(page, 1)).toBeVisible();
  await expect(page.getByRole('button', { name: '■ Stop' })).toHaveCount(0);
  expect(check.count).toBe(1);
});

test('Enter held on “Yes” answers once, and neither rates the card nor records', async ({
  page,
}) => {
  const check = await onSayIt(page);
  await record(page);
  await pastDoubleTap(page);
  await expect(yes(page)).toBeEnabled();
  await heldEnter(page, yes(page));
  await expect(understood(page)).toBeVisible();
  await expect(card(page, 1)).toBeVisible();
  await expect(page.getByRole('button', { name: '■ Stop' })).toHaveCount(0);
  expect(check.count).toBe(1);
});

for (const [answer, key] of [
  ['yes', 'Enter'],
  ['no', 'Space'],
] as const)
  test(`by keyboard: the question is announced, and ${answer} keeps the focus`, async ({
    page,
  }) => {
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

    const button = answer === 'yes' ? yes(page) : no(page);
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
    await page.keyboard.press(key);
    await expect(answer === 'yes' ? understood(page) : ask(page)).toBeVisible();
    await expect(question(page)).toHaveCount(0);
    await pastDoubleTap(page);
    await expect(page.locator('body')).not.toHaveAttribute('data-lost');
    await expect(card(page, 1)).toBeVisible();
  });

// The clock stands still from the question on, so the taps are exactly as far apart as said.
test('hurried taps on where “Close enough” was answer nothing, until a second’s rest', async ({
  page,
  isMobile,
}) => {
  await page.clock.install();
  await page.setViewportSize({ width: 360, height: 640 });
  const choice = chose();
  const check = await onSayIt(page, choice);
  const writes = choiceWrites(page);
  const reading = await onChoice(page, 'GET');
  reading.mode = 'hold';
  await record(page);
  const close = page.getByRole('button', { name: 'Close enough' });
  await close.evaluate((b) => b.scrollIntoView({ block: 'nearest' }));
  const box = await close.boundingBox();
  if (!box) throw new Error('no “Close enough” to aim for');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const under = () =>
    page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.textContent, [x, y] as const);

  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  reading.mode = 'pass';
  reading.release();
  await expect(question(page)).toBeVisible();
  // An answer has come to where the rating was.
  await expect.poll(under).toMatch(/send them|keep them here/);
  for (let i = 0; i < 8; i++) {
    await page.clock.runFor(400);
    if (isMobile) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  }
  await expect(question(page)).toBeVisible();
  expect(writes).toEqual([]);
  expect(check.count).toBe(0);

  await page.clock.runFor(1100);
  await expect(yes(page)).toBeEnabled();
  if (isMobile) await yes(page).tap();
  else await yes(page).click();
  await expect.poll(() => choice.send_recordings).toBe(true);
  await expect(understood(page)).toBeVisible();
  expect(writes).toEqual([true]);
});

// A small phone and a common one.
for (const [width, height] of [
  [320, 568],
  [412, 839],
] as const)
  test(`on a phone ${width} px wide, both answers are in reach and weigh the same`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await onSayIt(page);
    await record(page);
    await expect(question(page)).toBeVisible();
    // It is seen without looking for it, on a phone of today's size.
    if (width > 320) await expect(question(page)).toBeInViewport();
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
            s.borderColor,
            s.fontSize,
            s.fontWeight,
          ]);
        }),
      );
    }
    expect(looks[0]).toContain('[true,');
    expect(looks[1]).toBe(looks[0]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await answerWith(page, yes);
    await expect(understood(page)).toBeVisible();
  });
