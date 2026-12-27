import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn, type SaveSessionArgs } from './fake-supabase.ts';
import { grows } from './grows.ts';
import { keyText } from './key-text.ts';
import { makeQso, qsoSteps } from '../../src/subjects/morse/qso/farStation.ts';

// The Far Station (#178): the Operator's trial, a whole contact. Keying it right in a test is
// too slow, so this checks the door, the turns (copy, key, AGN?, report, thanks, SK) and a
// failed contact (saved with no trial event).
const KOCH = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
const listener = { unlocked: 41, met: [...KOCH], trials: [1, 2, 3, 4, 5], ranks: ['listener'] };
const keyer = {
  ...listener,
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

test.describe('The Far Station (#178)', () => {
  test('stays shut until the Lamp Signal is passed', async ({ page }) => {
    await signedIn(page, [], [], listener);
    await page.goto('/signal-tower');
    await page.getByRole('tab', { name: /^Lamp room/ }).click();
    await expect(
      page
        .getByText(/Opens at step \d+\s· .*Far Station/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await page.goto('/signal-tower?open=far');
    await expect(page.getByRole('heading', { name: 'The Far Station' })).toBeVisible();
    await expect(page.getByText('Opens once you’ve passed the Lamp Signal.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tune in' })).toHaveCount(0);
  });

  test('a whole contact, turn by turn; a broken one is saved with no trial', async ({ page }) => {
    const sent = saves(page);
    await signedIn(page, [], [], keyer);
    await page.goto('/signal-tower');
    await page.getByRole('tab', { name: /^Lamp room/ }).click();
    await page.getByRole('button', { name: /Radio Room.*Trial · The Far Station/ }).click();
    await page.getByRole('button', { name: 'Tune in' }).click();

    // 1. Their CQ: copy the call. Over stays shut until it's filled.
    await expect(page.getByText('Turn 1 of 5')).toBeVisible();
    const over = page.getByRole('button', { name: 'Over' });
    await expect(over).toBeDisabled();
    await page.getByLabel('Their call').fill('k1abc');
    await expect(page.getByLabel('Their call')).toHaveValue('K1ABC');
    // On a small phone at 200% text the line naming your call wraps, not the page (#1217).
    const size = page.viewportSize() ?? { width: 1280, height: 720 };
    await page.setViewportSize({ width: 320, height: 568 });
    const doubled = await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      )
      .toBe(0);
    await doubled.evaluate((tag) => (tag as Element).remove());
    await page.setViewportSize(size);
    await over.click();

    // 2. Answer with the key; a garbled answer gets one AGN?.
    await expect(page.getByText('Your turn: answer them with the key.')).toBeVisible();
    await keyOnce(page);
    await expect(page.getByText('AGN?')).toBeVisible();
    await keyOnce(page);

    // 3. Their report.
    await page.getByLabel('Signal report (RST)').fill('599');
    await page.getByLabel('Their name').fill('TOM');
    await page.getByLabel('Their town (QTH)').fill('OSLO');
    await over.click();

    // 4. Your thanks.
    await keyOnce(page);
    await keyOnce(page);

    // 5. Their sign-off: which prosign?
    await grows(page, '.qso__choices label');
    await page.getByRole('radio', { name: 'SK' }).check();
    await over.click();

    await expect(
      page.getByRole('heading', { name: 'The contact didn’t make the log' }),
    ).toBeVisible();
    await expect(page.getByText('+10 XP')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]?.p_events).toEqual([]);
    expect((sent[0]?.p_state as { rankTrials: string[] }).rankTrials).toEqual(['lamp-signal']);

    // "The Radio Room" goes there (review, 2026-11-15); still shut, as this contact failed.
    await page.getByRole('button', { name: 'The Radio Room' }).click();
    await expect(page.getByText('The operators come on the air once you’ve worked')).toBeVisible();
  });
});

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
for (const again of ['right', 'wrong'] as const)
  test(
    `rows 15 and 30: a pass whose save failed stays, pays once, and a ${again} contact after it keeps it`,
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

      await contact(page, 'Work another station', 11, again === 'right');
      await expect(page.getByText('+10 XP')).toBeVisible();
      // The one that failed, sent again before the next save, and the new contact's.
      await expect.poll(() => sent.length).toBe(3);
      expect(sent[1]?.p_session).toBe(sent[0]?.p_session);
      expect(sent[2]?.p_events).toEqual([]);
      expect(sent[2]?.p_xp).toBe(10);
      expect((sent[2]?.p_state as { rankTrials: string[] }).rankTrials).toContain('far-station');
    },
  );

test('leaving mid-turn closes the desk’s sound and opens no more (review, 2026-11-15)', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const w = window as unknown as { made: number; shut: number };
    w.made = 0;
    w.shut = 0;
    const Real = window.AudioContext;
    window.AudioContext = class extends Real {
      constructor(o?: AudioContextOptions) {
        super(o);
        w.made += 1;
      }
      close() {
        w.shut += 1;
        return super.close();
      }
    };
  });
  await signedIn(page, [], [], keyer);
  await page.goto('/signal-tower');
  await page.getByRole('tab', { name: /^Lamp room/ }).click();
  await page.getByRole('button', { name: /Radio Room.*Trial · The Far Station/ }).click();
  await page.getByRole('button', { name: 'Tune in' }).click();
  await expect(page.getByText('Turn 1 of 5')).toBeVisible();
  await page.getByRole('button', { name: /Tower hall/ }).click();
  await expect(page.getByText('Turn 1 of 5')).toHaveCount(0);
  const counts = () =>
    page.evaluate(() => {
      const w = window as unknown as { made: number; shut: number };
      return [w.made, w.shut];
    });
  await expect
    .poll(async () => {
      const [made, shut] = await counts();
      return made - shut;
    })
    .toBe(0);
});
