import type { Page } from '@playwright/test';
import { MORSE_CHARS } from '../../src/subjects/morse/code.ts';
import { expect, lineEndsSoon, test } from './fixtures.ts';
import { signedIn, type SubjectCall } from './fake-supabase.ts';
import { doubleOntoResult } from './second-tap.ts';
import { hiddenKeys } from './phone-keys.ts';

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

test('a short round: words play, you copy them, the round is saved', async ({ page }) => {
  test.setTimeout(60_000);
  const calls: SubjectCall[] = [];
  await signedIn(page, [], calls, { unlocked: 9, met: [...'KMURESNAP'], trials: [1] });
  await lineEndsSoon(page, 0.5);
  // run=short: a round of 3 words instead of 10.
  await page.goto('/signal-tower?run=short');
  await page.getByRole('tab', { name: /^Lamp room/ }).click();
  await page
    .getByRole('button', { name: /Codebook/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'The Codebook' })).toBeVisible();
  await expect(page.getByText(/\d+ words open/)).toBeVisible();
  // The first letter is typed the moment it is asked for: it is kept (#1360).
  await pressAsItAppears(page, 'type what you heard', 'a');
  await page.getByRole('button', { name: 'Start a round' }).click();

  for (let i = 1; i <= 3; i++) {
    await expect(page.getByText(`Word ${i} of 3 · type what you heard`)).toBeVisible({
      timeout: 10_000,
    });
    await expect.soft(page.getByRole('group', { name: 'Letter keys' })).toBeVisible();
    if (i === 1) await expect(page.getByTestId('copied')).toHaveText('A');
    else {
      // The way back asks and keeps the focus: typing and Enter still answer the word (#1416).
      if (i === 2) {
        await page.getByRole('button', { name: '← Tower hall' }).click();
        await expect(page.getByText(/go back again to leave/i)).toBeVisible();
      }
      await page.keyboard.press('a');
    }
    await page.keyboard.press('Enter');
    await expect(page.getByText(/^Right\.|You copied A\./)).toBeVisible();
    await page.keyboard.press('Enter');
  }

  await expect(page.getByText('Round finished')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Another round' })).toBeVisible();
  // One save: the state with the round counted, and a head-copy result per word.
  await expect.poll(() => calls.filter((c) => c.rpc === 'record_result').length).toBe(3);
  expect(calls.find((c) => c.rpc === 'save_subject_state')?.args).toMatchObject({
    p_subject: 'morse',
    p_state: { words: { rounds: 1 } },
  });
  expect(calls.filter((c) => c.rpc === 'save_subject_state')).toHaveLength(1);
  for (const c of calls.filter((c) => c.rpc === 'record_result'))
    expect(c.args).toMatchObject({ p_subject: 'morse', p_skill: 'head-copy' });
});

