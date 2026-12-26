import { expect, test } from './fixtures.ts';
import { signedIn, type SubjectCall } from './fake-supabase.ts';
import { hiddenKeys, PHONES } from './phone-keys.ts';

test.describe('the Koch lesson in the Signal Tower (#31 concept)', () => {
  test('meet K and M, copy a short run, and see the result', async ({ page }) => {
    test.setTimeout(60_000);
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls);
    // The pause after each answer is skipped on the page’s clock. The run’s sound is real.
    await page.clock.install();
    // run=short: a 4-second run instead of 2 minutes, for tests.
    await page.goto('/signal-tower?open=koch&run=short');
    await expect(page.getByRole('heading', { name: 'Hear K and M' })).toBeVisible();
    await page.getByRole('button', { name: 'Begin' }).click();

    // Meet each new letter: hear it, then ten "which was it?" choices.
    for (const letter of ['K', 'M']) {
      await expect(page.getByText(`This is ${letter}.`)).toBeVisible();
      await page.getByRole('button', { name: 'I’ve got it' }).click();
      for (let i = 1; i <= 10; i++) {
        await expect(page.getByText(`Which one was it? ${i} / 10`)).toBeVisible();
        await page.getByRole('button', { name: 'K', exact: true }).click();
        // Every answer is told in words, not only by colour (UX review H4).
        if (i === 1)
          await expect(page.getByText(/^(Right!|Not quite: it was [KM]\.)$/)).toBeVisible();
        // Past the longer pause, the one after a wrong answer.
        await page.clock.runFor(1200);
      }
    }

    // The run: tap letters on the pad; they appear in groups.
    const copied = page.getByTestId('copied');
    for (const c of 'KMKMKK')
      await page.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
    await expect(copied).toHaveText(/KMKMK\s*K/);

    // The result: a score, the gate lamps and each letter's accuracy.
    await expect(page.locator('.lesson__pct')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('img', { name: /of 2 runs at 90%/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Next run|Meet U/ })).toBeVisible();

    // Progress is saved: the letters met, then the run (state, then each letter's review and
    // rating). XP and minutes are only sent when there are any, so they may not appear here.
    await expect.poll(() => calls.filter((c) => c.rpc === 'record_result').length).toBe(2);
    const states = calls.filter((c) => c.rpc === 'save_subject_state');
    expect(states.at(-1)?.args).toMatchObject({
      p_subject: 'morse',
      p_state: { unlocked: 2, met: ['K', 'M'], runs: 1 },
    });
    expect(calls.filter((c) => c.rpc === 'record_review').map((c) => c.args)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ p_subject: 'morse', p_item: 'char:K' }),
        expect.objectContaining({ p_subject: 'morse', p_item: 'char:M' }),
      ]),
    );
  });
});

test('by keyboard, each new card of a Koch lesson takes the focus on its heading (#1413)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signedIn(page, []);
  await page.goto('/signal-tower?open=koch&run=short');
  const press = async (name: string | RegExp) => {
    await page.getByRole('button', { name }).first().focus();
    await page.keyboard.press('Enter');
  };
  const title = (name: RegExp) => expect(page.getByRole('heading', { name })).toBeFocused();
  await press('Begin');
  await title(/^New sound$/);
  for (const next of [/^New sound$/, /^Listening/]) {
    await press('I’ve got it');
    await title(/^Which one was it\? 1 /);
    for (let i = 1; i <= 10; i++) {
      await expect(
        page.getByRole('heading', { name: `Which one was it? ${i} / 10` }),
      ).toBeVisible();
      await expect(page.locator('.lesson__feedback')).toHaveText('');
      await page.locator('.lesson__choice').first().focus();
      await page.keyboard.press('Enter');
    }
    await title(next);
  }
  // The run is real time.
  await expect(page.getByRole('heading', { name: /of \d+ right/ })).toBeFocused({
    timeout: 30_000,
  });
});

test.describe('Morse stations stand in the middle of the screen (#997)', () => {
  for (const [door, name] of [
    ['koch', 'Hear K and M'],
    ['recognition', 'Instant Recognition'],
    ['sending', 'Send with your own hand'],
    ['words', 'The Codebook'],
    ['radio', 'The Radio Room'],
  ] as const)
    test(`the ${door} card is centered, and fits a phone`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await signedIn(page, []);
      await page.goto(`/signal-tower?open=${door}`);
      const card = page.locator('.lesson__card', {
        has: page.getByRole('heading', { name }),
      });
      const offCenter = async () => {
        const box = await card.boundingBox();
        const width = await page.evaluate(() => document.documentElement.clientWidth);
        return box ? Math.abs(box.x + box.width / 2 - width / 2) : Infinity;
      };
      await expect(card).toBeVisible();
      await expect.poll(offCenter).toBeLessThanOrEqual(8);

      await page.setViewportSize({ width: 412, height: 839 });
      await expect.poll(offCenter).toBeLessThanOrEqual(8);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(412);
    });
});

// Common upright phones on both sides of each height the style sheet turns on (#1413).
const tall360 = (height: number) => ({ width: 360, height });

