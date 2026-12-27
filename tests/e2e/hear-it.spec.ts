import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { deckWord, signedIn, type SaveSessionArgs, type SubjectCall } from './fake-supabase.ts';
import { heldEnter } from './second-tap.ts';
import pack from '../../content/arabic/hear-sentences.json' with { type: 'json' };

// Hear it at the echo well (#504). Made-up deck-like sentences under the ids of the first four
// sentences of the list (content/arabic/hear-sentences.json), not the deck's own.
const IDS = (pack.items[0]?.data.sentences ?? []).filter((s) => s.chapter <= 3).map((s) => s.deck);
const TEXT = ['أنا جاهز اليوم', 'لا مش هلأ والله', 'وين رايح هلق', 'شو بدك تاكل'];
const ENGLISH = ['I am ready today', 'not now by God', 'where are you going', 'what do you eat'];
const ROWS = IDS.map((id, i) => ({
  ...deckWord(i + 1, TEXT[i] ?? '', ENGLISH[i] ?? ''),
  item_id: id,
}));
const ARABIC = /[؀-ۿ]/;

test('hear four sentences, pick meanings, put words in order, and the round is saved', async ({
  page,
}) => {
  expect(IDS).toHaveLength(4);
  const calls: SubjectCall[] = [];
  const sent: SaveSessionArgs[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_session_on')) sent.push(r.postDataJSON() as SaveSessionArgs);
  });
  await signedIn(page, [], calls, { words: { chapter: 3 } }, ROWS);
  await page.goto('/caravanserai?open=echo');
  const well = page.getByRole('region', { name: 'The echo well' });
  await well.getByRole('button', { name: 'Hear sentences' }).click();

  for (let i = 0; i < 4; i++) {
    await expect(page.getByText(`Hear it · ${i + 1} of 4`)).toBeVisible();
    // No Arabic until the meaning is picked.
    await expect(well.getByText(ARABIC)).toHaveCount(0);
    await expect(page.getByRole('button', { name: '▶ Again' })).toBeVisible();
    await expect(page.getByRole('button', { name: '▶ Slower' })).toBeVisible();
    await page.getByRole('button', { name: '▶ Slower' }).click();
    await page.getByRole('group', { name: 'Meanings' }).getByRole('button').first().click();
    const verdict = page.getByText(/^(Right!|Not quite: it was .+\.)$/);
    await expect(verdict).toBeVisible();
    // The right meaning shows green, and tells which sentence it was.
    const said = await page
      .getByRole('group', { name: 'Meanings' })
      .locator('.is-right')
      .textContent();
    const words = (TEXT[ENGLISH.indexOf(said ?? '')] ?? '').split(' ');
    expect(words.length).toBeGreaterThan(2);
    await expect(well.getByText(ARABIC).first()).toBeVisible();
    // Focus moves to the words (WCAG 2.4.3).
    await expect(page.getByRole('group', { name: 'Words' })).toBeFocused();
    // Put it back and place it again.
    const bank = page.getByRole('group', { name: 'Words' });
    await bank.getByRole('button', { name: words[0] ?? '', exact: true }).click();
    await page.getByRole('button', { name: `${words[0]}, put back` }).click();
    for (const w of words) await bank.getByRole('button', { name: w, exact: true }).click();
    await expect(page.getByText('Every word in its place!')).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(page.getByText('Hear it · done')).toBeVisible();

  await expect.poll(() => calls.filter((c) => c.rpc === 'record_review').length).toBe(4);
  const reviews = calls
    .filter((c) => c.rpc === 'record_review')
    .map((c) => c.args as { p_item: string });
  expect(reviews.map((r) => r.p_item).sort()).toEqual(IDS.map((id) => `hear:${id}`).sort());
  // Two listen results a sentence: the meaning and the order.
  // The saved session carries the round's events, and its XP.
  expect(sent).toHaveLength(1);
  // The first meaning tapped may be wrong, so `hear-90` isn't certain; `hear-round` is.
  expect(sent[0]?.p_events?.[0]).toEqual({ kind: 'hear-round', count: 1 });
  expect(sent[0]?.p_xp).toBe(12);
  const rated = calls.filter((c) => c.rpc === 'record_result');
  expect(rated).toHaveLength(8);
  expect(rated.every((c) => (c.args as { p_skill: string }).p_skill === 'listen')).toBe(true);
});

test('a held Enter on a word places one word and never presses “Next” (#1412)', async ({
  page,
}) => {
  await signedIn(page, [], [], { words: { chapter: 3 } }, ROWS);
  await page.goto('/caravanserai?open=echo');
  await page.getByRole('button', { name: 'Hear sentences' }).click();
  await page.getByRole('group', { name: 'Meanings' }).getByRole('button').first().click();
  const bank = page.getByRole('group', { name: 'Words' }).getByRole('button');
  const placed = page.getByRole('button', { name: /, put back$/ });
  await expect(bank.first()).toBeVisible();
  const words = await bank.count();
  await heldEnter(page, bank.first(), { after: 0 });
  await expect(placed).toHaveCount(1);
  // A press of its own places the next one at once.
  await page.keyboard.press('Enter');
  await expect(placed).toHaveCount(2);
  await expect(bank).toHaveCount(words - 2);
  await expect(page.getByText('Hear it · 1 of 4')).toBeVisible();
});

