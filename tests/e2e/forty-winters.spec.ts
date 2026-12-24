import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { codeFor } from '../../src/subjects/morse/code.ts';
import { signedIn, type SaveSessionArgs } from './fake-supabase.ts';
import { grows } from './grows.ts';
import { MORSE_ROAD } from '../../src/subjects/morse/road.ts';

// Forty Winters (tasks 4.2 and 4.3, #334, #335; ADR 0047): the Silent Beacon's finale. With
// Math.random at 0 the far voice sends its first message; ?run=short plays only its first word.
const KOCH = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
const ghost = {
  unlocked: 41,
  met: [...KOCH],
  trials: [1, 2, 3, 4, 5],
  ranks: ['listener', 'keyer', 'operator', 'telegraphist', 'signal-master', 'ghost'],
  rankTrials: ['lamp-signal', 'far-station', 'night-watch'],
  sending: { drills: 40, ditMs: 60, fastest: 40 },
  // Everything else on the road, done.
  runs: 60,
  prosigns: ['prosign:ar', 'prosign:sk', 'prosign:bt', 'prosign:kn'],
  recognition: { best: 30, rounds: 5, avgMs: {} },
  words: { rounds: 12, best: 10 },
  rush: { runs: 5, best: 20, topWpm: 30 },
  radio: { call: 'W1AW', name: 'ADAM', qth: 'HAIFA', contacts: 10, cleanFast: true },
};
const REPLY = 'SHE IS HERE = PLEASE WAIT';
const ANSWERS = ['Forty winters', 'The light', 'Whether she is there'];

const saves = (page: Page) => {
  const sent: SaveSessionArgs[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_session')) sent.push(r.postDataJSON() as SaveSessionArgs);
  });
  return sent;
};

/**
 * Keys `text` on the space bar at 20 wpm: a dot of 60 ms. Each press and release is stamped with
 * its time on an exact schedule (the keyer reads `event.timeStamp`), and sent once that time has
 * come. Playwright's own keyboard waits for the page to take each key, so a busy moment on the
 * page stretched a dot into a dash and the reply read wrong (2026-11-22, twice at 22.8 s).
 */
async function keyText(page: Page, text: string) {
  const dit = 60;
  const cdp = await page.context().newCDPSession(page);
  const send = async (type: 'keyDown' | 'keyUp', at: number) => {
    const wait = at - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    await cdp.send('Input.dispatchKeyEvent', {
      type,
      key: ' ',
      code: 'Space',
      windowsVirtualKeyCode: 32,
      ...(type === 'keyDown' ? { text: ' ' } : {}),
      timestamp: at / 1000,
    });
  };
  let at = Date.now() + dit;
  for (const word of text.split(' ')) {
    for (const ch of word) {
      for (const el of codeFor(ch) ?? '') {
        await send('keyDown', at);
        at += el === '.' ? dit : dit * 3;
        await send('keyUp', at);
        at += dit;
      }
      at += dit * 2;
    }
    at += dit * 4;
  }
  await cdp.detach();
}

async function hearAndAnswer(page: Page, answers: readonly string[]) {
  await page.getByRole('button', { name: 'Listen' }).click();
  await expect(page.getByText('On the air… Listen. Don’t write.')).toBeVisible();
  // Head copy: nothing to type while it plays.
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await page.getByRole('button', { name: 'I have it' }).click({ timeout: 20_000 });
  const answer = page.getByRole('button', { name: 'Answer it' });
  await expect(answer).toBeDisabled();
  for (const a of answers) await page.getByLabel(a, { exact: true }).check();
  await answer.click();
}

