import type { Locator, Page } from '@playwright/test';
import { pixels } from './contrast.ts';
import { button, diamonds, lift, said, stands, steppedBack, tapCell } from './decorating.ts';
import { cantKeep } from './cant-keep.ts';
import { expect, expectCrash, lineEndsSoon, pastDoubleTap, test } from './fixtures.ts';
import { deckWord, friendCard, GUIDE_SAID, signedIn } from './fake-supabase.ts';
import corePack from '../../content/arabic/core-words.json' with { type: 'json' };
import { arabicSeed } from '../../src/subjects/arabic/road.ts';
import { STARTER, type Layout } from '../../src/core/home/layout.ts';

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
  // The words go unpainted: subpixel smoothing (GitHub’s Linux) gives their edges gold fringes.
  await page.addStyleTag({ content: '.deco__side .btn { color: transparent !important }' });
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

for (const [width, height, font] of [
  [320, 568, 32],
  [320, 568, 36],
  [280, 653, 32],
] as const) {
  test(`at ${width}x${height}, ${font}px text, Nour’s “Skip” and “Show me around” can each be had whole in the card (#1700, 9)`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'a small phone');
    await page.setViewportSize({ width, height });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: font } });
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
    await expect(card.getByRole('button')).toHaveCount(2);
    await page.evaluate(() => document.fonts.ready);
    /** How far each button reaches past the card or the window, on any side, in px. */
    const past = () =>
      card.evaluate((c) => {
        const o = c.getBoundingClientRect();
        return [...c.querySelectorAll('button')].map((b) => {
          const r = b.getBoundingClientRect();
          const left = Math.max(o.left, 0) - r.left;
          const right = r.right - Math.min(o.right, innerWidth);
          const top = Math.max(o.top, 0) - r.top;
          const bottom = r.bottom - Math.min(o.bottom, innerHeight);
          const worst = Math.max(0, Math.round(Math.max(left, right, top, bottom)));
          return `${b.textContent}: ${worst}`;
        });
      });
    // Where the card has room they are held in sight as it opens; where not, a scroll reaches them.
    if (font === 36) {
      for (const [i, name] of ['Skip', 'Show me around'].entries()) {
        await card.getByRole('button', { name }).scrollIntoViewIfNeeded();
        await expect.poll(async () => (await past())[i]).toBe(`${name}: 0`);
      }
    } else await expect.poll(past).toEqual(['Skip: 0', 'Show me around: 0']);
  });
}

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

// ------------------------------------------------- 9: and the words can still be read

/** The numbers of the words’ lines that no scroll of their card brings wholly into the clear. */
const unreadable = (page: Page, card: string, words: string) =>
  page.evaluate(
    ([card, words]) => {
      const box = document.querySelector(card) as HTMLElement;
      const text = document.querySelector(words) as HTMLElement;
      const range = document.createRange();
      range.selectNodeContents(text);
      const left = new Set(
        range.getClientRects().length ? [...range.getClientRects()].keys() : [-1],
      );
      const at = box.scrollTop;
      for (let y = 0; y <= box.scrollHeight - box.clientHeight + 3; y += 3) {
        box.scrollTop = y;
        [...range.getClientRects()].forEach((r, i) => {
          const clear = [r.left + 2, r.left + r.width / 2, r.right - 2].every((x) =>
            [r.top + 2, r.bottom - 2].every((y) => text.contains(document.elementFromPoint(x, y))),
          );
          if (clear) left.delete(i);
        });
      }
      box.scrollTop = at;
      return [...left];
    },
    [card, words] as const,
  );

/** The card’s height over its held foot, or all of it where none is held, in lines of words. */
const linesAbove = (page: Page, card: string, words: string) =>
  page.evaluate(
    ([card, words]) => {
      const box = document.querySelector(card) as HTMLElement;
      const top = box.getBoundingClientRect().top + box.clientTop;
      const held = [...box.querySelectorAll('.guide__buttons, .first-visit__foot')].find(
        (e) => getComputedStyle(e).position === 'sticky',
      );
      const room = held ? held.getBoundingClientRect().top - top : box.clientHeight;
      return (
        room / parseFloat(getComputedStyle(document.querySelector(words) as Element).lineHeight)
      );
    },
    [card, words] as const,
  );

for (const [width, height, font] of [
  [320, 568, 32],
  [320, 568, 36],
  [640, 360, 32],
  // Lower still: Nour’s buttons lie after the words. “Got it” is still held, but not at 568x320.
  [320, 500, 36],
  [568, 320, 32],
] as const) {
  for (const [id, path, card, words, on] of [
    ['welcome', '/', '.guide', '.guide [role="status"]', 'Show me around'],
    ['card:board', '/notice-board', '.first-visit', '.first-visit__text', 'Got it'],
  ] as const) {
    test(`at ${width}x${height}, ${font}px text, every line of the ${id} card can be read, and “${on}” reached (#1700, 9)`, async ({
      page,
    }) => {
      test.skip(!onPhone(), 'a small phone');
      await page.setViewportSize({ width, height });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: font } });
      await signedIn(page, [], [], played, [], { guideSeen: GUIDE_SAID.filter((s) => s !== id) });
      // The records warning, which leaves Nour’s card the least room.
      if (id === 'welcome')
        await page.route('**/rest/v1/subject_progress*', (r) =>
          r.fulfill({ status: 500, json: { message: 'down' } }),
        );
      await page.goto(path);
      if (id === 'welcome')
        await expect(
          page.getByText('Your records couldn’t be read. Check your connection.'),
        ).toBeVisible();
      const button = page.getByRole('button', { name: on });
      await expect(button).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect.poll(() => unreadable(page, card, words)).toEqual([]);
      // What is held at the card’s foot, if anything, leaves two lines of words to read.
      await expect.poll(() => linesAbove(page, card, words), 'lines of room').toBeGreaterThan(1.95);
      await button.scrollIntoViewIfNeeded();
      await expect(button).toBeInViewport({ ratio: 0.99 });
      await button.click();
      if (id !== 'welcome') await expect(page.locator(card)).toHaveCount(0);
    });
  }
}

