import { expect, pastDoubleTap, roundOver, test } from './fixtures.ts';
import { listenForMorse, signedIn, type SubjectCall } from './fake-supabase.ts';
import { hiddenKeys } from './phone-keys.ts';

test.describe('Instant Recognition in the Signal Tower (#32)', () => {
  test('a short round: letters play, answers score, the result lists the letters', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls);
    // run=short: a 10-second round instead of 60, its end skipped on the page’s clock.
    await page.clock.install();
    await listenForMorse(page);
    await page.goto('/signal-tower?run=short');
    await page.getByRole('button', { name: /Instant Recognition/ }).click();
    await expect(page.getByText('Your letters: K M')).toBeVisible();
    // The clock is held, so the round moves on only as far as it is told to.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await page.getByRole('button', { name: 'Start round' }).click();

    const keys = page
      .getByRole('group', { name: 'Letter keys' })
      .or(page.getByLabel('Letter keys'));
    await expect.soft(page.getByRole('group', { name: 'Letter keys' })).toBeVisible();
    // Two letters: the keys stay big (#1374).
    const two = await keys.getByRole('button', { name: 'K', exact: true }).boundingBox();
    expect(two?.height).toBeGreaterThanOrEqual(72);
    // Five right in a row, by ear: the combo mark comes, and no key moves under the thumb (#1413).
    const keyTop = async () =>
      (await keys.getByRole('button', { name: 'K', exact: true }).boundingBox())?.y;
    let before: number | undefined;
    for (let i = 1; i <= 5; i++) {
      await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
      // The last letter sent: K is three tones, M two.
      const tones = await page.evaluate(
        () =>
          (window as unknown as { __keys: { ups: number[] }[] }).__keys
            .filter((k) => k.ups.length)
            .at(-1)?.ups.length,
      );
      if (i === 5) before = await keyTop();
      await keys.getByRole('button', { name: tones === 3 ? 'K' : 'M', exact: true }).click();
      if (i < 5) await page.clock.runFor(500);
    }
    await expect(page.getByText('Combo ×1')).toBeVisible();
    expect.soft(await keyTop(), 'the K key, once the combo mark shows').toBe(before);

    await page.clock.resume();
    await roundOver(page);
    await expect(page.getByText('points', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/\d+ of \d+ right/)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Slowest letters first' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible();
    // A round that scored nothing has no best to show yet (review, 2026-11-15).
    await expect(page.getByText(/^(Your best: [1-9]\d* · )?\+\d+ XP$/)).toBeVisible();

    // The round is saved: state with the best score, then a receive rating per letter played.
    await expect.poll(() => calls.some((c) => c.rpc === 'record_result')).toBe(true);
    const state = calls.find((c) => c.rpc === 'save_subject_state');
    expect(state?.args).toMatchObject({
      p_subject: 'morse',
      p_state: { unlocked: 2, recognition: { rounds: 1 } },
    });
    for (const c of calls.filter((c) => c.rpc === 'record_result')) {
      expect(c.args).toMatchObject({ p_subject: 'morse', p_skill: 'receive' });
    }

    // The road (the-road.md §6): this first round was a step, so its title and its line of the
    // tale are shown, and the first button leads to the road's next step, at its own door.
    await expect(page.getByText('Before the Lamp Fades')).toBeVisible();
    // “Next:” may only now have come into place, which holds a press back (#1412).
    await pastDoubleTap(page);
    await page.getByRole('button', { name: 'Next: Hear your first two sounds, K and M' }).click();
    await expect(page.getByRole('heading', { name: 'Hear K and M' })).toBeVisible();
  });

  test.describe('with every letter, on a phone', () => {
    test.use({ hasTouch: true, isMobile: true });
    test('320x568: keys and time in view; at 200% text “missed” stays in its card (#1374, #1413)', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      const met = [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'];
      await signedIn(page, [], [], { unlocked: met.length, met });
      await page.clock.install();
      await page.goto('/signal-tower?run=short');
      await page.getByRole('button', { name: /Instant Recognition/ }).click();
      await page.getByRole('button', { name: 'Start round' }).click();
      await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
      await expect(page.locator('.lesson__pad .lesson__key')).toHaveCount(met.length);
      expect(await hiddenKeys(page, ['.ir__status', '.ir__stage'])).toEqual([]);

      // No key pressed, so every letter of the result is “missed”.
      await roundOver(page);
      await expect(page.getByText(/^0 of \d+ right$/)).toBeVisible({ timeout: 10_000 });

      // At 200% text every “missed” stays inside its card (#1413).
      await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('.lesson__bar-pct').first()).toHaveText('missed');
      expect
        .soft(
          await page
            .locator('.lesson__bar-pct')
            .evaluateAll((all) =>
              all
                .filter((e) => e.scrollWidth > e.clientWidth)
                .map((e) => `spills: ${e.textContent}`),
            ),
        )
        .toEqual([]);

      // A second round with 16 letters, where the held combo line once hid keys (#1413).
      await page.setViewportSize({ width: 360, height: 705 });
      const some = met.slice(0, 16);
      await signedIn(page, [], [], { unlocked: some.length, met: some });
      await page.goto('/signal-tower');
      await page.getByRole('button', { name: /Instant Recognition/ }).click();
      await page.getByRole('button', { name: 'Start round' }).click();
      await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
      await expect(page.locator('.lesson__pad .lesson__key')).toHaveCount(some.length);
      // Where each key ends on the unscrolled page.
      const below = await page
        .locator('.lesson__pad .lesson__key')
        .evaluateAll((keys) =>
          keys
            .filter((k) => k.getBoundingClientRect().bottom + scrollY > innerHeight)
            .map((k) => k.textContent),
        );
      expect(below).toEqual([]);
    });
  });
});