test.describe('a Koch run with many letters, on a phone', () => {
  test.use({ hasTouch: true, isMobile: true });
  const all = [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'];
  for (const [count, sizes] of [
    [41, PHONES],
    [16, [...PHONES, ...[700, 701, 720, 740, 741].map(tall360), { width: 375, height: 812 }]],
    [12, [700, 701, 720, 740, 741, 750, 753, 754].map(tall360)],
    [9, [700, 701, 720, 740, 741].map(tall360)],
    [8, [...PHONES, { width: 360, height: 740 }]],
  ] as const)
    for (const size of sizes)
      test(`${count} letters: the keys, a long copy, Skip and Delete are in view at ${size.width}x${size.height} (#1374)`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        const met = all.slice(0, count);
        await signedIn(page, [], [], { unlocked: count, met, runs: 9 });
        await page.goto('/signal-tower?open=koch');
        await page
          .getByRole('button', { name: /^(Begin|Start)/ })
          .first()
          .click();
        await expect(page.locator('.lesson__pad .lesson__key')).toHaveCount(count);
        // Out of sight at most: a screen reader still gets the speeds.
        await expect(page.locator('.lesson__speed')).toBeVisible();
        for (let i = 0; i < 50; i++) await page.keyboard.press('k');
        await expect(page.getByTestId('copied')).toHaveText(/^K{50}$/);
        expect(await hiddenKeys(page, ['.lesson__copied', '.lesson__aux'])).toEqual([]);
        // The newest letters show, and no row is cut in half.
        const cut = await page.getByTestId('copied').evaluate((box) => {
          const at = box.getBoundingClientRect();
          const rows = [...box.children].map((row) => row.getBoundingClientRect());
          const last = rows.at(-1);
          return {
            newest: !last || last.bottom > at.bottom + 1 || last.top < at.top - 1,
            half: rows.some((row) => row.top < at.top && row.bottom > at.top + 4),
          };
        });
        expect(cut).toEqual({ newest: false, half: false });
      });

  for (const [open, start, count] of [
    ['koch', /^(Begin|Start)/, 2],
    ['koch', /^(Begin|Start)/, 16],
    ['words', 'Start a round', 16],
    ['', 'Start round', 16],
  ] as const)
    test(`${open || 'recognition'}, ${count} letters at 360x800: what fits keeps its size (#1374)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 800 });
      const met = all.slice(0, count);
      const played = open ? { runs: 9, trials: [1, 2] } : {};
      await signedIn(page, [], [], { unlocked: count, met, ...played });
      await page.goto(`/signal-tower${open && `?open=${open}`}`);
      if (!open) await page.getByRole('button', { name: /Instant Recognition/ }).click();
      await page.getByRole('button', { name: start }).first().click();
      await expect(page.locator('.lesson__pad .lesson__key').first()).toBeVisible();
      const low = await page.evaluate(() =>
        [...document.querySelectorAll('.lesson__pad button, .lesson__aux button, .ir__lamp')]
          .concat([...document.querySelectorAll('.lesson__actions button')])
          .filter((el) => el.getBoundingClientRect().height < (el.matches('.ir__lamp') ? 120 : 72))
          .map((el) => el.textContent),
      );
      expect(low).toEqual([]);
    });

  for (const [count, width, height] of [
    [9, 360, 720],
    [12, 360, 741],
    [12, 375, 812],
  ] as const)
    test(`${count} letters at ${width}x${height}: the empty copy box keeps its words (#1413)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await signedIn(page, [], [], { unlocked: count, met: all.slice(0, count), runs: 9 });
      await page.goto('/signal-tower?open=koch');
      await page
        .getByRole('button', { name: /^(Begin|Start)/ })
        .first()
        .click();
      const hint = await page.getByText('Your copy appears here').boundingBox();
      expect(hint?.width).toBeGreaterThan(100);
    });

  for (const count of [9, 16])
    for (const size of [
      { width: 375, height: 667 },
      { width: 320, height: 568 },
    ])
      test(`${count} letters on a short phone, ${size.width}x${size.height}: four big keys to a row, all in view (#1374)`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        await signedIn(page, [], [], { unlocked: count, met: all.slice(0, count), runs: 9 });
        await page.goto('/signal-tower?open=koch');
        await page
          .getByRole('button', { name: /^(Begin|Start)/ })
          .first()
          .click();
        const key = await page.locator('.lesson__pad .lesson__key').first().boundingBox();
        expect(key?.height).toBeGreaterThanOrEqual(64);
        expect(key?.width).toBeGreaterThanOrEqual(60);
        for (let i = 0; i < 50; i++) await page.keyboard.press('k');
        expect(await hiddenKeys(page, ['.lesson__copied', '.lesson__aux'])).toEqual([]);
      });

  test('the copy box grows with the text in it, and cuts no letter (#1374)', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await signedIn(page, [], [], { unlocked: 16, met: all.slice(0, 16), runs: 9 });
    await page.goto('/signal-tower?open=koch');
    await page
      .getByRole('button', { name: /^(Begin|Start)/ })
      .first()
      .click();
    // As a phone's own text size setting would: the letters alone grow.
    await page.addStyleTag({ content: '.lesson__copied { font-size: 60px !important }' });
    await page.keyboard.press('k');
    const cut = await page.getByTestId('copied').evaluate((box) => {
      const at = box.getBoundingClientRect();
      const letter = box.lastElementChild?.getBoundingClientRect();
      return !letter || letter.top < at.top || letter.bottom > at.bottom;
    });
    expect(cut).toBe(false);
  });
});