// ------------------------------------------------- 4: the step the player is on, and one tap

/** Nothing lies over its first line, the floating way back included. */
const uncovered = (at: Locator) =>
  expect
    .poll(() =>
      at.evaluate((h) => {
        const range = document.createRange();
        range.selectNodeContents(h);
        const r = range.getClientRects()[0] as DOMRect;
        return [r.left + 4, r.left + r.width / 2].every((x) =>
          [r.top + 2, r.bottom - 2].every((y) => h.contains(document.elementFromPoint(x, y))),
        );
      }),
    )
    .toBe(true);

test('monthly check: each step is in sight, its heading focused (#1700, 4)', async ({ page }) => {
  if (onPhone()) await page.setViewportSize({ width: 375, height: 812 });
  const { check } = await stuckAtShowIt(page);
  const step = (name: string) => check.getByRole('heading', { name });
  await expect(step('Signal Tower: show it')).toBeFocused();
  await uncovered(step('Signal Tower: show it'));
  for (const seen of [
    step('Signal Tower: show it'),
    check.getByText('Tuning the radio…'),
    check.getByRole('button', { name: 'Try again' }),
    check.getByRole('button', { name: 'Leave' }),
  ])
    await expect(seen).toBeInViewport({ ratio: 0.99 });
  await check.getByRole('button', { name: 'Leave' }).press('Enter');
  await expect(step('Caravanserai: can you?')).toBeFocused();
  await expect(step('Caravanserai: can you?')).toBeInViewport({ ratio: 0.99 });
  await uncovered(step('Caravanserai: can you?'));
});

/** Taps `leave`, then taps the same spot again with `under` brought there, as a double tap would. */
async function doubleTap(page: Page, leave: Locator, under: Locator) {
  await leave.scrollIntoViewIfNeeded();
  const box = (await leave.boundingBox()) as NonNullable<
    Awaited<ReturnType<Locator['boundingBox']>>
  >;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.click(x, y);
  await under.evaluate(
    (el, [x, y]) => {
      // Fixed where the finger is, so that it is under the second tap whatever the layout.
      Object.assign((el as HTMLElement).style, {
        position: 'fixed',
        left: `${x - 10}px`,
        top: `${y - 10}px`,
        zIndex: '99',
      });
    },
    [x, y] as const,
  );
  await page.mouse.click(x, y);
}

test('monthly check: a double tap on “Leave” answers nothing of the next guild (#1700, 4)', async ({
  page,
}) => {
  const { check, lateAnswer } = await stuckAtShowIt(page);
  await lateAnswer();
  await expect(check.getByText(/The Long Copy/)).toBeVisible();
  const radio = check.locator('fieldset').first().locator('label').last();
  await doubleTap(page, check.getByRole('button', { name: 'Leave' }), radio);
  await expect(check.getByText('Caravanserai: can you?')).toBeVisible();
  await expect(check.locator('input:checked')).toHaveCount(0);
});

test('monthly check: nor does it take the check again after the last guild (#1700, 4)', async ({
  page,
}) => {
  const { check } = await stuckAtShowIt(page);
  await check.getByRole('button', { name: 'Leave' }).click();
  await expect(check.locator('fieldset')).toHaveCount(6);
  await expect(check.getByText('Caravanserai: can you?')).toBeVisible();
  for (const fieldset of await check.locator('fieldset').all()) {
    await fieldset.getByRole('radio', { name: 'With help' }).check({ force: true });
  }
  await check.getByRole('button', { name: 'Next: show it' }).click();
  await expect(check.getByText('Setting out the words…')).toBeVisible();
  await page.clock.fastForward(11_000);
  const again = check.getByRole('button', { name: 'Take it again' });
  await doubleTap(page, check.getByRole('button', { name: 'Leave' }), again);
  await expect(check.getByText(/^Finished/)).toBeVisible();
  await expect(again).toBeVisible();
});

// ------------------------------------------------- 9: nothing shows under the held “Got it”

