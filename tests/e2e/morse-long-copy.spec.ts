import { MORSE_CHARS } from '../../src/subjects/morse/code.ts';
import { expect, lineEndsSoon, pastDoubleTap, test } from './fixtures.ts';
import { signedIn, type SubjectCall } from './fake-supabase.ts';

const ALL = MORSE_CHARS.map((c) => c.char);

test.describe('The Long Copy in the Codebook (#509)', () => {
  test('a round at 25 wpm: the line plays, three questions, a head-copy result is saved', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls, {
      unlocked: ALL.length,
      met: ALL,
      trials: [1],
      charWpm: 25,
      effWpm: 25,
      rungs: [22, 25],
    });
    // The questions and the result are what’s looked at, so the line ends soon.
    await lineEndsSoon(page, 3);
    await page.goto('/signal-tower');
    await page.getByRole('tab', { name: /^Lamp room/ }).click();
    await page
      .getByRole('button', { name: /Codebook/ })
      .first()
      .click();
    await page.getByRole('button', { name: 'Start a Long Copy' }).click();
    await expect(page.getByText(/25 wpm · listening…/)).toBeVisible();
    // Nothing of the line shows until it has ended.
    await expect(page.getByText('What did it say?')).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('fieldset')).toHaveCount(3);
    // Its buttons are in the card with the questions, not floating above and below it (#1413).
    const card = page.locator('.lesson__card').filter({ has: page.getByText('What did it say?') });
    for (const name of [/^Hear it again/, /^Leave$/])
      await expect.soft(card.getByRole('button', { name })).toHaveCount(1);
    for (const fieldset of await page.locator('fieldset').all()) {
      await expect(fieldset.getByRole('radio')).toHaveCount(4);
      await fieldset.getByRole('radio').first().check({ force: true });
    }
    await page.getByRole('button', { name: 'Answer it' }).click();
    await expect(page.getByText(/The Long Copy · 25 wpm/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Another line' })).toBeVisible();
    // Which answers were right, not a bare percentage (#1413).
    const summary = page.getByText(/^[0-3] of 3 right$/);
    await expect(summary).toBeVisible();
    const right = Number((await summary.innerText())[0]);
    const answers = page.getByRole('listitem').filter({ hasText: 'You said' });
    await expect(answers).toHaveCount(3);
    // Each question stands apart from the next (#1413).
    const [first, second] = await Promise.all([0, 1].map((i) => answers.nth(i).boundingBox()));
    expect((second?.y ?? 0) - (first?.y ?? 0) - (first?.height ?? 0)).toBeGreaterThanOrEqual(8);
    await expect(answers.filter({ hasText: '✓ Right.' })).toHaveCount(right);
    await expect(answers.filter({ hasText: '✕ It was' })).toHaveCount(3 - right);
    await expect.poll(() => calls.filter((c) => c.rpc === 'record_result').length).toBe(1);
    expect(calls.find((c) => c.rpc === 'record_result')?.args).toMatchObject({
      p_subject: 'morse',
      p_skill: 'head-copy',
      p_item: 'long-copy:25',
    });
    // A press on a main button's very top edge is not lost (#1413).
    await expect(page.getByRole('button', { name: /^Next: / })).toBeVisible();
    await pastDoubleTap(page);
    const more = page.getByRole('button', { name: 'Another line' });
    await more.scrollIntoViewIfNeeded();
    const box = await more.boundingBox();
    if (!box) throw new Error('no button');
    await page.mouse.click(box.x + box.width / 2, box.y + 0.5);
    await expect(page.getByText(/25 wpm · listening…/)).toBeVisible();
  });
});