test('a sentence whose audio fails is skipped, not graded or saved', async ({ page }) => {
  const calls: SubjectCall[] = [];
  let broken = '';
  await signedIn(page, [], calls, { words: { chapter: 3 } }, ROWS);
  // The first recording asked for fails; the rest play.
  await page.route('**/object/sign/private-media/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    broken ||= path;
    return path === broken ? route.abort() : route.fallback();
  });
  await page.goto('/caravanserai?open=echo');
  await page
    .getByRole('region', { name: 'The echo well' })
    .getByRole('button', { name: 'Hear sentences' })
    .click();
  await expect(page.getByText('This one won’t play.')).toBeVisible();
  await page.getByRole('button', { name: 'Skip it' }).click();
  for (let i = 1; i < 4; i++) {
    await expect(page.getByText(`Hear it · ${i + 1} of 4`)).toBeVisible();
    await page.getByRole('group', { name: 'Meanings' }).getByRole('button').first().click();
    const said = await page
      .getByRole('group', { name: 'Meanings' })
      .locator('.is-right')
      .textContent();
    const bank = page.getByRole('group', { name: 'Words' });
    for (const w of (TEXT[ENGLISH.indexOf(said ?? '')] ?? '').split(' '))
      await bank.getByRole('button', { name: w, exact: true }).click();
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(page.getByText('Hear it · done')).toBeVisible();
  await expect.poll(() => calls.filter((c) => c.rpc === 'record_review').length).toBe(3);
  const items = calls
    .filter((c) => c.rpc === 'record_review')
    .map((c) => (c.args as { p_item: string }).p_item);
  expect(new Set(items).size).toBe(3);
});

/** Aborts the first `most` requests for the built file that signs links, however it is named. */
async function loseStorage(page: Page, most: number) {
  const lost = { count: 0 };
  await page.route('**/assets/*.js*', async (route) => {
    const response = await route.fetch();
    const storage = (await response.text()).includes('/object/sign/');
    if (!storage || lost.count >= most) return route.fulfill({ response });
    lost.count += 1;
    return route.abort();
  });
  return lost;
}

test('file storage that can’t load skips the sentences, and the lesson isn’t reloaded', async ({
  page,
}) => {
  const calls: SubjectCall[] = [];
  await signedIn(page, [], calls, { words: { chapter: 3 } }, ROWS);
  const lost = await loseStorage(page, Infinity);
  await page.goto('/caravanserai?open=echo');
  let loads = 0;
  page.on('load', () => (loads += 1));
  await page
    .getByRole('region', { name: 'The echo well' })
    .getByRole('button', { name: 'Hear sentences' })
    .click();
  for (let i = 0; i < 4; i++) {
    await expect(page.getByText(`Hear it · ${i + 1} of 4`)).toBeVisible();
    await expect(page.getByText('This one won’t play.')).toBeVisible();
    // By the keyboard: taps this fast would be a double tap's second half.
    await page.getByRole('button', { name: 'Skip it' }).press('Enter');
  }
  await expect(page.getByText('None of these played. Try again later.')).toBeVisible();
  expect(lost.count).toBeGreaterThan(0);
  expect(loads).toBe(0);
  expect(calls.filter((c) => c.rpc === 'record_review')).toEqual([]);
});