for (const [width, height, font] of [
  [320, 568, 32],
  [640, 360, 32],
  [320, 568, 36],
] as const) {
  for (const [id, path] of [
    ['board', '/notice-board'],
    ['market', '/market'],
  ] as const) {
    test(`at ${width}x${height}, ${font}px text, no cut letters show under “Got it” on the ${id} card (#1700, 9)`, async ({
      page,
    }) => {
      test.skip(!onPhone(), 'a small phone');
      await page.setViewportSize({ width, height });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: font } });
      await signedIn(page, [], [], played, [], {
        guideSeen: GUIDE_SAID.filter((s) => s !== `card:${id}`),
      });
      await page.goto(path);
      const card = page.locator('.first-visit');
      await expect(card.getByRole('button', { name: 'Got it' })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      // A line of the words half under the foot, at the card’s very edge, and a small scroll: each
      // time the strip below the button, down to that edge, is looked at.
      for (const at of ['foot', 'edge', 20] as const) {
        const strip = await card.evaluate((c, at) => {
          const got = () => (c.querySelector('button') as HTMLElement).getBoundingClientRect();
          const inner = () =>
            c.getBoundingClientRect().bottom - parseFloat(getComputedStyle(c).borderBottomWidth);
          const range = document.createRange();
          range.selectNodeContents(c.querySelector('.first-visit__text') as HTMLElement);
          const lines = [...range.getClientRects()];
          const last = lines[lines.length - 1] as DOMRect;
          if (at === 20) c.scrollTop = at;
          else
            c.scrollTop +=
              (last.top + last.bottom) / 2 - (at === 'foot' ? got().bottom + 3 : inner());
          const y = got().bottom + 1;
          // A px past the edge: rounding leaves the sliver on it.
          return { x: last.left, y, width: last.width, height: inner() - y + 1 };
        }, at);
        expect(strip.height).toBeGreaterThan(2);
        const { data } = await pixels(card, strip);
        // Cream letters on the dark board.
        expect(
          data.filter((v, i) => i % 4 === 1 && v > 90),
          `scrolled for the ${at}`,
        ).toEqual([]);
      }
    });
  }
}

// ------------------------------------------------- 9: Nour’s later steps at large text

for (const font of [32, 36]) {
  test(`at 320x568, ${font}px text, “Next” and the words stay in Nour’s card (#1700, 9)`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'a small phone');
    await page.setViewportSize({ width: 320, height: 568 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: font } });
    await signedIn(page, [], [], played, [], {
      guideSeen: GUIDE_SAID.filter((s) => s !== 'welcome'),
    });
    await page.goto('/');
    const card = page.locator('.guide');
    await card.getByRole('button', { name: 'Show me around' }).click();
    /** How far the buttons and the words reach past the card or the window, in px. */
    const past = () =>
      card.evaluate((c) => {
        const o = c.getBoundingClientRect();
        return [...c.querySelectorAll('button, .guide__text')].reduce((most, e) => {
          const r = e.getBoundingClientRect();
          const right = Math.min(o.right, innerWidth);
          return Math.max(most, Math.round(r.right - right), Math.round(o.left - r.left));
        }, c.scrollWidth - c.clientWidth);
      });
    for (const step of [2, 3]) {
      // The card holds presses for a moment after each.
      await page.waitForTimeout(600);
      await expect.poll(past, `step ${step}`).toBeLessThanOrEqual(0);
      const next = card.getByRole('button').last();
      await next.scrollIntoViewIfNeeded();
      await expect(next).toBeInViewport({ ratio: 0.99 });
      await next.click();
    }
  });
}

test('monthly check: at 200% text the end is in sight under the way back (#1700, 4)', async ({
  page,
}) => {
  test.skip(!onPhone(), 'a small phone');
  await page.setViewportSize({ width: 320, height: 568 });
  await doubledText(page);
  const { check } = await stuckAtShowIt(page);
  await check.getByRole('button', { name: 'Leave' }).click();
  await expect(check.getByText('Caravanserai: can you?')).toBeVisible();
  await expect(check.locator('fieldset')).toHaveCount(6);
  for (const fieldset of await check.locator('fieldset').all()) {
    await fieldset.getByRole('radio', { name: 'With help' }).check({ force: true });
  }
  await check.getByRole('button', { name: 'Next: show it' }).click();
  await expect(check.getByText('Setting out the words…')).toBeVisible();
  await page.clock.fastForward(11_000);
  await check.getByRole('button', { name: 'Leave' }).click();
  const end = check.getByText(/^Finished/);
  await expect(end).toBeFocused();
  await expect(end).toBeInViewport({ ratio: 0.99 });
  await uncovered(end);
});

test('monthly check: a double tap on “Next: show it” leaves nothing (#1700, 4)', async ({
  page,
}) => {
  await signedIn(page, [], [], played, [], { milestone: { checks: [], saved: [] } });
  await page.goto('/house#ledger');
  const check = page.getByRole('region', { name: 'The milestone check' });
  await check.getByRole('button', { name: 'Take the check' }).click();
  await expect(check.locator('fieldset')).toHaveCount(6);
  for (const fieldset of await check.locator('fieldset').all()) {
    await fieldset.getByRole('radio', { name: 'With help' }).check({ force: true });
  }
  // The way back stands for whatever comes under the finger: it is there at once, where the
  // probe’s own “Leave” may load too late for a second tap.
  const under = page.getByText('Back to the room');
  await doubleTap(page, check.getByRole('button', { name: 'Next: show it' }), under);
  await expect(check.getByText('Signal Tower: show it')).toBeVisible();
});

// ------------------------------------------------- 4: what a step grows is in sight too

const FIRST = (corePack.items[0]?.data.words ?? []).slice(0, 8);
const ARABIC = ['نعم', 'لا', 'شكرا', 'عفوا', 'آسف', 'مرحبا', 'صباح', 'أهلا'];
const words = FIRST.map((w, i) => ({
  ...deckWord(i + 1, ARABIC[i] ?? '', w.gloss),
  item_id: w.deck,
}));
/** Both roads far enough for both probes. */
const readers = {
  ...played,
  ...(arabicSeed(3) as object),
  lesson: 8,
  done: true,
  guest: true,
  ranks: ['guest'],
  words: { chapter: 2, met: FIRST.map((w) => w.deck), cards: ['grammar:no-is'] },
};

