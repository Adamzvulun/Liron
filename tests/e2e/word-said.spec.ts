import type { Locator, Page } from '@playwright/test';
import { expect, test, pastDoubleTap } from './fixtures.ts';
import { deckWord, signedIn, type SubjectCall } from './fake-supabase.ts';
import { fakeMic, marks, record, voice } from './say-it.ts';
import { wordXp } from '../../src/subjects/arabic/core/coreWords.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };

// “Say it yourself” in the word lessons tells you whether you were heard (#1794). One journey
// (#1804); the silent take, the refusals, offline and the words of a miss are unit tests, and the
// marks and the question themselves are words-shown.spec.ts’s and ask-once.spec.ts’s.
test.use(fakeMic);

const FIRST = (pack.items[0]?.data.words ?? []).slice(0, 4);
const ARABIC = ['نعم', 'لا', 'شكرا', 'عفوا'];
const ROWS = FIRST.map((w, i) => ({
  ...deckWord(i + 1, ARABIC[i] ?? 'كلمة', w.gloss),
  item_id: w.deck,
}));
const GUEST = {
  lesson: 8,
  done: true,
  guest: true,
  ranks: ['guest'],
  words: { chapter: 1, cards: ['grammar:no-is'], met: FIRST.map((w) => w.deck) },
};

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const choices = (page: Page) => page.getByRole('group', { name: 'Choices' }).getByRole('button');

/** The next save of the choice about recordings waits until released. */
async function heldSave(page: Page) {
  let release = () => {};
  const wait = new Promise<void>((done) => (release = done));
  await page.route('**/rest/v1/profiles?*', async (route) => {
    if (route.request().method() === 'PATCH') await wait;
    await route.fallback();
  });
  return () => release();
}

/** Enter on a button, once it takes a press and a player’s pause has passed. */
async function enter(target: Locator) {
  await expect(target).toBeEnabled();
  await pastDoubleTap(target.page());
  await target.press('Enter');
}

/** The next check waits until released. */
async function held(page: Page) {
  let release = () => {};
  const wait = new Promise<void>((done) => (release = done));
  await page.route(
    '**/api/understood',
    async (route) => {
      await wait;
      await route.fallback();
    },
    { times: 1 },
  );
  return () => release();
}

