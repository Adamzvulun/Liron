import { expect, test } from './fixtures.ts';
import { listenForMorse, signedIn } from './fake-supabase.ts';
import { MORSE_ROAD } from '../../src/subjects/morse/road.ts';

test.describe('the Signal Tower hall (#33, #34)', () => {
  test('a new player sees chapter I, two lit lamps and the first lesson', async ({ page }) => {
    await signedIn(page, []);
    await page.goto('/signal-tower');
    await expect(page.getByRole('heading', { name: 'Chapter 1: Embers' })).toBeVisible();
    await expect(page.getByRole('img', { name: /2 of 8 lamps lit/ })).toBeVisible();
    await expect(page.getByText('Initiate', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Hear K and M/ }).click();
    await expect(page.getByRole('heading', { name: 'Hear K and M' })).toBeVisible();
    await page.getByRole('button', { name: '← Tower hall' }).click();
    await expect(page.getByRole('heading', { name: 'Chapter 1: Embers' })).toBeVisible();
  });

  test('with every lamp lit, the Gatekeeper holds the gate', async ({ page }) => {
    await signedIn(page, [], [], { unlocked: 8, met: [...'KMURESNA'] });
    await page.goto('/signal-tower');
    await expect(page.getByRole('img', { name: /8 of 8 lamps lit/ })).toBeVisible();
    await page.getByRole('button', { name: /Face The Gatekeeper/ }).click();
    await expect(page.getByRole('heading', { name: 'The Gatekeeper' })).toBeVisible();
    await expect(page.getByText('50 characters · 90% to pass · +50 XP')).toBeVisible();
    await page.getByRole('button', { name: 'Face the trial' }).click();
    await expect(page.getByText(/Listening/)).toBeVisible();
  });

  test('the scroll on the wall holds each chapter whole, however long (review, 2026-11-15)', async ({
    page,
  }) => {
    test.skip(test.info().project.name === 'phone', 'a phone shows the story as a card');
    const koch = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
    for (const state of [
      { unlocked: 2, met: [...'KM'] },
      // The first trial's whole text under the last lamp's beat.
      { unlocked: 8, met: [...'KMURESNA'] },
      // The last chapter's outro, the longest story of all.
      { unlocked: 41, met: [...koch], trials: [1, 2, 3, 4, 5] },
    ]) {
      await signedIn(page, [], [], state);
      await page.goto('/signal-tower');
      const scroll = page.getByRole('region', { name: 'Main questline' });
      await expect(scroll.getByRole('heading', { name: /^Chapter \d+:/ })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect
        .poll(() => scroll.evaluate((el) => el.scrollHeight - el.clientHeight))
        .toBeLessThanOrEqual(1);
    }
  });

  test('while the Gatekeeper holds the gate, the lesson says runs are practice (review, 2026-11-15)', async ({
    page,
  }) => {
    await signedIn(page, [], [], { unlocked: 8, met: [...'KMURESNA'], recent: [0.95] });
    await page.goto('/signal-tower?open=koch');
    await expect(page.getByRole('heading', { name: 'Practice your letters' })).toBeVisible();
    await expect(page.getByText('The Gatekeeper')).toBeVisible();
    await expect(page.getByText('1 of 2 runs done')).toHaveCount(0);
  });

  test('the last chapter has nine lamps, and its trial relights the beacon', async ({ page }) => {
    const koch = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
    await signedIn(page, [], [], { unlocked: 41, met: [...koch], trials: [1, 2, 3, 4] });
    await page.goto('/signal-tower');
    await expect(page.getByRole('heading', { name: 'Chapter 5: The Beacon Speaks' })).toBeVisible();
    await expect(page.getByRole('img', { name: /9 of 9 lamps lit/ })).toBeVisible();
    await page.getByRole('button', { name: /Face The Beacon’s Answer/ }).click();
    await expect(page.getByText('50 characters · 90% to pass · +150 XP')).toBeVisible();
  });

  test('after the last trial, the scroll tells how the beacon was relit', async ({ page }) => {
    const koch = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
    await signedIn(page, [], [], { unlocked: 41, met: [...koch], trials: [1, 2, 3, 4, 5] });
    await page.goto('/signal-tower');
    await expect(page.getByText(/The beacon blazes/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Face The Beacon’s Answer/ })).toHaveCount(0);
  });
});

