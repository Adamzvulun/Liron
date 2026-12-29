import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn, type SaveSessionArgs } from './fake-supabase.ts';
import { keyText } from './key-text.ts';
import { makeQso, qsoSteps } from '../../src/subjects/morse/qso/farStation.ts';

// The Far Station (#178): the Operator's trial, a whole contact, turn by turn (copy, key, AGN?,
// report, thanks, SK). The pass is keyed with keyText; what opens it and that it pays once are
// src/subjects/morse/qso/farStation.test.ts.
const KOCH = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
const keyer = {
  unlocked: 41,
  met: [...KOCH],
  trials: [1, 2, 3, 4, 5],
  sending: { drills: 20, ditMs: 80 },
  rankTrials: ['lamp-signal'],
  ranks: ['listener', 'keyer'],
};

const saves = (page: Page) => {
  const sent: SaveSessionArgs[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_session_on')) sent.push(r.postDataJSON() as SaveSessionArgs);
  });
  return sent;
};

/** One short press on the brass key, then Done. */
async function keyOnce(page: Page) {
  const pad = page.getByRole('button', { name: /Morse key/ });
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  if (!box) throw new Error('no key');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
  await page.getByRole('button', { name: 'Done' }).click();
}

/** The same numbers in the page and here, so the test knows what the far station sends. */
const seeded = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

/** A whole contact: copied and keyed right, or with nothing right. */
async function contact(page: Page, begin: string, seed: number, right: boolean) {
  await page.evaluate(
    `{ let s = ${seed}; Math.random = () => (s = (s * 48271) % 2147483647) / 2147483647; }`,
  );
  await page.getByRole('button', { name: begin }).click();
  const q = makeQso(seeded(seed));
  const [, first, , thanks] = qsoSteps(q);
  const over = page.getByRole('button', { name: 'Over' });
  const copy = async (label: string, value: string) =>
    page.getByLabel(label).fill(right ? value : 'X');
  const key = async (text: string) => {
    await expect(page.getByRole('group', { name: `Key: ${text}` })).toBeVisible();
    if (right) return keyText(page, text);
    await keyOnce(page);
    await expect(page.getByText('AGN?')).toBeVisible();
    await keyOnce(page);
  };
  await copy('Their call', q.far);
  await over.click();
  await key(first?.text ?? '');
  await copy('Signal report (RST)', q.rst);
  await copy('Their name', q.name);
  await copy('Their town (QTH)', q.town);
  await over.click();
  await key(thanks?.text ?? '');
  await page.getByRole('radio', { name: right ? 'SK' : 'KN' }).check();
  await over.click();
}

// The pass card’s own button starts the next contact from what the screen holds (#1698).

test(
  'rows 15 and 30: a contact passed whose save failed is kept, and a wrong one after it doesn’t lose it',
  { tag: '@timing' },
  async ({ page }) => {
    test.setTimeout(150_000);
    const sent = saves(page);
    await signedIn(page, [], [], keyer);
    let failOnce = true;
    await page.route('**/rest/v1/rpc/save_session_on', async (route) => {
      if (failOnce) {
        failOnce = false;
        await route.fulfill({ status: 500, json: { message: 'offline' } });
      } else await route.fallback();
    });
    await page.goto('/signal-tower?open=far');
    await contact(page, 'Tune in', 7, true);
    await expect(page.getByRole('heading', { name: 'Contact logged. 73!' })).toBeVisible();
    await expect(page.getByText('Not saved yet.', { exact: false })).toBeVisible();

    await contact(page, 'Work another station', 11, false);
    await expect(page.getByText('+10 XP')).toBeVisible();
    // The one that failed, sent again before the next save, and the new contact's.
    await expect.poll(() => sent.length).toBe(3);
    expect(sent[1]?.p_session).toBe(sent[0]?.p_session);
    expect(sent[2]?.p_events).toEqual([]);
    expect(sent[2]?.p_xp).toBe(10);
    expect((sent[2]?.p_state as { rankTrials: string[] }).rankTrials).toContain('far-station');
  },
);