// @timing: the two tests that key Morse do it at 20 wpm in real time (60 ms dots). With another
// test sharing the CPU, the key presses arrived late and the reply read wrong (2026-11-18, 1 run
// in 2 on two workers), so `npm run e2e` runs them alone, after the rest. keyText now stamps each
// press with its scheduled time, so a late arrival no longer changes what the tower reads.
test.describe('Forty Winters, the Silent Beacon’s finale', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      Math.random = () => 0;
    });
  });

  test('stays shut until you are a Ghost of the Ether', async ({ page }) => {
    await signedIn(page, [], [], { ...ghost, ranks: ['listener'] });
    await page.goto('/signal-tower?open=beacon');
    await expect(page.getByRole('heading', { name: 'Forty Winters' })).toBeVisible();
    await expect(page.getByText('Opens once you are a Ghost of the Ether.')).toBeVisible();
    await expect(page.locator('.hall-backdrop[data-hall="radio"] picture img')).toHaveClass(
      /place-picture--in/,
    );
    await expect(page.getByRole('button', { name: 'Listen' })).toHaveCount(0);
  });

  test('the compass leads a Ghost to the finale', async ({ page }) => {
    await signedIn(page, [], [], ghost);
    await page.goto('/signal-tower');
    await page.getByRole('button', { name: /^Chapter \d+: / }).click();
    await expect(
      page.getByRole('button', {
        name: `Step ${MORSE_ROAD.length} of ${MORSE_ROAD.length} · the road so far`,
      }),
    ).toBeVisible();
    await page
      .getByRole('button', { name: /Next: At nine minutes past, answer the far voice/ })
      .click();
    await expect(page.getByRole('heading', { name: 'Forty Winters' })).toBeVisible();
  });

  test('the questions’ choices grow with the text, and fit a small phone (#1217)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await signedIn(page, [], [], ghost);
    await page.goto('/signal-tower?open=beacon&run=short');
    await page.getByRole('button', { name: 'Listen' }).click();
    await page.getByRole('button', { name: 'I have it' }).click({ timeout: 20_000 });
    await grows(page, '.finale .qso__choices label');
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await page.evaluate(() => document.fonts.ready);
    const faults = await page.evaluate(() => ({
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      cut: [...document.querySelectorAll<HTMLElement>('.finale .qso__choices label')]
        .filter((label) => {
          const card = label.closest('.wood-board')?.getBoundingClientRect();
          const box = label.getBoundingClientRect();
          return !card || box.right > card.right || label.scrollWidth > label.clientWidth;
        })
        .map((label) => label.textContent),
    }));
    expect(faults).toEqual({ sideways: 0, cut: [] });
  });

  test(
    'heard once, understood and answered: the finale, saved with its event',
    { tag: '@timing' },
    async ({ page }) => {
      test.setTimeout(90_000);
      const sent = saves(page);
      await signedIn(page, [], [], ghost);
      await page.goto('/signal-tower?open=beacon&run=short');
      await hearAndAnswer(page, ANSWERS);
      await expect(page.getByText(REPLY, { exact: true })).toBeVisible();
      await keyText(page, REPLY);
      await expect(page.getByRole('img', { name: /The lantern room at night/ })).toBeVisible({
        timeout: 10_000,
      });
      // The lamp's light comes on over the dark lamp room (#1044); how it looks and fails is
      // finale-picture.spec.ts's.
      await expect(page.locator('.finale__light')).toHaveClass(/finale__light--on/);
      await expect(page.getByText('You are Keeper of the Hour.', { exact: false })).toBeVisible();
      await expect.poll(() => sent.length).toBe(1);
      expect(sent[0]?.p_events).toEqual([{ kind: 'trial-forty-winters', count: 1 }]);
      expect((sent[0]?.p_state as { rankTrials: string[] }).rankTrials).toContain('forty-winters');
      await page.getByRole('button', { name: 'Somebody is calling: the Radio Room' }).click();
      await expect(page.getByRole('heading', { name: 'Forty Winters' })).toHaveCount(0);
      await expect(page.locator('.hall-backdrop[data-hall="radio"] picture img')).toHaveClass(
        /place-picture--in/,
      );
    },
  );

  test(
    'a question missed: not tonight, saved with no event, and it can be heard again',
    { tag: '@timing' },
    async ({ page }) => {
      test.setTimeout(90_000);
      const sent = saves(page);
      await signedIn(page, [], [], ghost);
      await page.goto('/signal-tower?open=beacon&run=short');
      await hearAndAnswer(page, ['Four winters', ...ANSWERS.slice(1)]);
      await keyText(page, REPLY);
      await expect(page.getByRole('heading', { name: 'Not tonight' })).toBeVisible({
        timeout: 10_000,
      });
      await expect(page.getByText('it said: Forty winters')).toBeVisible();
      await expect.poll(() => sent.length).toBe(1);
      expect(sent[0]?.p_events).toEqual([]);
      // Again, and the far voice sends another message: a retry is never a memory test.
      await page.getByRole('button', { name: 'Listen again' }).click();
      await page.getByRole('button', { name: 'I have it' }).click({ timeout: 20_000 });
      await expect(page.getByText('How long has the far voice kept the hour?')).toHaveCount(0);
    },
  );
});