test('if the server refuses the day-end filter, the lesson still loads what is due now (review, 2026-11-15)', async ({
  page,
}) => {
  await signedIn(page, []);
  const asked: string[] = [];
  await page.route('**/rest/v1/review_cards**', (route) => {
    const url = new URL(route.request().url());
    asked.push(url.search);
    return url.searchParams.has('or')
      ? route.fulfill({ status: 400, json: { message: 'bad filter' } })
      : route.fallback();
  });
  await page.goto('/signal-tower?open=koch');
  await expect(page.getByRole('heading', { name: 'Hear K and M' })).toBeVisible();
  expect(asked.some((q) => q.includes('or=') && q.includes('state.eq.2'))).toBe(true);
  expect(asked.some((q) => q.includes('due=lte.'))).toBe(true);
});

test('in a short window the halls show their first card under the painting (review, 2026-11-15)', async ({
  page,
}) => {
  // A phone held sideways, or a laptop at 200%: the writing moves into cards below the
  // painting, and the first of them must start on the screen, not one scroll away.
  test.skip(test.info().project.name === 'phone', 'the window size is set here; one run is enough');
  await page.setViewportSize({ width: 915, height: 412 });
  await signedIn(page);
  for (const [path, name] of [
    ['/signal-tower', 'Main questline'],
    ['/caravanserai', 'Main questline'],
  ] as const) {
    await page.goto(path);
    const card = page.getByRole('region', { name });
    await expect(card).toBeAttached();
    const top = (await card.boundingBox())?.y ?? Infinity;
    expect(top, path).toBeLessThan(412 - 40);
  }
});