test('file storage that failed to load once is asked for again, and the next sentence plays', async ({
  page,
}) => {
  await signedIn(page, [], [], { words: { chapter: 3 } }, ROWS);
  const lost = await loseStorage(page, 1);
  await page.goto('/caravanserai?open=echo');
  await page
    .getByRole('region', { name: 'The echo well' })
    .getByRole('button', { name: 'Hear sentences' })
    .click();
  await expect(page.getByText('This one won’t play.')).toBeVisible();
  const signed = page.waitForRequest('**/object/sign/private-media**');
  await page.getByRole('button', { name: 'Skip it' }).click();
  await signed;
  await expect(page.getByText('Hear it · 2 of 4')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Meanings' })).toBeVisible();
  await expect(page.getByText('This one won’t play.')).toHaveCount(0);
  expect(lost.count).toBe(1);
});

test('Hear it is locked in chapter 1, with the line that says when it opens', async ({ page }) => {
  await signedIn(page, [], [], { words: { chapter: 1 } }, ROWS);
  await page.goto('/caravanserai?open=echo');
  await expect(page.getByText('Hear it opens when you pass the first chapter')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hear sentences' })).toHaveCount(0);
});

test('Try again that fails again says so, and nothing can be picked unheard', async ({ page }) => {
  await signedIn(page, [], [], { words: { chapter: 3 } }, ROWS);
  // Every recording fails, and only when the test says so.
  const held: (() => Promise<void>)[] = [];
  let mended = false;
  await page.route('**/object/sign/private-media/**', (route) =>
    mended || route.request().method() !== 'GET'
      ? route.fallback()
      : void held.push(() => route.abort()),
  );
  const fail = async () => {
    await expect.poll(() => held.length).toBeGreaterThan(0);
    await Promise.all(held.splice(0).map((f) => f()));
  };
  await page.goto('/caravanserai?open=echo');
  await page
    .getByRole('region', { name: 'The echo well' })
    .getByRole('button', { name: 'Hear sentences' })
    .click();
  const meaning = page.getByRole('group', { name: 'Meanings' }).getByRole('button').first();
  const again = page.getByRole('button', { name: 'Try again' });
  // Still loading: nothing to pick yet.
  await expect(meaning).toBeDisabled();
  await fail();
  await expect(page.getByText('This one won’t play.')).toBeVisible();
  await again.click();
  await expect(meaning).toBeDisabled();
  await fail();
  await expect(page.getByText('This one won’t play.')).toBeVisible();
  mended = true;
  await again.click();
  await expect(page.getByRole('button', { name: '▶ Again' })).toBeFocused();
  await expect(meaning).toBeEnabled();
});

test('meanings wait for the recording, and after ten seconds it is said', async ({ page }) => {
  await signedIn(page, [], [], { words: { chapter: 3 } }, ROWS);
  let arrive = () => {};
  const arrived = new Promise<void>((done) => (arrive = done));
  await page.route('**/object/sign/private-media/**', async (route) => {
    if (route.request().method() === 'GET') await arrived;
    await route.fallback();
  });
  await page.clock.install();
  await page.goto('/caravanserai?open=echo');
  await page
    .getByRole('region', { name: 'The echo well' })
    .getByRole('button', { name: 'Hear sentences' })
    .click();
  const meaning = page.getByRole('group', { name: 'Meanings' }).getByRole('button').first();
  await expect(meaning).toBeDisabled();
  await page.clock.runFor(10_000);
  await expect(page.getByText('This one won’t play.')).toBeVisible();
  arrive();
  await expect(page.getByText('This one won’t play.')).toHaveCount(0);
  await expect(meaning).toBeEnabled();
});

test('a browser that didn’t start the sound says to press play', async ({ page }) => {
  await signedIn(page, [], [], { words: { chapter: 3 } }, ROWS);
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    let refused = false;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (refused) return play.call(this);
      refused = true;
      return Promise.reject(new DOMException('no gesture', 'NotAllowedError'));
    };
  });
  await page.goto('/caravanserai?open=echo');
  await page
    .getByRole('region', { name: 'The echo well' })
    .getByRole('button', { name: 'Hear sentences' })
    .click();
  const meaning = page.getByRole('group', { name: 'Meanings' }).getByRole('button').first();
  await expect(page.getByRole('alert')).toContainText('Press play to hear it.');
  await expect(meaning).toBeDisabled();
  await page.getByRole('button', { name: '▶ Again' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(meaning).toBeEnabled();
});

test('an answer stands when a replay asked for before it fails after it', async ({ page }) => {
  await signedIn(page, [], [], { words: { chapter: 3 } }, ROWS);
  let late = false;
  let fail: (() => Promise<void>) | undefined;
  await page.route('**/object/sign/private-media/**', (route) =>
    late && route.request().method() === 'GET'
      ? void (fail = () => route.abort())
      : route.fallback(),
  );
  await page.goto('/caravanserai?open=echo');
  await page
    .getByRole('region', { name: 'The echo well' })
    .getByRole('button', { name: 'Hear sentences' })
    .click();
  const meaning = page.getByRole('group', { name: 'Meanings' }).getByRole('button').first();
  await expect(meaning).toBeEnabled();
  late = true;
  await page.getByRole('button', { name: '▶ Again' }).click();
  await expect.poll(() => fail !== undefined).toBe(true);
  await meaning.click();
  await fail?.();
  await expect(page.getByRole('alert')).toContainText('This one won’t play.');
  await expect(meaning).toBeDisabled();
  await expect(page.getByRole('group', { name: 'Words' })).toBeVisible();
  late = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '▶ Again' })).toBeFocused();
  await expect(meaning).toBeDisabled();
});

test('a failed Try again keeps the keyboard there, and the way past says it doesn’t count', async ({
  page,
}) => {
  await signedIn(page, [], [], { words: { chapter: 3 } }, ROWS);
  let asked = 0;
  await page.route('**/object/sign/private-media/**', (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    asked += 1;
    return route.abort();
  });
  await page.goto('/caravanserai?open=echo');
  await page
    .getByRole('region', { name: 'The echo well' })
    .getByRole('button', { name: 'Hear sentences' })
    .click();
  const again = page.getByRole('button', { name: 'Try again' });
  await expect(again).toBeFocused();
  const before = asked;
  await page.keyboard.press('Enter');
  await expect.poll(() => asked).toBeGreaterThan(before);
  await expect(page.getByText('This one won’t play.')).toBeVisible();
  await expect(again).toBeFocused();
  await expect(page.getByText('Skipping doesn’t count for or against you.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skip it' })).toBeVisible();
});
