import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn, type SaveSessionArgs } from './fake-supabase.ts';
import { watchWords } from '../../src/subjects/morse/words/nightWatch.ts';

// The Night Watch (#179): the Telegraphist's trial. Twenty common words at 20 wpm, no AGN,
// 18 right. With ?run=short it is 3 words, and a fixed Math.random makes them known here.
const KOCH = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
const keyer = {
  unlocked: 41,
  met: [...KOCH],
  trials: [1, 2, 3, 4, 5],
  ranks: ['listener', 'keyer'],
  rankTrials: ['lamp-signal'],
};

const saves = (page: Page) => {
  const sent: SaveSessionArgs[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_session_on')) sent.push(r.postDataJSON() as SaveSessionArgs);
  });
  return sent;
};

/** Copies each word of the watch: `typed(i)` is what to type for word i. */
async function keepWatch(page: Page, typed: (i: number) => string) {
  for (let i = 0; i < 3; i++) {
    await expect(
      page.getByText(`The Night Watch · Word ${i + 1} of 3 · type what you heard`),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('button', { name: 'AGN: hear it again' })).toHaveCount(0);
    for (const c of typed(i)) await page.keyboard.press(c.toLowerCase());
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
  }
}

test('rows 15 and 30: a watch passed whose save failed is kept, and a wrong one after it doesn’t lose it', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  const words = watchWords(() => 0, 3).map((w) => w.text);
  const sent = saves(page);
  await signedIn(page, [], [], keyer);
  let failOnce = true;
  await page.route('**/rest/v1/rpc/save_session_on', async (route) => {
    if (failOnce) {
      failOnce = false;
      await route.fulfill({ status: 500, json: { message: 'offline' } });
    } else await route.fallback();
  });
  await page.goto('/signal-tower?open=watch&run=short');
  await page.getByRole('button', { name: 'Keep the watch' }).click();
  await keepWatch(page, (i) => words[i] ?? '');
  await expect(page.getByRole('heading', { name: 'Dawn, and nothing missed' })).toBeVisible();
  await expect(page.getByText('Not saved yet.', { exact: false })).toBeVisible();

  await page.getByRole('button', { name: 'Keep it again' }).click();
  await keepWatch(page, () => 'Q');
  await expect(page.getByText('+10 XP')).toBeVisible();
  // The one that failed, the same session sent again before the next save (report §4df), and
  // the new watch's.
  await expect.poll(() => sent.length).toBe(3);
  expect(sent[1]?.p_session).toBe(sent[0]?.p_session);
  expect(sent[1]?.p_events).toEqual([{ kind: 'trial-night-watch', count: 1 }]);
  expect(sent[2]?.p_session).not.toBe(sent[0]?.p_session);
  expect(sent[2]?.p_events).toEqual([]);
  expect(sent[2]?.p_xp).toBe(10);
  expect((sent[2]?.p_state as { rankTrials: string[] }).rankTrials).toContain('night-watch');
});
