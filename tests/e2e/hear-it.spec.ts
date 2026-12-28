import { expect, test } from './fixtures.ts';
import { deckWord, signedIn, type SaveSessionArgs, type SubjectCall } from './fake-supabase.ts';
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

test('nothing can be picked unheard, and a meaning picked stays when a later replay fails', async ({
  page,
}) => {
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

  // An answer stands when a replay asked for before it fails after it.
  mended = false;
  await page.getByRole('button', { name: '▶ Again' }).click();
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await meaning.click();
  await fail();
  await expect(page.getByRole('alert')).toContainText('This one won’t play.');
  await expect(meaning).toBeDisabled();
  await expect(page.getByRole('group', { name: 'Words' })).toBeVisible();
  mended = true;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '▶ Again' })).toBeFocused();
  await expect(meaning).toBeDisabled();
});
