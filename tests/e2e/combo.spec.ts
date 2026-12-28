import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { pathWord, signedIn, type SaveSessionArgs } from './fake-supabase.ts';
import { lettersUpTo } from '../../src/subjects/arabic/letters.ts';
// The combo bonus (#570): 5 right in a row shows "Combo ×1" and pays 2 XP, in the XP shown and
// in the XP saved. Here at the echo well and the slate; what each other activity pays is a unit
// test (src/subjects/combo-pay.test.ts, arabic/combo-xp.test.ts and each activity's own).

/** The sessions sent to be saved. */
function saves(page: Page) {
  const sent: SaveSessionArgs[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_session_on')) sent.push(r.postDataJSON() as SaveSessionArgs);
  });
  return sent;
}

/**
 * With an answer's verdict up: `here` is the run's fifth right answer, which shows the mark where
 * a screen reader hears it; no other answer shows one. Soft, so the round still reaches its XP.
 */
async function mark(page: Page, here: boolean) {
  if (!here) return expect(page.getByText(/Combo ×/)).toHaveCount(0);
  await expect
    .soft(page.locator('[aria-live="polite"], [role="status"]').getByText('Combo ×1'), 'the mark')
    .toBeVisible({ timeout: 2000 });
}

/** The result's XP and the saved session's are the same number. */
async function paid(page: Page, sent: SaveSessionArgs[], region: string, xp: number) {
  await expect.poll(() => sent.length).toBe(1);
  expect.soft(sent[0]?.p_xp, 'XP saved').toBe(xp);
  await expect
    .soft(page.getByRole('region', { name: region }).getByText(`+${xp} XP`), 'XP on the result')
    .toBeVisible({ timeout: 2000 });
}

/** By the keyboard: taps this fast would be taken for a double tap's second half. */
async function press(button: Locator) {
  await expect(button).toBeEnabled();
  await button.press('Enter');
}
const next = (page: Page) => press(page.getByRole('button', { name: 'Next', exact: true }));

test('the Echo Well: a miss starts the run over, a skip doesn’t break it', async ({ page }) => {
  // Ten words that all begin with ḥ, so the first choice is always right and the second wrong.
  const rows = 'حسك حشك حسن حكم حشم حسب حسد حبل حلم حمل'.split(' ').map((arabic, i) => {
    const row = pathWord(i + 1, arabic, `word ${i + 1}`);
    return { ...row, data: { ...row.data, pronunciation: 'ɧask' } };
  });
  const sent = saves(page);
  await signedIn(page, [], [], { lesson: 2 }, rows);
  let broken = false;
  await page.route('**/storage/v1/object/sign/private-media/**', (route) =>
    broken && route.request().method() === 'GET' ? route.abort() : route.fallback(),
  );
  await page.goto('/caravanserai?open=echo');
  await page.getByRole('button', { name: 'Listen' }).click();
  const choices = page.getByRole('group', { name: 'Choices' }).getByRole('button');
  // Right, Miss, Skip. The fifth right after the miss is the eighth question.
  const round = 'RMRRSRRRRR';
  for (const [i, what] of [...round].entries()) {
    await expect(page.getByText(`Which sound? · ${i + 1} of 10`)).toBeVisible();
    if (what === 'S') {
      const skip = page.getByRole('button', { name: 'Skip it' });
      await expect(skip).toBeVisible();
      broken = false;
      await press(skip);
      continue;
    }
    await press(choices.nth(what === 'M' ? 1 : 0));
    await expect(page.getByText(what === 'M' ? /^Not quite/ : 'Right!')).toBeVisible();
    await mark(page, i === 7);
    // The next question's recording is the one that fails.
    broken = round[i + 1] === 'S';
    await next(page);
  }
  await expect(page.getByText('Round done')).toBeVisible();
  await paid(page, sent, 'The echo well', 8 + 2);
});

/** The faint guide letter's ink, as short level strokes (fractions of the pad). */
const guideStrokes = (pad: Locator) =>
  pad.evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data ?? [];
    const out: { from: number; to: number; y: number }[] = [];
    // Rows 8 px apart under a 22 px pen leave no gap.
    for (let y = 0; y < c.height; y += 8) {
      let from = -1;
      for (let x = 0; x <= c.width; x++) {
        const on = x < c.width && (d[(y * c.width + x) * 4 + 3] ?? 0) > 0;
        if (on && from < 0) from = x;
        if (!on && from >= 0) {
          out.push({ from: from / c.width, to: (x - 1) / c.width, y: y / c.height });
          from = -1;
        }
      }
    }
    return out;
  });

test('the slate: five good shapes in a row', async ({ page }) => {
  test.setTimeout(60_000);
  const met = lettersUpTo(1).map((l) => l.id);
  const sent = saves(page);
  await signedIn(page, [], [], { lesson: 1, streak: 0, met, done: false, sessions: 1 });
  await page.goto('/caravanserai?open=write');
  let strokes: Awaited<ReturnType<typeof guideStrokes>> = [];
  for (let i = 0; i < 10; i++) {
    const tracing = i % 2 === 0;
    const pad = page.getByLabel(tracing ? 'Trace the letter here' : 'Write the letter here');
    await expect(pad).toBeVisible();
    await pad.scrollIntoViewIfNeeded();
    // The guide is drawn once its font has loaded. Writing from memory reuses it.
    if (tracing) {
      await expect.poll(async () => (await guideStrokes(pad)).length).toBeGreaterThan(0);
      strokes = await guideStrokes(pad);
    }
    const at = await pad.boundingBox();
    if (!at) throw new Error('no pad');
    // Six shapes right, then a lone dot in the corner: one combo.
    const good = i < 6;
    for (const s of good ? strokes : [{ from: 0.03, to: 0.03, y: 0.03 }]) {
      await page.mouse.move(at.x + s.from * at.width, at.y + s.y * at.height);
      await page.mouse.down();
      await page.mouse.move(at.x + s.to * at.width, at.y + s.y * at.height);
      await page.mouse.up();
    }
    await page.getByRole('button', { name: 'Check' }).click();
    const verdict = page.locator('.arabic__feedback p').first();
    if (good) await expect(verdict).toHaveText('Good shape!');
    else await expect(verdict).not.toHaveText('Good shape!');
    await mark(page, i === 4);
    await next(page);
  }
  await expect(page.getByText('The slate · done')).toBeVisible();
  await paid(page, sent, 'The slate', 6 * 4 + 2);
});