test('the hall shows where the road stands, what is next, and the road so far', async ({
  page,
}) => {
  await signedIn(page, [], [], { unlocked: 6, runs: 3 });
  await page.goto('/signal-tower');
  const quest = page.getByRole('region', { name: 'Main questline' });
  // The same count as the square, and the one thing to do now.
  await expect(
    quest.getByRole('button', { name: new RegExp(`^Step 4 of ${MORSE_ROAD.length}`) }),
  ).toBeVisible();
  // A locked station says which step opens it.
  await expect(
    page.getByText('Opens at step 11 · The Logbook’s Words').filter({ visible: true }),
  ).toBeVisible();
  // #1001: both of the road's links are 44 px to tap.
  // Measured on the phone: on a computer the card is drawn to the painting's scale.
  if (test.info().project.name === 'phone') {
    for (const link of await quest.getByRole('button', { name: /the road so far|^Next:/ }).all()) {
      expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
  } else {
    // The painted scroll has a set room, and 44 px pushed its last line off it.
    await expect(quest.getByRole('button', { name: /the road so far/ })).toHaveCSS(
      'min-height',
      '24px',
    );
  }
  await expect(quest.getByRole('button', { name: /^Next:/ })).toBeVisible();
  // The road so far: what's ahead by name, and every step walked with its line of the tale.
  await quest.getByRole('button', { name: /the road so far/ }).click();
  const book = page.getByRole('dialog', { name: 'The Silent Beacon: the road so far' });
  await expect(
    book.getByText(`5 of ${MORSE_ROAD.length} steps walked · chapter 1 of 10: Embers`),
  ).toBeVisible();
  await expect(book.getByText('The Warm Key')).toBeVisible();
  await expect(book.getByText('and 67 more')).toBeVisible();
  await expect(book.getByText('Lamp U')).toBeVisible();
  await expect(book.getByRole('button', { name: 'Close' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(book).toHaveCount(0);
  // "Next" opens the step's own door.
  await quest.getByRole('button', { name: /^Next: Key your first letters/ }).click();
  await expect(page.getByText(/straight key|brass key/i).first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Main questline' })).toHaveCount(0);
});

test('with every lamp lit, the Koch Run keeps the ear and promises no lamp (review, 2026-11-19)', async ({
  page,
}) => {
  const koch = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
  await signedIn(page, [], [], {
    unlocked: 41,
    met: [...koch],
    trials: [1, 2, 3, 4, 5],
    recent: [0.95, 0.95, 0.95],
  });
  await page.goto('/signal-tower?open=koch');
  await expect(page.getByRole('heading', { name: 'Keep your ear sharp' })).toBeVisible();
  await expect(page.getByText(/Every lamp in the tower is lit/)).toBeVisible();
  await expect(page.getByText(/light the next lamp|runs done/)).toHaveCount(0);
});

test('on a phone, a keyboard can pan the halls’ paintings (review, 2026-11-19)', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'phone', 'the painting pans only on a narrow screen');
  await signedIn(page);
  for (const [path, name] of [
    ['/signal-tower', 'The signal tower, scroll sideways'],
    ['/caravanserai', 'The caravanserai, scroll sideways'],
  ] as const) {
    await page.goto(path);
    const view = page.getByRole('region', { name });
    await view.focus();
    const before = await view.evaluate((v) => v.scrollLeft);
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => view.evaluate((v) => v.scrollLeft)).toBeGreaterThan(before);
  }
});

test.describe('your speed, the dial in the Signal Tower (Phase 12.1)', () => {
  const dial = (page: import('@playwright/test').Page) =>
    page.getByRole('group', { name: 'Letter speed in words per minute' });

  test('an old save plays at 20, the dial offers 18 and 20 and keeps a pick', async ({ page }) => {
    await signedIn(page, [], [], { unlocked: 5, met: [...'KMUR'] });
    await page.goto('/signal-tower');
    await expect(dial(page).getByRole('button')).toHaveText(['18', '20', 'Auto']);
    await expect(page.getByText('letters at 20').first()).toBeVisible();
    await dial(page).getByRole('button', { name: '18' }).click();
    await expect(page.getByText('letters at 18').first()).toBeVisible();
    await page.reload();
    await expect(dial(page).getByRole('button', { name: '18' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByText('letters at 18').first()).toBeVisible();
  });

  test('a manual 20 holds when a rung is open; Auto takes the rung, and the round plays at it', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await listenForMorse(page);
    await signedIn(page, [], [], {
      unlocked: 5,
      met: [...'KMUR'],
      rungs: [22, 25, 28, 30],
      charWpm: 30,
      override: 20,
    });
    await page.goto('/signal-tower?run=short');
    await expect(dial(page).getByRole('button')).toHaveText([
      '18',
      '20',
      '22',
      '25',
      '28',
      '30',
      'Auto',
    ]);
    await expect(page.getByText('letters at 20').first()).toBeVisible();
    await dial(page).getByRole('button', { name: 'Auto' }).click();
    await expect(page.getByText('letters at 30').first()).toBeVisible();
    await page.getByRole('button', { name: /Instant Recognition/ }).click();
    await page.getByRole('button', { name: 'Start round' }).click();
    await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
    // A dah at 30 wpm is 0.12 s; at 20 it would be 0.18 s.
    const tones = await page.evaluate(() =>
      (window as unknown as { __keys: { ups: number[]; downs: number[] }[] }).__keys.flatMap((k) =>
        k.ups.map((up, i) => (k.downs[i] ?? up) - up),
      ),
    );
    expect(tones.length).toBeGreaterThan(0);
    expect(Math.max(...tones)).toBeLessThan(0.15);
  });

  test('a pick that can’t be saved says so and the dial goes back', async ({ page }) => {
    await signedIn(page, [], [], { unlocked: 5, met: [...'KMUR'] });
    await page.route('**/rest/v1/rpc/save_subject_state', (route) =>
      route.fulfill({ status: 500, json: { message: 'offline' } }),
    );
    await page.goto('/signal-tower');
    await dial(page).getByRole('button', { name: '18' }).click();
    await expect(page.getByText('Your speed couldn’t be saved.', { exact: false })).toBeVisible();
    await expect(dial(page).getByRole('button', { name: '18' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(dial(page).getByRole('button', { name: 'Auto' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
