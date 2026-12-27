import type { Page } from '@playwright/test';
import { pixels } from './contrast.ts';
import { button, diamonds, said } from './decorating.ts';
import { expect, test } from './fixtures.ts';
import { friendCard, GUIDE_SAID, signedIn } from './fake-supabase.ts';
import { STARTER } from '../../src/core/home/layout.ts';

// What the plays and reviews of the square (#1651) and the house (#1632) left (#1700).
// Written before the code.

const onPhone = () => test.info().project.name === 'phone';
const played = { unlocked: 3, met: ['K', 'M', 'U'], runs: 2 };
const friendId = (i: number) => `00000000-0000-0000-0000-0000000000f${i}`;
const eight = (names: string[]) => names.map((n, i) => friendCard(friendId(i), n));
/** 200% text, as the browser's own setting makes it: rem and em double, px don't. */
async function doubledText(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
}
const at225 = (page: Page) => page.addStyleTag({ content: ':root { font-size: 225% !important }' });
async function squareDrawn(page: Page) {
  await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
}

// ------------------------------------------------------------------ 1: “Saving…”

test('“Saving…” has no gold lines round it, on the first save and the next (#1700, 1)', async ({
  page,
}) => {
  await signedIn(page, [], [], null, [], { home: STARTER });
  const waiting: ((ok: boolean) => void)[] = [];
  await page.route('**/rest/v1/rpc/save_home', async (route) => {
    const ok = await new Promise<boolean>((done) => waiting.push(done));
    if (ok) await route.fallback();
    else await route.fulfill({ status: 500, json: { message: 'down' } });
  });
  const answer = async (ok: boolean, n: number) => {
    await expect.poll(() => waiting.length).toBeGreaterThan(n);
    waiting[n]?.(ok);
  };
  await page.goto('/house?view=corner');
  await button(page, 'Decorate').click();
  await expect(diamonds(page).first()).toBeVisible();
  /** Painted spots of the button's box that are gold, bright or dimmed. */
  const gold = async (name: string) => {
    const { data } = await pixels(button(page, name));
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [r = 0, , b = 0] = data.slice(i, i + 3);
      if (r > 95 && r - b > 75) n++;
    }
    return n;
  };
  for (const [n, ok] of [false, true].entries()) {
    // The gold button itself: so the measure does see gold.
    await expect.poll(() => gold('Done')).toBeGreaterThan(500);
    // A press of its own, not the second of a double tap.
    await page.waitForTimeout(600);
    await button(page, 'Done').click();
    await expect(button(page, 'Saving…')).toBeDisabled();
    await page.mouse.move(0, 0);
    expect.soft(await gold('Saving…'), 'gold spots round “Saving…”').toBe(0);
    await answer(ok, n);
    if (!ok) await expect(said(page, 'Couldn’t save your room')).toBeVisible();
  }
  await expect(button(page, 'Decorate')).toBeVisible();
});

// ------------------------------------------------------------- 2: “New” on the Arena

// The Arena is introduced at five steps of a road done (guide.spec.ts).
const fiveSteps = { unlocked: 6, runs: 2, recognition: { rounds: 1 }, sending: { drills: 8 } };

/** How much of the “New” on the Arena’s sign is under the top boards, in px. */
const newHidden = (page: Page) =>
  page.evaluate(() => {
    const top = Math.max(
      ...[...document.querySelectorAll('.lobby__top .hud > *')].map(
        (e) => e.getBoundingClientRect().bottom,
      ),
    );
    const mark = document.querySelector('.city__plaque--arena .city__new') as Element;
    return Math.max(0, Math.round(top - mark.getBoundingClientRect().top));
  });

for (const [width, height] of [
  [320, 568],
  [360, 640],
  [375, 667],
] as const) {
  test(`at ${width}x${height}, 200% text, the Arena’s “New” is whole while Nour speaks of it (#1700, 2)`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'an upright phone');
    await page.setViewportSize({ width, height });
    await signedIn(page, [], [], fiveSteps, [], {
      guideSeen: GUIDE_SAID.filter((s) => s !== 'intro:arena'),
      gold: 0,
      fellowship: { friends: eight(['Basma']) },
    });
    await page.goto('/');
    await at225(page);
    const mark = page.locator('.city__plaque--arena .city__new');
    const whole = async () => {
      await squareDrawn(page);
      await expect(page.getByText(/^Up at the Arena/)).toBeVisible();
      await expect(mark).toBeVisible();
      await expect.poll(() => newHidden(page), 'px of “New” under the top boards').toBe(0);
    };
    await whole();
    // Away and back, the introduction not yet taken: the same.
    await page
      .getByRole('navigation', { name: 'Places' })
      .getByRole('link', { name: /^Quests/ })
      .click();
    await page.getByRole('link', { name: '← Back to the square' }).click();
    await whole();
    // Into the Arena and back: introduced, no mark.
    await page.getByRole('link', { name: 'The Arena, new' }).click();
    await expect(page).toHaveURL(/\/arena$/);
    await page.getByRole('link', { name: '← Back to the square' }).click();
    await squareDrawn(page);
    await expect(mark).toHaveCount(0);
  });
}