for (const size of ['as it comes', '320x568'] as const) {
  test(`monthly check, ${size}: questions, words and the end come into sight (#1700, 4)`, async ({
    page,
  }) => {
    test.skip(size === '320x568' && !onPhone(), 'a small phone');
    test.setTimeout(90_000);
    if (size === '320x568') await page.setViewportSize({ width: 320, height: 568 });
    await lineEndsSoon(page, 1);
    await signedIn(page, [], [], readers, words, { milestone: { checks: [], saved: [] } });
    await page.goto('/house#ledger');
    const check = page.getByRole('region', { name: 'The milestone check' });
    const next = check.getByRole('button', { name: 'Next: show it' });
    const answer = async () => {
      await expect(check.locator('fieldset')).toHaveCount(6);
      for (const fieldset of await check.locator('fieldset').all()) {
        await fieldset.getByRole('radio', { name: 'With help' }).check({ force: true });
      }
      await next.click();
    };
    await check.getByRole('button', { name: 'Take the check' }).click();
    await answer();
    const asked = check.getByText('What did it say?');
    await expect(asked).toBeVisible({ timeout: 40_000 });
    await expect.soft(asked).toBeInViewport({ ratio: 0.99 });
    await expect.soft(check.locator('legend').first()).toBeInViewport({ ratio: 0.99 });
    for (const fieldset of await check.locator('fieldset').all()) {
      await fieldset.getByRole('radio').first().check({ force: true });
    }
    await check.getByRole('button', { name: 'Answer it' }).click();
    await answer();
    const choices = check.getByRole('group', { name: 'Choices' }).getByRole('button');
    await expect(choices.first()).toBeVisible();
    await expect.soft(choices.first()).toBeInViewport({ ratio: 0.99 });
    const end = check.getByText(/^Finished/);
    await expect(async () => {
      if (!(await end.isVisible())) await choices.first().click({ timeout: 1000 });
      await expect(end).toBeVisible({ timeout: 100 });
    }).toPass();
    // The saved results are on the ledger, above the check, which they pushed down.
    await expect(page.getByRole('heading', { name: 'Milestone checks' })).toHaveCount(2);
    await expect.soft(end).toBeInViewport({ ratio: 0.99 });
    await expect(check.getByRole('button', { name: 'Take it again' })).toBeInViewport({
      ratio: 0.99,
    });
  });
}

// ------------------------------------------------------------- 10: the house’s line at the foot

/** The top buttons the line lies under, and whether it runs out of the window. */
const lineCovered = (page: Page) =>
  page.evaluate(() => {
    const line = document.querySelector('.corner__said')?.getBoundingClientRect();
    if (!line || line.height < 16) return ['no line'];
    const tops = document.querySelectorAll(
      '.corner__ways > *, .corner__things > button, .corner > .message-icon',
    );
    const under = [...tops].flatMap((el) => {
      const r = el.getBoundingClientRect();
      const wide = Math.min(r.right, line.right) - Math.max(r.left, line.left);
      const high = Math.min(r.bottom, line.bottom) - Math.max(r.top, line.top);
      return r.width > 0 && wide > 1 && high > 1
        ? [`${el.textContent?.trim() || 'messages'}: ${Math.round(high)}px`]
        : [];
    });
    return line.top < -1 || line.bottom > innerHeight + 1 ? [...under, 'out of the window'] : under;
  });

/** Under no button, and every line of it can be read. */
async function lineWhole(page: Page) {
  await expect.poll(() => lineCovered(page), 'the line under').toEqual([]);
  await page.addStyleTag({ content: '.corner__said, .corner__said * { pointer-events: auto }' });
  await expect.poll(() => unreadable(page, '.corner__said', '.corner__said')).toEqual([]);
}

const figureIn = (page: Page) =>
  expect(page.locator('.corner__scene [data-part="legL"]').first()).toBeVisible();

test('at 320x568, 200% text, two failures at once are said under no button (#1700, 10)', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'a small phone');
  await signedIn(page, [], [], null, [], { home: STARTER });
  await page.route('**/rest/v1/rpc/my_home', (r) =>
    r.request().postData()?.includes('roof') ? r.fulfill({ status: 500, json: {} }) : r.fallback(),
  );
  let fail: (() => void) | undefined;
  await page.route('**/rest/v1/rpc/save_home', async (r) => {
    await new Promise<void>((done) => (fail = done));
    await r.fulfill({ status: 500, json: { message: 'down' } });
  });
  await page.goto('/house');
  await button(page, 'Decorate').click();
  await lift(page, isMobile, STARTER, 'home:chest');
  await tapCell(page, isMobile, [6, 7]);
  await button(page, 'Done').click();
  // Out of Decorate while the save is on its way.
  await expect(button(page, 'Saving…')).toBeVisible();
  await page.goBack();
  await expect(page.locator('.deco__say')).toContainText('is still being saved');
  await steppedBack(page);
  await page.goBack();
  await expect(button(page, 'Decorate')).toBeVisible();
  await page.setViewportSize({ width: 320, height: 568 });
  await doubledText(page);
  await expect.poll(() => fail !== undefined).toBe(true);
  fail?.();
  const line = page.locator('.corner__said');
  await expect(line).toContainText('couldn’t be saved');
  await expect(line).toContainText('Couldn’t read your roof');
  await lineWhole(page);
});

