import type { Page } from '@playwright/test';
import { MORSE_CHARS } from '../../src/subjects/morse/code.ts';
import { expect, lineEndsSoon, test } from './fixtures.ts';
import { signedIn, type SubjectCall } from './fake-supabase.ts';
import { doubleOntoResult } from './second-tap.ts';
import { hiddenKeys, PHONES } from './phone-keys.ts';

/** Presses `key` the moment `words` are first drawn, before anything that runs after painting. */
const pressAsItAppears = (page: Page, words: string, key: string) =>
  page.evaluate(
    ([words, key]) => {
      const seen = new MutationObserver(() => {
        if (!document.body.textContent?.includes(words)) return;
        seen.disconnect();
        window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      });
      seen.observe(document.body, { childList: true, subtree: true, characterData: true });
    },
    [words, key] as const,
  );

test.describe('the Codebook in the Signal Tower (#154)', () => {
  test('is locked until the Gatekeeper is passed', async ({ page }) => {
    await signedIn(page, []);
    await page.goto('/signal-tower');
    await page.getByRole('tab', { name: /^Lamp room/ }).click();
    await page.getByRole('button', { name: /^Codebook.*not open yet$/ }).click();
    const why = page.getByRole('dialog', { name: 'Codebook' });
    await expect(why.getByText('Opens at step 11 · The Logbook’s Words')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'The Codebook' })).toHaveCount(0);
  });

  test('a letter and Enter in the same moment still answer (found under load, 2026-11-23)', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await signedIn(page, [], [], { unlocked: 9, met: [...'KMURESNAP'], trials: [1] });
    await page.goto('/signal-tower?run=short');
    await page.getByRole('tab', { name: /^Lamp room/ }).click();
    await page
      .getByRole('button', { name: /Codebook/ })
      .first()
      .click();
    await page.getByRole('button', { name: 'Start a round' }).click();
    await expect(page.getByText('Word 1 of 3 · type what you heard')).toBeVisible({
      timeout: 10_000,
    });
    // Both keys before React can draw again, as on a busy phone with a quick typist.
    await page.evaluate(() => {
      for (const key of ['a', 'Enter'])
        window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    });
    await expect(page.getByText(/^Right\.|You copied A\./)).toBeVisible();
  });

  test('a letter typed as “type what you heard” appears is kept (#1360)', async ({ page }) => {
    await signedIn(page, [], [], { unlocked: 9, met: [...'KMURESNAP'], trials: [1] });
    await page.goto('/signal-tower?open=words&run=short');
    await pressAsItAppears(page, 'type what you heard', 'a');
    await page.getByRole('button', { name: 'Start a round' }).click();
    await expect(page.getByText('Word 1 of 3 · type what you heard')).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByTestId('copied')).toHaveText('A');
  });

  test('a short round: words play, you copy them, the round is saved', async ({ page }) => {
    test.setTimeout(60_000);
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls, { unlocked: 9, met: [...'KMURESNAP'], trials: [1] });
    // run=short: a round of 3 words instead of 10.
    await page.goto('/signal-tower?run=short');
    await page.getByRole('tab', { name: /^Lamp room/ }).click();
    await page
      .getByRole('button', { name: /Codebook/ })
      .first()
      .click();
    await expect(page.getByRole('heading', { name: 'The Codebook' })).toBeVisible();
    await expect(page.getByText(/\d+ words open/)).toBeVisible();
    await page.getByRole('button', { name: 'Start a round' }).click();

    for (let i = 1; i <= 3; i++) {
      await expect(page.getByText(`Word ${i} of 3 · type what you heard`)).toBeVisible({
        timeout: 10_000,
      });
      await page.keyboard.press('a');
      await page.keyboard.press('Enter');
      await expect(page.getByText(/^Right\.|You copied A\./)).toBeVisible();
      await page.keyboard.press('Enter');
    }

    await expect(page.getByText('Round finished')).toBeVisible();
    // Two rows, the count and the XP: a dot between them would stand on a row of its own.
    await expect(page.locator('.lesson__score')).toHaveText(/^\d of 3 words\n\+\d+ XP$/, {
      useInnerText: true,
    });
    // The number and "XP" never break apart on a narrow phone.
    await expect(page.getByText(/^\+\d+ XP$/)).toHaveCSS('white-space', 'nowrap');
    await expect(page.getByRole('button', { name: 'Another round' })).toBeVisible();
    // A meaning is a sentence: never the smallest size, which is for counts and labels.
    await expect(page.locator('.words__list small').first()).toHaveCSS('font-size', '14px');

    // One save: the state with the round counted, and a head-copy result per word.
    await expect.poll(() => calls.filter((c) => c.rpc === 'record_result').length).toBe(3);
    expect(calls.find((c) => c.rpc === 'save_subject_state')?.args).toMatchObject({
      p_subject: 'morse',
      p_state: { words: { rounds: 1 } },
    });
    for (const c of calls.filter((c) => c.rpc === 'record_result'))
      expect(c.args).toMatchObject({ p_subject: 'morse', p_skill: 'head-copy' });
  });

  test('another round starts while the last one’s save hangs (#1318)', async ({ page }) => {
    test.setTimeout(60_000);
    await signedIn(page, [], [], { unlocked: 9, met: [...'KMURESNAP'], trials: [1] });
    await page.route('**/rest/v1/rpc/save_session_on', () => {}); // never answered
    await page.goto('/signal-tower?run=short');
    await page.getByRole('tab', { name: /^Lamp room/ }).click();
    await page
      .getByRole('button', { name: /Codebook/ })
      .first()
      .click();
    await page.getByRole('button', { name: 'Start a round' }).click();
    for (let i = 1; i <= 3; i++) {
      await expect(page.getByText(`Word ${i} of 3 · type what you heard`)).toBeVisible({
        timeout: 10_000,
      });
      await page.keyboard.press('a');
      await page.keyboard.press('Enter');
      await expect(page.getByText(/^Right\.|You copied A\./)).toBeVisible();
      await page.keyboard.press('Enter');
    }
    await page.getByRole('button', { name: 'Another round' }).click();
    await expect(page.getByText('Word 1 of 3 · type what you heard')).toBeVisible();
  });

  test('after tapping letters, Enter answers instead of typing the last one again (review, 2026-11-15)', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await signedIn(page, [], [], { unlocked: 9, met: [...'KMURESNAP'], trials: [1] });
    await page.goto('/signal-tower?run=short');
    await page.getByRole('tab', { name: /^Lamp room/ }).click();
    await page
      .getByRole('button', { name: /Codebook/ })
      .first()
      .click();
    await page.getByRole('button', { name: 'Start a round' }).click();
    await expect(page.getByText('Word 1 of 3 · type what you heard')).toBeVisible({
      timeout: 10_000,
    });
    const pad = page.getByLabel('Letter keys');
    await pad.getByRole('button', { name: 'A', exact: true }).click();
    await pad.getByRole('button', { name: 'M', exact: true }).click();
    await page.keyboard.press('Enter');
    await expect(page.getByText(/^Right\.|You copied AM\./)).toBeVisible();
  });

  test('the callsign rush opens with a digit, and saves its score', async ({ page }) => {
    test.setTimeout(60_000);
    const calls: SubjectCall[] = [];
    const koch = 'KMURESNAPTLWI.JZ=FOY,VG5';
    await signedIn(page, [], calls, { unlocked: 24, met: [...koch], trials: [1, 2] });
    await page.goto('/signal-tower?open=words&run=short');
    await page.getByRole('button', { name: 'Start the rush' }).click();

    for (let i = 1; i <= 3; i++) {
      await expect(
        page.getByText(new RegExp(`^Call ${i} of 3 · \\d+ wpm · score \\d+ · type the call$`)),
      ).toBeVisible({
        timeout: 10_000,
      });
      await page.keyboard.press('k');
      await page.keyboard.press('5');
      await page.keyboard.press('Enter');
    }

    await expect(page.getByText('Rush finished')).toBeVisible();
    await expect(page.getByText(/Score \d+ · \d of 3 calls/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Rush again' })).toBeVisible();
    // Nothing copied on a first rush: no "Your best: 0" (review, 2026-11-15).
    await expect(page.getByText(/Your best/)).toHaveCount(0);
    await expect
      .poll(() => calls.find((c) => c.rpc === 'save_subject_state')?.args)
      .toMatchObject({ p_subject: 'morse', p_state: { rush: { runs: 1 } } });
  });

  test('a letter typed as “type the call” appears is kept (#1360)', async ({ page }) => {
    const koch = 'KMURESNAPTLWI.JZ=FOY,VG5';
    await signedIn(page, [], [], { unlocked: 24, met: [...koch], trials: [1, 2] });
    await page.goto('/signal-tower?open=words&run=short');
    await pressAsItAppears(page, 'type the call', 'k');
    await page.getByRole('button', { name: 'Start the rush' }).click();
    await expect(page.getByText(/^Call 1 of 3 .* type the call$/)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('copied')).toHaveText('K');
  });

  test('before a digit, the rush says when it opens', async ({ page }) => {
    await signedIn(page, [], [], { unlocked: 9, met: [...'KMURESNAP'], trials: [1] });
    await page.goto('/signal-tower?open=words');
    await expect(page.getByText(/Opens with your first digit/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start the rush' })).toHaveCount(0);
  });

  test.describe('with many letters, on a phone', () => {
    test.use({ hasTouch: true, isMobile: true });
    for (const size of PHONES)
      test(`all the keys and Answer are in view at ${size.width}x${size.height} (#1374)`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        const met = [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'];
        await signedIn(page, [], [], { unlocked: met.length, met, trials: [1, 2, 3, 4, 5] });
        await page.goto('/signal-tower?open=words');
        await page.getByRole('button', { name: 'Start a round' }).click();
        await expect(page.getByText('Word 1 of 10 · type what you heard')).toBeVisible({
          timeout: 10_000,
        });
        expect(await hiddenKeys(page, ['.words__typed', '.words__send'])).toEqual([]);
      });

    test('Rush, sideways: all the keys and Answer are in view (#1374)', async ({ page }) => {
      await page.setViewportSize({ width: 844, height: 390 });
      const met = [...'KMURESNAPTLWI.JZ=FOY,VG5'];
      await signedIn(page, [], [], { unlocked: met.length, met, trials: [1, 2] });
      await page.goto('/signal-tower?open=words');
      await page.getByRole('button', { name: 'Start the rush' }).click();
      await expect(page.getByRole('button', { name: 'Answer' })).toBeVisible();
      expect(await hiddenKeys(page, ['.lesson__kicker', '.words__send'])).toEqual([]);
    });
    for (const size of PHONES.slice(1))
      test(`16 letters and Answer are in view at ${size.width}x${size.height} (#1374)`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        const met = [...'KMURESNAPTLWI.JZ'];
        await signedIn(page, [], [], { unlocked: met.length, met, trials: [1] });
        await page.goto('/signal-tower?open=words');
        await page.getByRole('button', { name: 'Start a round' }).click();
        await expect(page.getByText('Word 1 of 10 · type what you heard')).toBeVisible({
          timeout: 10_000,
        });
        expect(await hiddenKeys(page, ['.words__typed', '.words__send'])).toEqual([]);
      });

    test('Rush, upright: the line about the last call keeps Answer in view (#1374)', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      const met = [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'];
      await signedIn(page, [], [], { unlocked: met.length, met, trials: [1, 2, 3, 4, 5] });
      await page.goto('/signal-tower?open=words');
      await page.getByRole('button', { name: 'Start the rush' }).click();
      const key = page.locator('.lesson__pad').getByRole('button', { name: 'K', exact: true });
      await expect(key).toBeEnabled({ timeout: 10_000 });
      await key.click();
      await page.getByRole('button', { name: 'Answer' }).click();
      await expect(page.locator('.words__flash')).toBeVisible();
      expect(await hiddenKeys(page, ['.words__flash', '.words__send'])).toEqual([]);
    });
  });
});

test.describe('the keys hold still at the first letter typed (#1374)', () => {
  test.use({ hasTouch: true, isMobile: true });
  const met = [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'];
  const rounds = {
    Codebook: ['words', 'Start a round'],
    Rush: ['words', 'Start the rush'],
    'Koch run': ['koch', /^(Begin|Start)/],
  } as const;
  for (const [name, [open, start]] of Object.entries(rounds))
    for (const size of [...PHONES, { width: 360, height: 740 }])
      for (const text of [100, 200])
        test(`${name} at ${size.width}x${size.height}, ${text}% text`, async ({ page }) => {
          await page.setViewportSize(size);
          await signedIn(page, [], [], {
            unlocked: met.length,
            met,
            trials: [1, 2, 3, 4, 5],
            runs: 9,
          });
          await page.goto(`/signal-tower?open=${open}`);
          await page.getByRole('button', { name: start }).first().click();
          if (text === 200)
            await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
          const key = page.locator('.lesson__pad').getByRole('button', { name: 'K', exact: true });
          await expect(key).toBeEnabled({ timeout: 10_000 });
          await page.evaluate(() => document.fonts.ready);
          // Where the key is on the page, however far the page is scrolled.
          const place = () =>
            key.evaluate((el) => Math.round(el.getBoundingClientRect().top + window.scrollY));
          const before = await place();
          await page.keyboard.press('k');
          await expect(page.getByTestId('copied')).toHaveText('K');
          expect(await place()).toBe(before);
          // Nor are the empty box's words cut: whole, or out of sight.
          await page.keyboard.press('Backspace');
          const cut = await page
            .locator('.lesson__copied')
            .evaluate((box) => box.scrollHeight - box.clientHeight);
          expect(cut).toBeLessThanOrEqual(0);
        });
});

// The Long Copy’s “Answer it” stands where the result’s button comes on a small phone (#1412).
test.describe('the Long Copy’s “Answer it”, pressed twice (#1412)', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });

  for (const by of ['finger', 'mouse'])
    test(`by ${by}: the result stays to be read, and a later press goes on`, async ({ page }) => {
      let saves = 0;
      page.on('request', (r) => {
        if (r.url().endsWith('/rpc/save_session_on')) saves++;
      });
      const met = MORSE_CHARS.map((c) => c.char);
      await signedIn(page, [], [], {
        unlocked: met.length,
        met,
        trials: [1, 2, 3, 4],
        charWpm: 25,
        effWpm: 25,
        rungs: [22, 25],
      });
      await lineEndsSoon(page, 3);
      // The same line every time: where the result’s button comes hangs on how long its words are.
      await page.addInitScript(() => (Math.random = () => 0));
      await page.goto('/signal-tower?open=words');
      await page.getByRole('button', { name: 'Start a Long Copy' }).click();
      await expect(page.locator('fieldset')).toHaveCount(3, { timeout: 30_000 });
      for (const question of await page.locator('fieldset').all())
        await question.getByRole('radio').first().check({ force: true });
      const done = page.getByText(/^[0-3] of 3 right$/);
      const answer = page.getByRole('button', { name: 'Answer it' });
      await doubleOntoResult(page, answer, done, by === 'finger');
      await expect(page.getByRole('heading', { name: 'Practice your letters' })).toBeVisible();
      expect(saves).toBe(1);
    });
});
