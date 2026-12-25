import { expect, roundOver, test } from './fixtures.ts';
import { signedIn, type SubjectCall } from './fake-supabase.ts';
import { hiddenKeys, PHONES } from './phone-keys.ts';

test.describe('Instant Recognition in the Signal Tower (#32)', () => {
  test('a short round: letters play, answers score, the result lists the letters', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls);
    // run=short: a 10-second round instead of 60, its end skipped on the page’s clock.
    await page.clock.install();
    await page.goto('/signal-tower?run=short');
    await page.getByRole('button', { name: /Instant Recognition/ }).click();
    await expect(page.getByText('Your letters: K M')).toBeVisible();
    await page.getByRole('button', { name: 'Start round' }).click();

    const keys = page
      .getByRole('group', { name: 'Letter keys' })
      .or(page.getByLabel('Letter keys'));
    // Two letters: the keys stay big (#1374).
    const two = await keys.getByRole('button', { name: 'K', exact: true }).boundingBox();
    expect(two?.height).toBeGreaterThanOrEqual(72);
    for (let i = 0; i < 4; i++) {
      await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
      await keys.getByRole('button', { name: 'K', exact: true }).click();
    }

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
    await page.getByRole('button', { name: 'Next: Hear your first two sounds, K and M' }).click();
    await expect(page.getByRole('heading', { name: 'Hear K and M' })).toBeVisible();
  });

  test('a step is announced once: the next round behind the same door doesn’t repeat it (review, 2026-11-19)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await signedIn(page, []);
    await page.clock.install();
    await page.goto('/signal-tower?run=short');
    await page.getByRole('button', { name: /Instant Recognition/ }).click();
    const keys = page
      .getByRole('group', { name: 'Letter keys' })
      .or(page.getByLabel('Letter keys'));
    const round = async (start: string) => {
      await page.getByRole('button', { name: start }).click();
      await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
      await keys.getByRole('button', { name: 'K', exact: true }).click();
      await roundOver(page);
      await expect(page.getByText('points', { exact: true })).toBeVisible({ timeout: 10_000 });
    };
    await round('Start round');
    await expect(page.getByText('Before the Lamp Fades')).toBeVisible();
    await round('Play again');
    await expect(page.getByRole('button', { name: /^Next: / })).toBeVisible();
    await expect(page.getByText('Before the Lamp Fades')).toHaveCount(0);
  });

  test.describe('with every letter, on a phone', () => {
    test.use({ hasTouch: true, isMobile: true });
    for (const size of PHONES)
      test(`all the keys and the time left are in view at ${size.width}x${size.height} (#1374)`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        const met = [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'];
        await signedIn(page, [], [], { unlocked: met.length, met });
        await page.goto('/signal-tower');
        await page.getByRole('button', { name: /Instant Recognition/ }).click();
        await page.getByRole('button', { name: 'Start round' }).click();
        await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
        await expect(page.locator('.lesson__pad .lesson__key')).toHaveCount(met.length);
        expect(await hiddenKeys(page, ['.ir__status', '.ir__stage'])).toEqual([]);
      });
    for (const size of PHONES.slice(1))
      test(`16 letters are all in view at ${size.width}x${size.height} (#1374)`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        const met = [...'KMURESNAPTLWI.JZ'];
        await signedIn(page, [], [], { unlocked: met.length, met });
        await page.goto('/signal-tower');
        await page.getByRole('button', { name: /Instant Recognition/ }).click();
        await page.getByRole('button', { name: 'Start round' }).click();
        await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
        expect(await hiddenKeys(page, ['.ir__status', '.ir__stage'])).toEqual([]);
      });

    test('the lamp stays where it is as the words beside it change (#1374)', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      const met = [...'KMURESNAPTLWI.JZ=FOY,VG5'];
      await signedIn(page, [], [], { unlocked: met.length, met });
      await page.goto('/signal-tower');
      await page.getByRole('button', { name: /Instant Recognition/ }).click();
      await page.getByRole('button', { name: 'Start round' }).click();
      await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
      const lamp = () => page.locator('.ir__lamp').boundingBox();
      const asked = await lamp();
      await page.locator('.lesson__pad .lesson__key').first().click();
      await expect(page.locator('.ir__feedback')).toHaveText(/ms|It was/);
      expect(await lamp()).toEqual(asked);
    });
  });
});

test.describe('Instant Recognition on a phone with large text (#1374)', () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const [count, width, height] of [
    [9, 320, 568],
    [9, 375, 667],
    [41, 320, 568],
  ] as const)
    test(`${count} letters at ${width}x${height}, 200% text: the keys hold still as answers come and go`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      // Always the first letter allowed: K, K, M, K, K, M.
      await page.addInitScript(() => (Math.random = () => 0));
      const met = [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'].slice(0, count);
      await signedIn(page, [], [], { unlocked: count, met });
      await page.goto('/signal-tower');
      await page.getByRole('button', { name: /Instant Recognition/ }).click();
      await page.getByRole('button', { name: 'Start round' }).click();
      await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
      const key = page.locator('.lesson__pad').getByRole('button', { name: 'K', exact: true });
      // Where the key is on the page, however far the page is scrolled.
      const place = () =>
        key.evaluate((el) => Math.round(el.getBoundingClientRect().top + window.scrollY));
      const words = page.locator('.ir__feedback');
      await expect(words).toContainText('Which letter?', { timeout: 8000 });
      await page.evaluate(() => document.fonts.ready);
      const before = await place();
      // One miss, then five right: the last of them brings the combo mark.
      for (const press of ['m', 'k', 'm', 'k', 'k', 'm']) {
        await expect(words).toContainText('Which letter?', { timeout: 8000 });
        expect(await place()).toBe(before);
        await page.keyboard.press(press);
        await expect(words).toContainText(/It was| ms/);
        expect(await place()).toBe(before);
      }
      await expect(page.locator('.combo-mark')).toBeVisible();
    });
});