for (const [width, height, what] of [
  [320, 180, 'the roof just opened'],
  [640, 180, 'the roof unread'],
] as const)
  test(`in a ${width}x${height} window, ${what} is said under no button (#1700, 10)`, async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'a phone’s window');
    await page.setViewportSize({ width, height });
    await signedIn(page, [], [], null, [], { home: STARTER, gems: 20 });
    const opening = what === 'the roof just opened';
    if (!opening)
      await page.route('**/rest/v1/rpc/my_home', (r) =>
        r.request().postData()?.includes('roof')
          ? r.fulfill({ status: 500, json: {} })
          : r.fallback(),
      );
    await page.goto('/house');
    await figureIn(page);
    if (opening) {
      await button(page, 'The roof…').click();
      await button(page, 'Open the roof for 15 gems').click();
    }
    await expect(page.locator('.corner__said')).toContainText(
      opening ? 'The roof is yours.' : 'Couldn’t read your roof.',
    );
    await lineWhole(page);
  });

// ---------------------------------------------------------- 16: the Market’s first-visit card

async function marketCard(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await doubledText(page);
  await signedIn(page, [], [], played, [], {
    guideSeen: GUIDE_SAID.filter((s) => s !== 'card:market'),
  });
  await page.goto('/market');
  const card = page.locator('.first-visit');
  await expect(card.getByRole('button', { name: 'Got it' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  return card;
}

for (const [width, height] of [
  [1280, 600],
  [1366, 560],
] as const)
  test(`at ${width}x${height}, 200% text, the Market’s card has no scrollbar (#1700, 16)`, async ({
    page,
  }) => {
    test.skip(onPhone(), 'a computer’s window');
    const card = await marketCard(page, width, height);
    /** How far the card can be scrolled, in px: a scrollbar shows for any. */
    await expect
      .poll(() =>
        card.evaluate((c) =>
          /auto|scroll/.test(getComputedStyle(c).overflowY) ? c.scrollHeight - c.clientHeight : 0,
        ),
      )
      .toBe(0);
    const got = card.getByRole('button', { name: 'Got it' });
    await expect(got).toBeInViewport({ ratio: 0.99 });
    await got.click();
    await expect(card).toHaveCount(0);
  });

test('at 320x568, 200% text, no speck of a letter shows under “Got it” (#1700, 16)', async ({
  page,
}) => {
  test.skip(!onPhone(), 'a small phone');
  const card = await marketCard(page, 320, 568);
  // A px at a time, over two rounds of the screen’s 8 px (2.625 to a px): a speck is one dot high.
  for (let at = 0; at < 16; at++) {
    const strip = await card.evaluate((c, at) => {
      c.scrollTop = at;
      const got = (c.querySelector('button') as HTMLElement).getBoundingClientRect();
      const inner =
        c.getBoundingClientRect().bottom - parseFloat(getComputedStyle(c).borderBottomWidth);
      const words = (c.querySelector('.first-visit__text') as HTMLElement).getBoundingClientRect();
      return { x: words.left, y: got.bottom + 1, width: words.width, height: inner - got.bottom };
    }, at);
    const { data } = await pixels(card, strip);
    // Cream letters on the dark board.
    expect(data.filter((v, i) => i % 4 === 1 && v > 90).length, `scrolled ${at}px`).toBe(0);
  }
});

// ---------------------------------------------------- 6: a save that lands, its answer lost

/** What a line says when the player can’t be told either way. */
const MAY = /\bmay\b.*\b(saved|gone through)\b/i;

/** A room with the chest moved, its save one press away; the first save lands, unanswered. */
async function savingToSilence(page: Page, mobile: boolean) {
  const account = { home: STARTER as Layout };
  await signedIn(page, [], [], null, [], account);
  let lost = false;
  const room = { readAgain: false };
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route('**/rest/v1/rpc/save_home', async (route) => {
    if (lost) return route.fallback();
    lost = true;
    account.home = (route.request().postDataJSON() as { p_layout: Layout }).p_layout;
    await held;
    await route.abort('connectionreset');
    page.on('response', (r) => {
      if (r.url().endsWith('/rpc/my_home')) room.readAgain = true;
    });
  });
  await page.goto('/house');
  await button(page, 'Decorate').click();
  await lift(page, mobile, STARTER, 'home:chest');
  await tapCell(page, mobile, [6, 7]);
  await button(page, 'Done').click();
  await expect(button(page, 'Saving…')).toBeVisible();
  return { room, answer };
}

test('a room saved with its answer lost isn’t shown as the old one (#1700, 6)', async ({
  page,
  isMobile,
}) => {
  const { room, answer } = await savingToSilence(page, isMobile);
  answer();
  const line = page.locator('.deco__say, .corner__said').first();
  // Either the room is read again, or the player is told it may have been saved.
  await expect
    .poll(async () => (room.readAgain ? 'read again' : await line.textContent()))
    .toMatch(new RegExp(`read again|${MAY.source}`, 'i'));
  await expect(page.getByText('Couldn’t save your room')).toHaveCount(0);
  const done = button(page, 'Done');
  if (room.readAgain) {
    if (await done.isVisible()) await button(page, 'Cancel').click();
  } else if (await done.isVisible()) await done.click();
  await expect(button(page, 'Decorate')).toBeVisible();
  await stands(page, 'home:chest', [6, 6]);
  await page.reload();
  await stands(page, 'home:chest', [6, 6]);
});

test('nor is one whose Decorate was left before the answer was lost (#1700, 6)', async ({
  page,
  isMobile,
}) => {
  const { room, answer } = await savingToSilence(page, isMobile);
  await page.goBack();
  await expect(page.locator('.deco__say')).toContainText('is still being saved');
  await steppedBack(page);
  await page.goBack();
  await expect(button(page, 'Decorate')).toBeVisible();
  answer();
  await expect
    .poll(async () =>
      room.readAgain ? 'read again' : await page.locator('.corner__said').textContent(),
    )
    .toMatch(new RegExp(`read again|${MAY.source}`, 'i'));
  await expect(page.getByText('couldn’t be saved')).toHaveCount(0);
  if (room.readAgain) await stands(page, 'home:chest', [6, 6]);
});

// ------------------------------------------- #1700’s comment: words that grow, and stay clear

const fontSize = (at: Locator) => at.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

test('the first page’s story and Nour’s welcome grow with the browser’s text (#1700)', async ({
  page,
}) => {
  await signedIn(page, [], [], null, [], { firstPage: true, guideSeen: [] });
  const cdp = await page.context().newCDPSession(page);
  const text = (standard: number) =>
    cdp.send('Page.setFontSizes', { fontSizes: { standard } }).then(() => undefined);
  await page.goto('/');
  const first = page.getByRole('dialog', { name: 'Waymark' });
  const story = first.locator('.firstpage__text').first();
  await expect(story).toBeVisible();
  const small = await fontSize(story);
  await text(32);
  // WCAG 1.4.4: words reach twice their size (a little under for rounding).
  await expect.soft.poll(() => fontSize(story), 'the story at 200%').toBeGreaterThan(small * 1.9);
  await text(16);
  await first.getByRole('button').last().click();
  const speech = page.locator('.guide [role="status"]');
  await expect(speech).toBeVisible();
  // On a computer her speech already grows.
  if (!onPhone()) return;
  const before = await fontSize(speech);
  await text(32);
  await expect.poll(() => fontSize(speech), 'Nour’s words at 200%').toBeGreaterThan(before * 1.9);
  await expect.poll(() => unreadable(page, '.guide', '.guide [role="status"]')).toEqual([]);
  await page.getByRole('button', { name: 'Show me around' }).click();
});

for (const [width, height, font] of [
  [640, 360, 32],
  [667, 375, 32],
  [568, 320, 28],
] as const)
  test(`at ${width}x${height}, ${font}px text, Nour’s card leaves the records warning clear (#1700)`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'a phone held sideways');
    await page.setViewportSize({ width, height });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: font } });
    await signedIn(page, [], [], played, [], {
      guideSeen: GUIDE_SAID.filter((s) => s !== 'welcome'),
    });
    await page.route('**/rest/v1/subject_progress*', (r) =>
      r.fulfill({ status: 500, json: { message: 'down' } }),
    );
    await page.goto('/');
    const warning = page.getByRole('alert').filter({ hasText: 'Your records couldn’t be read' });
    await expect(warning).toBeVisible();
    const card = page.locator('.guide');
    await expect(card.getByRole('button', { name: 'Show me around' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // Its words and “Reload” lie under nothing.
    const words = '.square-next .hall-next__line';
    await expect.poll(() => unreadable(page, words, words)).toEqual([]);
    await warning.getByRole('button', { name: 'Reload' }).click({ trial: true, timeout: 3000 });
    // Another machine’s letters can make the bar taller: the card still ends above it.
    await page.addStyleTag({ content: '.square-next * { letter-spacing: 0.06em !important }' });
    await expect.poll(() => unreadable(page, words, words)).toEqual([]);
    const foot = await card.evaluate((el) => el.getBoundingClientRect().bottom);
    const bar = page.locator('.square-next');
    expect(foot).toBeLessThanOrEqual(await bar.evaluate((el) => el.getBoundingClientRect().top));
    // And Nour can still be read and answered.
    await expect.poll(() => unreadable(page, '.guide', '.guide [role="status"]')).toEqual([]);
    await card.getByRole('button', { name: 'Show me around' }).click();
    await expect(warning).toBeVisible();
  });

// ------------------------------------------------------------- #1414: Settings while offline

const settingsTitle = (page: Page) => page.getByRole('heading', { level: 1, name: 'Settings' });
const gear = (page: Page) => page.getByRole('link', { name: 'Settings', exact: true });

/** The square, then the gear with no connection: Settings, or words that name the connection. */
async function settingsOffline(page: Page) {
  await page.context().setOffline(true);
  await gear(page).click();
  await expect(page).toHaveURL(/\/settings/);
  const why = page.getByText(/connection|offline/i);
  await expect(settingsTitle(page).or(why).first()).toBeVisible();
  await expect(page.getByText('Something went wrong')).toHaveCount(0);
}

/** Back online, by the button offered, if Settings hasn’t opened by itself. */
async function onlineAgain(page: Page) {
  await page.context().setOffline(false);
  const again = page.getByRole('button', { name: /^(Try again|Reload)$/ });
  await expect(settingsTitle(page).or(again).first()).toBeVisible();
  if (await again.isVisible()) await again.click();
  await expect(settingsTitle(page)).toBeVisible();
  await expect(page.getByRole('button', { name: /sign out/i }).first()).toBeVisible();
}

async function onSquare(page: Page) {
  await signedIn(page, [], [], played);
  await page.goto('/');
  await squareDrawn(page);
  await expect(gear(page)).toBeVisible();
}

test('Settings offline says it is the connection, and opens once it is back (#1414)', async ({
  page,
}) => {
  expectCrash();
  await onSquare(page);
  await settingsOffline(page);
  await expect(page.getByRole('heading', { name: 'This page didn’t load' })).toBeFocused();
  const again = page.getByRole('button', { name: 'Try again' });
  await again.focus();
  // A new history entry’s state redraws the whole app, on the same page.
  await page.evaluate(() => {
    history.replaceState({ redraw: 1 }, '');
    dispatchEvent(new PopStateEvent('popstate', { state: { redraw: 1 } }));
  });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
  await expect(again).toBeFocused();
  await onlineAgain(page);
});

test('the way back from it stays in the app while offline, again and again (#1414)', async ({
  page,
}) => {
  expectCrash();
  await onSquare(page);
  for (let i = 0; i < 2; i++) {
    await settingsOffline(page);
    const name = /back to the square/i;
    await page.getByRole('link', { name }).or(page.getByRole('button', { name })).first().click();
    await expect(gear(page)).toBeVisible();
  }
  await page.context().setOffline(false);
  await gear(page).click();
  await expect(settingsTitle(page)).toBeVisible();
});

test('with a round unsaved, Settings opens once online and the round is kept (#1414)', async ({
  page,
}) => {
  expectCrash();
  // Held by the page alone, as where the device can’t keep it (#1698): a reload would lose it.
  await cantKeep(page);
  await page.addInitScript(() => {
    AudioContext.prototype.createOscillator = () => {
      throw new Error('no sound in this test');
    };
  });
  await signedIn(page, [], [], played);
  await page.route('**/rest/v1/rpc/save_session_on', (r) => r.abort());
  await page.goto('/signal-tower?open=koch&run=short');
  const sent = page.waitForRequest('**/rpc/save_session_on', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Begin' }).click();
  await sent;
  await page.evaluate(() => {
    Object.assign(window, { stayed: true });
    history.pushState(null, '', '/');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(gear(page)).toBeVisible();
  await settingsOffline(page);
  await onlineAgain(page);
  expect(await page.evaluate(() => 'stayed' in window), 'the page wasn’t loaded afresh').toBe(true);
});

// ------------------------------- #1414, #1700: the keeper’s room, Nour’s steps, the house

test('the keeper’s room offline says so inside the room, and opens once back (#1414)', async ({
  page,
}) => {
  test.skip(onPhone(), 'one device is enough');
  expectCrash();
  await signedIn(page, [], [], played);
  for (const fn of ['is_admin', 'admin_listed'])
    await page.route(`**/rest/v1/rpc/${fn}`, (r) => r.fulfill({ json: true }));
  for (const fn of ['admin_messages', 'admin_requests'])
    await page.route(`**/rest/v1/rpc/${fn}`, (r) => r.fulfill({ json: [] }));
  await page.goto('/');
  await squareDrawn(page);
  const key = page.getByRole('button', { name: 'Keeper’s room' });
  await expect(key).toBeVisible();
  await page.context().setOffline(true);
  const room = page.getByRole('dialog', { name: 'Keeper’s room' });
  const close = room.getByRole('button', { name: 'Close the keeper’s room' });
  const again = room.getByRole('button', { name: 'Try again' });
  for (const way of ['Escape', 'button']) {
    await key.click();
    await expect(room.getByText('This page didn’t load')).toBeVisible();
    await expect(again).toBeVisible();
    await expect(close).toBeFocused();
    await expect(page.getByText('Something went wrong')).toHaveCount(0);
    await pastDoubleTap(page);
    if (way === 'Escape') await page.keyboard.press('Escape');
    else await close.click();
    await expect(room).toHaveCount(0);
  }
  await key.click();
  await expect(again).toBeVisible();
  await page.context().setOffline(false);
  await again.click();
  await expect(room.getByRole('tab', { name: 'Tools' })).toBeVisible();
  // The button left: focus stays in the room, where Escape is heard.
  await expect(close).toBeFocused();
  await pastDoubleTap(page);
  await page.keyboard.press('Escape');
  await expect(room).toHaveCount(0);
});

test('at 320x568, 36px text, Nour’s welcome stays on the screen over the records warning (#1700, 9)', async ({
  page,
}) => {
  test.skip(!onPhone(), 'a small phone');
  await page.setViewportSize({ width: 320, height: 568 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 36 } });
  await signedIn(page, [], [], played, [], {
    guideSeen: GUIDE_SAID.filter((s) => s !== 'welcome'),
  });
  await page.route('**/rest/v1/subject_progress*', (r) =>
    r.fulfill({ status: 500, json: { message: 'down' } }),
  );
  await page.goto('/');
  const card = page.locator('.guide');
  await card.getByRole('button', { name: 'Show me around' }).click();
  for (const step of [2, 3, 4]) {
    // The card holds presses for a moment after each.
    await page.waitForTimeout(600);
    const top = () => card.evaluate((c) => c.getBoundingClientRect().top);
    await expect.poll(top, `step ${step}`).toBeGreaterThanOrEqual(0);
    await expect.poll(() => unreadable(page, '.guide', '.guide [role="status"]')).toEqual([]);
    const next = card.getByRole('button').last();
    await next.scrollIntoViewIfNeeded();
    await expect(next).toBeInViewport({ ratio: 0.99 });
    await next.click();
  }
});

test('at 320x568, 36px text, each step of Nour’s welcome starts at its top (#1700, 9)', async ({
  page,
}) => {
  test.skip(!onPhone(), 'a small phone');
  await page.setViewportSize({ width: 320, height: 568 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 36 } });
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
  const card = page.locator('.guide');
  const words = card.getByRole('status');
  await page.evaluate(() => document.fonts.ready);
  const scrolled = () => card.evaluate((c) => c.scrollTop);
  for (const step of [2, 3, 4]) {
    // The card holds presses for a moment after each.
    await page.waitForTimeout(600);
    const next = card.getByRole('button').last();
    // Down to the button, as a swipe goes.
    await next.scrollIntoViewIfNeeded();
    // The last one by keyboard: the button that stays keeps the focus.
    const keys = step === 4;
    const before = await words.textContent();
    if (keys) await next.press('Enter');
    else await next.click();
    await expect(words).not.toHaveText(before ?? '');
    await expect.soft.poll(scrolled, `step ${step}`).toBe(0);
    if (keys) await expect(card.getByRole('button').last()).toBeFocused();
  }
});

// With no warning in the bar her card sits at the foot, and must end below the screen’s top.
for (const [height, font] of [
  [568, 36],
  [454, 32],
] as const)
  test(`at 320x${height}, ${font}px text, Nour’s steps and an introduction stay on the screen (#1700, 9)`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'a small phone');
    await page.setViewportSize({ width: 320, height });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: font } });
    const card = page.locator('.guide');
    const whole = async (step: string) => {
      const top = () => card.evaluate((c) => Math.round(c.getBoundingClientRect().top));
      await expect.soft.poll(top, `${step}, top`).toBeGreaterThanOrEqual(0);
      await expect.soft
        .poll(() => unreadable(page, '.guide', '.guide [role="status"]'), `${step}, lines`)
        .toEqual([]);
    };
    await signedIn(page, [], [], played, [], {
      guideSeen: GUIDE_SAID.filter((s) => s !== 'welcome'),
    });
    await page.goto('/');
    await card.getByRole('button', { name: 'Show me around' }).click();
    for (const step of [2, 3, 4]) {
      // The card holds presses for a moment after each.
      await page.waitForTimeout(600);
      await page.evaluate(() => document.fonts.ready);
      await whole(`step ${step}`);
      await card.getByRole('button').last().click();
    }
    await signedIn(page, [], [], played, [], {
      owned: ['home-chair'],
      guideSeen: GUIDE_SAID.filter((s) => s !== 'intro:decorate'),
    });
    await page.reload();
    await expect(card.getByRole('button', { name: 'Got it' })).toBeVisible();
    await whole('intro:decorate');
    await card.getByRole('button', { name: 'Got it' }).click();
    await expect(card).toHaveCount(0);
  });

