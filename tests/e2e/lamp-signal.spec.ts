import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn, type SaveSessionArgs } from './fake-supabase.ts';
import { keyExact, keyText } from './key-text.ts';

// The Lamp Signal (#175): the Keyer's trial. Ten words with the straight key, nine read right,
// at 15 wpm or faster. Keying all ten in a test is too slow, so this checks the door, the gate
// and a short failed try (saved with no trial event).
const KOCH = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
const listener = { unlocked: 41, met: [...KOCH], trials: [1, 2, 3, 4, 5], ranks: ['listener'] };

const saves = (page: Page) => {
  const sent: SaveSessionArgs[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_session_on')) sent.push(r.postDataJSON() as SaveSessionArgs);
  });
  return sent;
};

/** The ten words on the desk. */
const words = async (page: Page) =>
  (await page.getByRole('group', { name: /^Key: / }).getAttribute('aria-label'))?.slice(5) ?? '';

test.describe('The Lamp Signal (#175)', () => {
  test('stays shut until every character is learned', async ({ page }) => {
    await signedIn(page, [], [], { unlocked: 20 });
    await page.goto('/signal-tower?open=lamp');
    await expect(page.getByRole('heading', { name: 'The Lamp Signal' })).toBeVisible();
    await expect(page.getByText('Opens once you’ve learned all 41 characters.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Work the lamp' })).toHaveCount(0);
  });

  test('the sending station names the trial, and a short try fails and is saved', async ({
    page,
  }) => {
    const sent = saves(page);
    await signedIn(page, [], [], listener);
    await page.goto('/signal-tower');
    await page.getByRole('tab', { name: /^Lamp room/ }).click();
    await page.getByRole('button', { name: /Trial · The Lamp Signal/ }).click();
    await page.getByRole('button', { name: 'Trial · The Lamp Signal' }).click();
    await page.getByRole('button', { name: 'Work the lamp' }).click();
    await expect(page.getByText('Key this')).toBeVisible();

    const pad = page.getByRole('button', { name: /Morse key/ });
    await pad.scrollIntoViewIfNeeded();
    const box = await pad.boundingBox();
    if (!box) throw new Error('no key');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(100);
    await page.mouse.up();
    await page.getByRole('button', { name: 'Done' }).click();

    await expect(page.getByRole('heading', { name: 'The tower needs 9 words' })).toBeVisible();
    await expect(page.getByText('+10 XP')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]?.p_events).toEqual([]);
    expect((sent[0]?.p_state as { rankTrials: string[] }).rankTrials).toEqual([]);
  });

  // A dot of 82 ms is shown as 15 wpm, one of 83 ms as 14: the card must not say two things.
  test('the speed the card shows is the speed that counts (#1703)', async ({ page }) => {
    const sent = saves(page);
    await signedIn(page, [], [], listener);
    await page.goto('/signal-tower?open=lamp');
    await page.getByRole('button', { name: 'Work the lamp' }).click();
    // Shown as 14: still too slow.
    await keyExact(page, await words(page), 83);
    await expect(page.getByText('words read right · 14 wpm')).toBeVisible();
    await expect(page.getByText('10 / 10')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Faster: 15 wpm' })).toBeVisible();
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]?.p_events).toEqual([]);

    // Shown as 15: that is 15.
    await page.getByRole('button', { name: 'Try again' }).click();
    await keyExact(page, await words(page), 82);
    await expect(page.getByText('words read right · 15 wpm')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'The lamp speaks for you' })).toBeVisible();
    await expect(page.getByText('+50 XP')).toBeVisible();
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1]?.p_events).toEqual([{ kind: 'trial-lamp-signal', count: 1 }]);
  });

  for (const again of ['right', 'wrong'] as const)
    test(
      `rows 15 and 30: a pass whose save failed stays, pays once, and a ${again} try after it keeps it`,
      { tag: '@timing' },
      async ({ page }) => {
        test.setTimeout(180_000);
        const sent = saves(page);
        await signedIn(page, [], [], listener);
        let failOnce = true;
        await page.route('**/rest/v1/rpc/save_session_on', async (route) => {
          if (failOnce) {
            failOnce = false;
            await route.fulfill({ status: 500, json: { message: 'offline' } });
          } else await route.fallback();
        });
        await page.goto('/signal-tower?open=lamp');
        await page.getByRole('button', { name: 'Work the lamp' }).click();
        await keyText(page, await words(page));
        await expect(page.getByRole('heading', { name: 'The lamp speaks for you' })).toBeVisible();
        await expect(page.getByText('Not saved yet.', { exact: false })).toBeVisible();

        await page.getByRole('button', { name: 'Send it again' }).click();
        if (again === 'right') await keyText(page, await words(page));
        else {
          await keyText(page, 'E');
          await page.getByRole('button', { name: 'Done' }).click();
        }
        await expect(page.getByText('+10 XP')).toBeVisible();
        // The one that failed, sent again before the next save, and the new try's.
        await expect.poll(() => sent.length).toBe(3);
        expect(sent[1]?.p_session).toBe(sent[0]?.p_session);
        expect(sent[2]?.p_events).toEqual([]);
        expect(sent[2]?.p_xp).toBe(10);
        expect((sent[2]?.p_state as { rankTrials: string[] }).rankTrials).toContain('lamp-signal');
      },
    );
});