// ------------------------------------------------------------- 4: the monthly check

/** To the Signal Tower’s “show it”, with the request for its words never answered. */
async function stuckAtShowIt(page: Page) {
  await page.clock.install();
  await signedIn(page, [], [], played, [], { milestone: { checks: [], saved: [] } });
  await page.goto('/house#ledger');
  const check = page.getByRole('region', { name: 'The milestone check' });
  const answer = async () => {
    await check.getByRole('button', { name: 'Take the check' }).click();
    await expect(check.getByText('Signal Tower: can you?')).toBeVisible();
    await expect(check.locator('fieldset')).toHaveCount(6);
    for (const fieldset of await check.locator('fieldset').all()) {
      await fieldset.getByRole('radio', { name: 'With help' }).check({ force: true });
    }
  };
  await answer();
  const held: ((ok: boolean) => Promise<void>)[] = [];
  let down = true;
  await page.route('**/rest/v1/subject_progress*', (route) =>
    down
      ? void held.push((ok) =>
          ok ? route.fallback() : route.fulfill({ status: 500, json: { message: 'down' } }),
        )
      : route.fallback(),
  );
  await check.getByRole('button', { name: 'Next: show it' }).click();
  await expect(check.getByText('Tuning the radio…')).toBeVisible();
  await expect.poll(() => held.length).toBeGreaterThan(0);
  // LATE_AFTER_MS (src/core/ui/PlaceWait.tsx) and a little.
  await page.clock.fastForward(11_000);
  return {
    check,
    answer,
    /** The held requests fail at last. */
    lateFailure: async () => {
      for (const release of held.splice(0)) await release(false);
    },
    back: () => {
      down = false;
    },
    lateAnswer: async () => {
      down = false;
      for (const release of held.splice(0)) await release(true);
    },
  };
}

test('monthly check: words that never come are said late, and it can be left (#1700, 4)', async ({
  page,
}) => {
  const { check, lateAnswer } = await stuckAtShowIt(page);
  await expect(check.getByText(/taking longer|no answer|connection/i)).toBeVisible();
  await expect(check.getByRole('button', { name: /try again|reload/i })).toBeVisible();
  await check.getByRole('button', { name: /^(Leave|Go on)$/ }).click();
  await expect(check.getByText('Caravanserai: can you?')).toBeVisible();
  // The Tower’s words arrive after all: the player stays where they went.
  await lateAnswer();
  await page.clock.runFor(2000);
  await expect(check.getByText('Caravanserai: can you?')).toBeVisible();
  await expect(check.getByText(/The Long Copy/)).toHaveCount(0);
});

test('monthly check: words that never come can be asked for again (#1700, 4)', async ({ page }) => {
  const { check, answer, back } = await stuckAtShowIt(page);
  const again = check.getByRole('button', { name: /try again|reload/i });
  await expect(again).toBeVisible();
  back();
  await again.click();
  // In place, or by a reload, which starts the check over.
  const line = check.getByText(/The Long Copy/);
  const start = check.getByRole('button', { name: 'Take the check' });
  await expect(line.or(start)).toBeVisible();
  if (await start.isVisible()) {
    await answer();
    await check.getByRole('button', { name: 'Next: show it' }).click();
  }
  await expect(line).toBeVisible();
});

test('monthly check: words that fail after it was left change nothing (#1700, 4)', async ({
  page,
}) => {
  const { check, lateFailure } = await stuckAtShowIt(page);
  await check.getByRole('button', { name: 'Leave' }).click();
  await expect(check.getByText('Caravanserai: can you?')).toBeVisible();
  await lateFailure();
  await page.clock.runFor(2000);
  await expect(check.getByText('Caravanserai: can you?')).toBeVisible();
  // Nor is the guild they left called unloadable at the end.
  for (const fieldset of await check.locator('fieldset').all()) {
    await fieldset.getByRole('radio', { name: 'With help' }).check({ force: true });
  }
  await check.getByRole('button', { name: 'Next: show it' }).click();
  await check.getByRole('button', { name: 'Leave' }).click({ timeout: 15_000 });
  await expect(check.getByText(/Finished/)).toBeVisible();
  await expect(check.getByText(/Left early/)).toContainText('Signal Tower');
  await expect(check.getByText(/Couldn’t load/)).toHaveCount(0);
});