test('at 640x360, 200% text, Nour’s next steps grow and are read whole (#1700, 9)', async ({
  page,
}) => {
  test.skip(!onPhone(), 'a phone held sideways');
  await page.setViewportSize({ width: 640, height: 360 });
  await doubledText(page);
  await signedIn(page, [], [], played, [], {
    guideSeen: GUIDE_SAID.filter((s) => s !== 'welcome'),
  });
  await page.goto('/');
  const card = page.locator('.guide');
  await card.getByRole('button', { name: 'Show me around' }).click();
  for (const step of [2, 3, 4]) {
    // The card holds presses for a moment after each.
    await page.waitForTimeout(600);
    await page.evaluate(() => document.fonts.ready);
    // 17 px at the ordinary size.
    await expect.soft
      .poll(() => fontSize(card.getByRole('status')), `step ${step}, text`)
      .toBeGreaterThan(32);
    await expect.soft
      .poll(() => unreadable(page, '.guide', '.guide [role="status"]'), `step ${step}, lines`)
      .toEqual([]);
    // The name, at the head of a card that scrolls, is not above where a scroll reaches.
    await expect.soft
      .poll(() => unreadable(page, '.guide', '.guide__name'), `step ${step}`)
      .toEqual([]);
    await card.getByRole('button').last().click();
  }
});

test('a save with no answer in Decorate names the connection and what to do (#1700, 6)', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'one device is enough');
  const { answer } = await savingToSilence(page, isMobile);
  answer();
  await expect(page.locator('.deco__say')).toHaveText(
    'No answer came, so your room may not be saved. Check your connection, then press Done again.',
  );
});

test('at the ordinary text size a low sideways phone keeps the house’s line where it was (#1700, 10)', async ({
  page,
}) => {
  test.skip(!onPhone(), 'a phone held sideways');
  // Under the browser’s bars.
  await page.setViewportSize({ width: 568, height: 270 });
  await signedIn(page, [], [], null, [], { home: STARTER, gems: 20 });
  await page.route('**/rest/v1/rpc/my_home', (r) =>
    r.request().postData()?.includes('roof') ? r.fulfill({ status: 500, json: {} }) : r.fallback(),
  );
  await page.goto('/house');
  const line = page.locator('.corner__said');
  await expect(line).toContainText('Couldn’t read your roof.');
  // In the taller window’s place, not the few-lines-high one’s, which is in the row’s flow.
  await expect(line).toHaveCSS('position', 'absolute');
});
