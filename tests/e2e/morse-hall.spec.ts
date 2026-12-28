import { expect, pastDoubleTap, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { MORSE_ROAD } from '../../src/subjects/morse/road.ts';

test('the hall shows where the road stands, what is next, and the journey, and keeps your speed', async ({
  page,
}) => {
  await signedIn(page, [], [], { unlocked: 6, runs: 3 });
  await page.goto('/signal-tower');
  await page.getByRole('button', { name: /^Chapter 1: / }).click();
  const quest = page.getByRole('dialog', { name: 'Chapter 1: Embers' });
  // The same count as the square, and the one thing to do now.
  await expect(
    quest.getByRole('button', { name: new RegExp(`^Step 4 of ${MORSE_ROAD.length}`) }),
  ).toBeVisible();
  // A locked station says which step opens it.
  await expect(
    page.getByText('Opens at step 11 · The Logbook’s Words').filter({ visible: true }),
  ).toBeVisible();
  // #1001: both of the road's links are 44 px to tap, on every screen now that the painted scroll
  // is gone. Measured once the panel is still: it grows as it opens.
  await quest.evaluate((el) =>
    Promise.all(
      el
        .getAnimations()
        .filter((a) => a.timeline === document.timeline)
        .map((a) => a.finished),
    ),
  );
  for (const name of [/your journey/, /^Next:/]) {
    const box = await quest.getByRole('button', { name }).boundingBox();
    expect(box?.height, String(name)).toBeGreaterThanOrEqual(44);
  }
  await expect(quest.getByRole('button', { name: /^Next:/ })).toBeVisible();
  // The journey: what's ahead by name, and each step done with its line of the tale.
  await quest.getByRole('button', { name: /your journey/ }).click();
  const journey = page.getByRole('region', { name: 'Your journey' });
  await expect(journey).toContainText(`step 4 of ${MORSE_ROAD.length}`);
  await expect(journey.getByText('The Warm Key')).toBeVisible();
  await expect(journey.getByText('and 66 more steps')).toBeVisible();
  await expect(journey.getByText('Lamp U')).toBeVisible();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '← Tower hall' }).click();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: /^Chapter 1: / }).click();
  await pastDoubleTap(page);
  // "Next" opens the step's own door.
  await quest.getByRole('button', { name: /^Next: Key your first letters/ }).click();
  await expect(page.getByText(/straight key|brass key/i).first()).toBeVisible();
  await expect(quest).toHaveCount(0);

  await test.step('the speed picked in the rank’s panel is kept', async () => {
    const dial = page.getByRole('group', { name: 'Letter speed in words per minute' });
    const openRank = () => page.getByRole('button', { name: /^Your rank:/ }).click();
    await page.goto('/signal-tower');
    await openRank();
    await expect(dial.getByRole('button')).toHaveText(['18', '20', 'Auto']);
    await expect(page.getByText('letters at 20').first()).toBeVisible();
    await dial.getByRole('button', { name: '18' }).click();
    await expect(page.getByText('letters at 18').first()).toBeVisible();
    await page.reload();
    await openRank();
    await expect(dial.getByRole('button', { name: '18' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('letters at 18').first()).toBeVisible();
  });
});