test('monthly check: the Caravanserai’s words that never come can be left too (#1700, 4)', async ({
  page,
}) => {
  const { check, lateAnswer } = await stuckAtShowIt(page);
  await check.getByRole('button', { name: 'Leave' }).click();
  await expect(check.getByText('Caravanserai: can you?')).toBeVisible();
  for (const fieldset of await check.locator('fieldset').all()) {
    await fieldset.getByRole('radio', { name: 'With help' }).check({ force: true });
  }
  await check.getByRole('button', { name: 'Next: show it' }).click();
  await expect(check.getByText('Setting out the words…')).toBeVisible();
  await page.clock.fastForward(11_000);
  await expect(check.getByText(/taking longer/)).toBeVisible();
  await expect(check.getByRole('button', { name: 'Try again' })).toBeVisible();
  await check.getByRole('button', { name: 'Leave' }).click();
  await expect(check.getByText(/Left early/)).toContainText('Caravanserai');
  await lateAnswer();
  await expect(check.getByText(/Finished/)).toBeVisible();
});

// ------------------------------------------------------------- 7: the Arena’s left side

test('at 1280x800 the left side of the Arena’s drawing opens the Arena (#1700, 7)', async ({
  page,
}) => {
  test.skip(onPhone(), 'a computer’s size');
  await page.setViewportSize({ width: 1280, height: 800 });
  await signedIn(page);
  await page.goto('/');
  await squareDrawn(page);
  const stage = await page.locator('.city__stage').boundingBox();
  if (!stage) throw new Error('no stage');
  const k = stage.width / 1920;
  // Points of the drawn wall and its rim, in the picture's own measure.
  for (const [sx, sy] of [
    [-43, 382],
    [-24, 270],
  ] as const) {
    const [x, y] = [stage.x + sx * k, stage.y + sy * k];
    await expect
      .poll(() =>
        page.evaluate(
          ([x, y]) => !!document.elementFromPoint(x, y)?.closest('.city__place--arena'),
          [x, y] as const,
        ),
      )
      .toBe(true);
    await page.mouse.click(x, y);
    await expect(page).toHaveURL(/\/arena$/);
    await page.getByRole('link', { name: '← Back to the square' }).click();
    await squareDrawn(page);
  }
});

// ------------------------------------------------------- 9: Nour’s cards on a small phone

/** The words scrolled to their end: their last line is still theirs, under no button. */
const lastLineRead = (page: Page, words: string) =>
  page.locator(words).evaluate((el) => {
    el.scrollIntoView({ block: 'end' });
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = [...range.getClientRects()].at(-1) as DOMRect;
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  });

test('at 320x568, 200% text, “Show me around” shows whole over the records warning (#1700, 9)', async ({
  page,
}) => {
  test.skip(!onPhone(), 'a small phone');
  await page.setViewportSize({ width: 320, height: 568 });
  await doubledText(page);
  await signedIn(page, [], [], played, [], {
    guideSeen: GUIDE_SAID.filter((s) => s !== 'welcome'),
  });
  await page.route('**/rest/v1/subject_progress*', (r) =>
    r.fulfill({ status: 500, json: { message: 'down' } }),
  );
  await page.goto('/');
  await expect(
    page.getByText('Your records couldn’t be read. Check your connection.'),
  ).toBeVisible();
  const card = page.getByRole('region', { name: 'Nour, the lamplighter' });
  const on = card.getByRole('button', { name: 'Show me around' });
  await expect(on).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(on).toBeInViewport({ ratio: 0.99 });
  expect(await lastLineRead(page, '.guide [role="status"]')).toBe(true);
  await on.click();
  await expect(card.getByRole('status')).toHaveText('This line always says what to do next.');
});

for (const [id, path] of [
  ['board', '/notice-board'],
  ['market', '/market'],
] as const) {
  test(`at 320x568, 200% text, “Got it” shows whole on the first visit to ${path} (#1700, 9)`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'a small phone');
    await page.setViewportSize({ width: 320, height: 568 });
    await doubledText(page);
    await signedIn(page, [], [], played, [], {
      guideSeen: GUIDE_SAID.filter((s) => s !== `card:${id}`),
    });
    await page.goto(path);
    const got = page.getByRole('button', { name: 'Got it' });
    await expect(got).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(got).toBeInViewport({ ratio: 0.99 });
    expect(await lastLineRead(page, '.first-visit__text')).toBe(true);
    await got.click();
    await expect(page.locator('.first-visit')).toHaveCount(0);
  });
}