// The unsent round must not hold up the next (#1318): what waits to be saved is left out, not awaited.
test('another round starts while the last one’s save hangs (#1318)', async ({ page }) => {
  test.setTimeout(60_000);
  await signedIn(page, [], [], { unlocked: 9, met: [...'KMURESNAP'], trials: [1] });
  await page.route('**/rest/v1/rpc/save_session_on', () => {}); // never answered
  await lineEndsSoon(page, 0.5);
  await page.goto('/signal-tower?open=words&run=short');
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

test('the callsign rush opens with a digit, and saves its score', async ({ page }) => {
  test.setTimeout(60_000);
  const calls: SubjectCall[] = [];
  const koch = 'KMURESNAPTLWI.JZ=FOY,VG5';
  await signedIn(page, [], calls, { unlocked: 24, met: [...koch], trials: [1, 2] });
  await lineEndsSoon(page, 0.5);
  await page.goto('/signal-tower?open=words&run=short');
  await pressAsItAppears(page, 'type the call', 'k');
  await page.getByRole('button', { name: 'Start the rush' }).click();

  const keysTop = () =>
    page.locator('.lesson__pad').evaluate((el) => el.getBoundingClientRect().top + scrollY);
  let first = 0;
  for (let i = 1; i <= 3; i++) {
    await expect(
      page.getByText(new RegExp(`^Call ${i} of 3 · \\d+ wpm · score \\d+ · type the call$`)),
    ).toBeVisible({
      timeout: 10_000,
    });
    await expect.soft(page.getByRole('group', { name: 'Letter keys' })).toBeVisible();
    // The keys don't move down when the first "you copied" line comes (#1413).
    if (i === 1) first = await keysTop();
    if (i === 2) {
      await expect(page.getByText(/you copied K5/)).toBeVisible();
      expect.soft(await keysTop(), 'the keys, under the first "you copied"').toBe(first);
    }
    if (i === 1) await expect(page.getByTestId('copied')).toHaveText('K');
    else await page.keyboard.press('k');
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

// The Long Copy’s “Answer it” stands where the result’s button comes on a small phone (#1412).
test.describe('the Long Copy’s “Answer it”, pressed twice (#1412)', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });

  test('by finger: the result stays to be read, saved once, and a later press goes on', async ({
    page,
  }) => {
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
    await doubleOntoResult(page, answer, done, true);
    await expect(page.getByRole('heading', { name: 'Practice your letters' })).toBeVisible();
    expect(saves).toBe(1);
  });
});

test.describe('the Codebook with every letter, on the smallest phone', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });

  test('all the keys and Answer are in view (#1374)', async ({ page }) => {
    const met = [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'];
    await signedIn(page, [], [], { unlocked: met.length, met, trials: [1, 2, 3, 4, 5] });
    await page.goto('/signal-tower?open=words');
    await page.getByRole('button', { name: 'Start a round' }).click();
    await expect(page.getByText('Word 1 of 10 · type what you heard')).toBeVisible({
      timeout: 10_000,
    });
    expect(await hiddenKeys(page, ['.words__typed', '.words__send'])).toEqual([]);

    // The rush’s keys also stay put under any result line, at any text size (#1413).
    await test.step('the rush too, with the line about the last call', async () => {
      await page.goto('/signal-tower?open=words');
      await page.getByRole('button', { name: 'Start the rush' }).click();
      const pad = page.locator('.lesson__pad');
      const key = pad.getByRole('button', { name: 'K', exact: true });
      await expect(key).toBeEnabled({ timeout: 10_000 });
      const padTop = () => pad.evaluate((el) => el.getBoundingClientRect().top + scrollY);
      // How far the keys move when the result shows this line, with or without the combo mark.
      const moved = (line: string, mark: boolean) =>
        page.evaluate(
          ([line, mark]) => {
            const top = () =>
              (document.querySelector('.lesson__pad') as Element).getBoundingClientRect().top +
              scrollY;
            const flash = document.querySelector('.words__flash') as Element;
            const live = document.querySelector('.words__row [aria-live]') as Element;
            const said = flash.textContent;
            const before = top();
            flash.textContent = line;
            if (mark) live.innerHTML = '<p class="combo-mark">Combo ×9</p>';
            const by = top() - before;
            flash.textContent = said;
            live.innerHTML = '';
            return by;
          },
          [line, mark] as const,
        );
      const textSize = async (size: string) => {
        const tag = await page.addStyleTag({
          content: `:root { font-size: ${size} !important }`,
        });
        await page.evaluate(() => document.fonts.ready);
        return tag;
      };

      // The line over the keys takes the same room while a call plays and while you type it: its two
      // endings differ in length, so the keys would move twice a call (#1413).
      const playingMoved = () =>
        page.evaluate(() => {
          const kicker = document.querySelector('.lesson__copy .lesson__kicker') as Element;
          const line = kicker.querySelector('span') ?? kicker;
          const top = () =>
            (document.querySelector('.lesson__pad') as Element).getBoundingClientRect().top +
            scrollY;
          const said = line.textContent ?? '';
          const before = top();
          line.textContent = said.replace('type the call', 'listening…');
          const by = top() - before;
          line.textContent = said;
          return by;
        });
      for (const width of [384, 390, 402]) {
        await page.setViewportSize({ width, height: 844 });
        expect.soft(await playingMoved(), `while a call plays, at ${width}`).toBe(0);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      const doubled = await textSize('225%');
      expect.soft(await playingMoved(), 'while a call plays, large text').toBe(0);
      await doubled.evaluate((el) => (el as Element).remove());
      await page.setViewportSize({ width: 320, height: 568 });

      // The first result line, at 200% text (root 225%).
      const large = await textSize('225%');
      const before = await padTop();
      await key.click();
      await page.getByRole('button', { name: 'Answer' }).click();
      await expect(page.locator('.words__flash')).toBeVisible();
      await expect(key).toBeEnabled({ timeout: 10_000 });
      expect.soft(await padTop(), 'under the first result, large text').toBe(before);

      await large.evaluate((el) => (el as Element).remove());
      // As a press on Answer leaves the page: scrolled no further than shows the button.
      await page.locator('.words__send').evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
      expect(await hiddenKeys(page, ['.words__flash', '.words__send'])).toEqual([]);

      // The widest call there is (two letters, a digit, three letters), copied wrong. A taller
      // phone: at 568 px the card gives up its own space and hides the extra line.
      for (const width of [320, 360, 390]) {
        await page.setViewportSize({ width, height: 740 });
        expect
          .soft(await moved('WW0WWW: you copied WW0WWM · slower', false), `at ${width}`)
          .toBe(0);
      }
      // Large text: the mark comes on a line of its own (five right in a row, put there by hand).
      await page.setViewportSize({ width: 320, height: 568 });
      await textSize('150%');
      expect.soft(await moved('WW0WWW ✓ faster', true), 'under the mark').toBe(0);
    });
  });
});