test('a word said in a lesson: nothing is sent before a yes or after a no, a yes marks it without a press, and the lesson is saved as answered', async ({
  page,
}) => {
  const choice = { send_recordings: null as boolean | null };
  const calls: SubjectCall[] = [];
  await signedIn(page, [], calls, GUEST, ROWS, { recordings: choice });
  // Our function, faked: it never hears the word, so every check is a miss.
  let sent = 0;
  await page.route('**/api/understood', async (route) => {
    sent++;
    await route.fulfill({ json: { text: 'بطيخ', left: 99 } });
  });
  await page.goto('/caravanserai?open=words&run=short');
  await voice(page);
  await button(page, 'Start a session').click();
  const question = page.getByText(/May your recordings of words and phrases go to Groq/);
  const ask = button(page, 'Would they understand me?');
  const next = button(page, 'Next');
  /** What the screen said of each answer: the saved result must say the same. */
  const right: boolean[] = [];
  const answered = async () => {
    await expect(next).toBeVisible();
    right.push(await page.getByText('Right!').isVisible());
  };

  // Listen: not answered about recordings, so the question, and the lesson goes on past it.
  await choices(page).first().click();
  await answered();
  await button(page, 'Say it yourself').click();
  await record(page);
  await expect(question).toBeVisible();
  await pastDoubleTap(page);
  expect(sent).toBe(0);
  await next.click();

  // Read, answered right, all of the saying by keyboard.
  await expect(page.getByText('Read · 2 of 3')).toBeVisible();
  const word = (await page.locator('.arabic__word').innerText()).trim();
  await enter(choices(page).filter({ hasText: FIRST[ARABIC.indexOf(word)]?.gloss ?? '?' }));
  await answered();
  await enter(button(page, 'Say it yourself'));
  await expect(button(page, '● Record yourself')).toBeVisible();
  // The button that opened the recorder is gone: the focus is in the recorder, not nowhere.
  await expect(page.locator('.arabic__compare:focus, .arabic__compare :focus')).toHaveCount(1);
  await enter(button(page, '● Record yourself'));
  await expect(button(page, '■ Stop')).toBeFocused();
  await enter(button(page, '■ Stop'));
  await expect(question).toBeVisible();
  expect(sent).toBe(0);
  let release = await held(page);
  const yes = button(page, 'Yes, send them');
  await expect(yes).toBeEnabled();
  await yes.focus();
  await enter(yes);
  // Every frame from here on: was the focus ever on the body?
  await page.evaluate(() => {
    const look = () => {
      if (document.activeElement === document.body) document.body.dataset.lost = 'yes';
      requestAnimationFrame(look);
    };
    look();
  });
  release();
  const heard = marks(page).getByRole('listitem');
  await expect(heard).toHaveCount(1);
  await expect(heard).toContainText(word);
  await expect(heard).toContainText(/not caught/i);
  await expect(ask).toHaveCount(0);
  expect(sent).toBe(1);
  await pastDoubleTap(page);
  await expect(page.locator('body')).not.toHaveAttribute('data-lost');
  await expect(page.locator('.arabic__compare :focus')).toHaveCount(1);
  await enter(next);

  // Recall. Switched off, as in Settings on another device: offered, not sent.
  await expect(page.getByText('Recall · 3 of 3')).toBeVisible();
  await choices(page).first().click();
  await answered();
  choice.send_recordings = false;
  await button(page, 'Say it yourself').click();
  await record(page);
  await expect(ask).toBeVisible();
  await pastDoubleTap(page);
  expect(sent).toBe(1);

  // On again, and gone on while it is still listening: the lesson waits for no check.
  choice.send_recordings = true;
  release = await held(page);
  const request = page.waitForRequest('**/api/understood');
  await record(page, '● Record again');
  await request;
  await pastDoubleTap(page);
  await next.click();
  await expect(page.getByText('The innkeeper’s table · done')).toBeVisible();
  const late = page.waitForResponse('**/api/understood');
  release();
  await late;
  await expect(marks(page)).toHaveCount(0);

  // Saved as the answers were: no miss took anything from a right one.
  const of = (rpc: string) =>
    calls.filter((c) => c.rpc === rpc).map((c) => c.args as Record<string, unknown>);
  await expect.poll(() => of('record_progress').length).toBe(1);
  expect(right[1]).toBe(true);
  expect(of('record_result').map((r) => r.p_score)).toEqual(right.map(Number));
  expect(of('record_review')).toHaveLength(3);
  expect(of('record_progress')[0]?.p_xp).toBe(
    wordXp(
      right.map((r) => ({ right: r })),
      false,
    ),
  );

  // Asked anew, and gone on while the yes is being saved: the next word waits for it (#1794).
  choice.send_recordings = null;
  const save = await heldSave(page);
  await page.goto('/caravanserai?open=words&run=short');
  await voice(page);
  await button(page, 'Start a session').click();
  const sayOne = async () => {
    await choices(page).first().click();
    await button(page, 'Say it yourself').click();
    await record(page);
  };
  await sayOne();
  await expect(yes).toBeEnabled();
  await pastDoubleTap(page);
  await yes.click();
  await pastDoubleTap(page);
  await next.click();
  const before = sent;
  await sayOne();
  await expect(page.getByText('One moment…')).toBeVisible();
  await expect(question).toHaveCount(0);
  expect(sent).toBe(before);
  save();
  await expect(marks(page)).toBeVisible();
  await expect(question).toHaveCount(0);
  expect(sent).toBe(before + 1);
});
