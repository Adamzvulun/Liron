import type { Locator, Page } from '@playwright/test';
import { pixels } from './contrast.ts';
import { button, diamonds, lift, said, stands, steppedBack, tapCell } from './decorating.ts';
import { cantKeep } from './cant-keep.ts';
import { expect, expectCrash, pastDoubleTap, test, fadesDone } from './fixtures.ts';
import { friendCard, GUIDE_SAID, signedIn } from './fake-supabase.ts';
import { STARTER, type Layout } from '../../src/core/home/layout.ts';

// What the plays and reviews of the square (#1651) and the house (#1632) left (#1700, #1414): one
// test for each fault that reached players, and what the monthly check and a lost save must keep.

const played = { unlocked: 3, met: ['K', 'M', 'U'], runs: 2 };
/** 200% text, as the browser's own setting makes it: rem and em double, px don't. */
async function doubledText(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
}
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

// The Arena is introduced at five steps of a road done (introductions.test.ts).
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

test(
  'at 320x568, 200% text, the Arena’s “New” is whole while Nour speaks of it (#1700, 2)',
  { tag: '@phone' },
  async ({ page, isMobile }) => {
    test.skip(!isMobile, 'an upright phone');
    await page.setViewportSize({ width: 320, height: 568 });
    await signedIn(page, [], [], fiveSteps, [], {
      guideSeen: GUIDE_SAID.filter((s) => s !== 'intro:arena'),
      gold: 0,
      fellowship: { friends: [friendCard('00000000-0000-0000-0000-0000000000f0', 'Basma')] },
    });
    await page.goto('/');
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await squareDrawn(page);
    await expect(page.getByText(/^Up at the Arena/)).toBeVisible();
    await expect(page.locator('.city__plaque--arena .city__new')).toBeVisible();
    await expect.poll(() => newHidden(page), 'px of “New” under the top boards').toBe(0);
  },
);

// ------------------------------------------------------------- 4: the monthly check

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

/** Takes away what `doubleTap` did to the element it brought under the finger. */
const putBack = (at: Locator) => at.evaluate((el) => el.removeAttribute('style'));

test(
  'monthly check: words that never come are said late and can be left, each step in sight, and no double tap or late answer changes anything (#1700, 4)',
  { tag: '@phone' },
  async ({ page, isMobile }) => {
    // On a phone, the tightest screen it must fit.
    if (isMobile) {
      await page.setViewportSize({ width: 320, height: 568 });
      await doubledText(page);
    }
    await page.clock.install();
    const saved: { subject: string; answers: number[]; probe: number | null }[] = [];
    await signedIn(page, [], [], played, [], { milestone: { checks: [], saved } });
    await page.goto('/house#ledger');
    const check = page.getByRole('region', { name: 'The milestone check' });
    const title = check.getByRole('heading', { name: 'The milestone check' });
    const step = (name: string) => check.getByRole('heading', { name });
    const leave = check.getByRole('button', { name: 'Leave' });
    const next = check.getByRole('button', { name: 'Next: show it' });
    const answer = async () => {
      await expect(check.locator('fieldset')).toHaveCount(6);
      for (const fieldset of await check.locator('fieldset').all()) {
        await fieldset.getByRole('radio', { name: 'With help' }).check({ force: true });
      }
    };
    /** Its title and the step’s heading under nothing, the way back included. */
    const inSight = async (heading: Locator) => {
      for (const at of [title, heading]) {
        await expect(at).toBeInViewport({ ratio: 0.99 });
        await uncovered(at);
      }
    };

    await check.getByRole('button', { name: 'Take the check' }).click();
    await answer();
    // From here the requests for a guild’s words are held, never answered.
    const held: ((ok: boolean) => Promise<void>)[] = [];
    await page.route(
      '**/rest/v1/subject_progress*',
      (route) =>
        void held.push((ok) =>
          ok ? route.fallback() : route.fulfill({ status: 500, json: { message: 'down' } }),
        ),
    );
    const wayBack = page.getByText('Back to the room');
    await doubleTap(page, next, wayBack);
    await putBack(wayBack);
    await expect(step('Signal Tower: show it')).toBeFocused();
    await inSight(step('Signal Tower: show it'));
    await expect(check.getByText('Tuning the radio…')).toBeVisible();
    await expect.poll(() => held.length).toBeGreaterThan(0);
    // LATE_AFTER_MS (src/core/ui/PlaceWait.tsx) and a little.
    await page.clock.fastForward(11_000);
    await expect(check.getByText(/taking longer/)).toBeVisible();
    // Both come late, and are brought into sight, not only drawn.
    for (const late of [check.getByRole('button', { name: 'Try again' }), leave])
      await expect(late).toBeInViewport({ ratio: 0.99 });

    const radio = check.locator('fieldset').first().locator('label').last();
    await doubleTap(page, leave, radio);
    await putBack(radio);
    await expect(step('Caravanserai: can you?')).toBeFocused();
    await inSight(step('Caravanserai: can you?'));
    await expect(check.locator('input:checked')).toHaveCount(0);
    // The Tower’s words fail at last: the player stays where they went.
    for (const release of held.splice(0)) await release(false);
    await page.clock.runFor(2000);
    await expect(step('Caravanserai: can you?')).toBeVisible();

    await answer();
    await next.click();
    await expect(check.getByText('Setting out the words…')).toBeVisible();
    await inSight(step('Caravanserai: show it'));
    await page.clock.fastForward(11_000);
    await expect(check.getByText(/taking longer/)).toBeVisible();
    const again = check.getByRole('button', { name: 'Take it again' });
    await doubleTap(page, leave, again);
    await putBack(again);
    const end = check.getByText(/^Finished/);
    await expect(end).toBeInViewport({ ratio: 0.99 });
    await uncovered(end);
    // And its words arrive after all.
    for (const release of held.splice(0)) await release(true);
    await page.clock.runFor(2000);
    await expect(again).toBeVisible();
    await expect(check.getByText(/Left early/)).toContainText('Signal Tower');
    await expect(check.getByText(/Left early/)).toContainText('Caravanserai');
    await expect(check.getByText(/Couldn’t load/)).toHaveCount(0);
    expect(saved).toEqual([]);
  },
);

// ------------------------------------------------------------- 7: the Arena’s left side

test('at 1280x800 the left side of the Arena’s drawing opens the Arena (#1700, 7)', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'a computer’s size');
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

const recordsDown = (page: Page) =>
  page.route('**/rest/v1/subject_progress*', (r) =>
    r.fulfill({ status: 500, json: { message: 'down' } }),
  );

test(
  'at 320x568, 200% text, Nour’s welcome shows “Show me around” whole over the records warning, and every line (#1700, 9)',
  { tag: '@phone' },
  async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a small phone');
    await page.setViewportSize({ width: 320, height: 568 });
    await doubledText(page);
    await signedIn(page, [], [], played, [], {
      guideSeen: GUIDE_SAID.filter((s) => s !== 'welcome'),
    });
    await recordsDown(page);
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
    await expect.poll(past).toEqual(['Skip: 0', 'Show me around: 0']);
    await expect.poll(() => unreadable(page, '.guide', '.guide [role="status"]')).toEqual([]);
    await card.getByRole('button', { name: 'Show me around' }).click();
    await expect(card.getByRole('status')).toHaveText('This line always says what to do next.');
    /** How far the buttons and words reach past the card or window at the sides, in px. */
    const sideways = () =>
      card.evaluate((c) => {
        const o = c.getBoundingClientRect();
        return [...c.querySelectorAll('button, .guide__text')].reduce((most, e) => {
          const r = e.getBoundingClientRect();
          const right = r.right - Math.min(o.right, innerWidth);
          return Math.max(most, Math.round(right), Math.round(Math.max(o.left, 0) - r.left));
        }, c.scrollWidth - c.clientWidth);
      });
    // Her later steps, where “Skip” and “Next” once ran off the side.
    for (const step of [2, 3]) {
      // The step’s movement ends, and the card takes presses again.
      await pastDoubleTap(page);
      await fadesDone(page);
      await expect.poll(sideways, `step ${step}`).toBeLessThanOrEqual(0);
      await card.getByRole('button').last().click();
    }
  },
);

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

test(
  'at 320x568, 200% text, the Market’s card shows “Got it” whole, every line, and no speck of a letter under it (#1700, 9, 16)',
  { tag: '@phone' },
  async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a small phone');
    const card = await marketCard(page, 320, 568);
    const got = card.getByRole('button', { name: 'Got it' });
    await expect(got).toBeInViewport({ ratio: 0.99 });
    await expect.poll(() => unreadable(page, '.first-visit', '.first-visit__text')).toEqual([]);
    // A px at a time, over two rounds of the screen’s 8 px (2.625 to a px): a speck is one dot high.
    for (let at = 0; at < 16; at++) {
      const strip = await card.evaluate((c, at) => {
        c.scrollTop = at;
        const got = (c.querySelector('button') as HTMLElement).getBoundingClientRect();
        const inner =
          c.getBoundingClientRect().bottom - parseFloat(getComputedStyle(c).borderBottomWidth);
        const words = (
          c.querySelector('.first-visit__text') as HTMLElement
        ).getBoundingClientRect();
        return { x: words.left, y: got.bottom + 1, width: words.width, height: inner - got.bottom };
      }, at);
      const { data } = await pixels(card, strip);
      // Cream letters on the dark board.
      expect(data.filter((v, i) => i % 4 === 1 && v > 90).length, `scrolled ${at}px`).toBe(0);
    }
    await got.click();
    await expect(card).toHaveCount(0);
  },
);

test('at 1280x600, 200% text, the Market’s card has no scrollbar (#1700, 16)', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'a computer’s window');
  const card = await marketCard(page, 1280, 600);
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

test(
  'at 320x568, 200% text, two failures at once are said under no button (#1700, 10)',
  { tag: '@phone' },
  async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a small phone');
    await signedIn(page, [], [], null, [], { home: STARTER });
    await page.route('**/rest/v1/rpc/my_home', (r) =>
      r.request().postData()?.includes('roof')
        ? r.fulfill({ status: 500, json: {} })
        : r.fallback(),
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
    // Under no button, and every line of it can be read.
    await expect.poll(() => lineCovered(page), 'the line under').toEqual([]);
    await page.addStyleTag({ content: '.corner__said, .corner__said * { pointer-events: auto }' });
    await expect.poll(() => unreadable(page, '.corner__said', '.corner__said')).toEqual([]);
  },
);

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

test('a room saved with its answer lost isn’t shown as the old one, and Decorate says what to do (#1700, 6)', async ({
  page,
  isMobile,
}) => {
  const { answer } = await savingToSilence(page, isMobile);
  answer();
  await expect(page.locator('.deco__say')).toHaveText(
    'No answer came, so your room may not be saved. Check your connection, then press Done again.',
  );
  await expect(page.getByText('Couldn’t save your room')).toHaveCount(0);
  await button(page, 'Done').click();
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

test(
  'the first page’s story and Nour’s welcome grow with the browser’s text (#1700)',
  {
    tag: '@phone',
  },
  async ({ page, isMobile }) => {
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
    if (!isMobile) return;
    const before = await fontSize(speech);
    await text(32);
    await expect.poll(() => fontSize(speech), 'Nour’s words at 200%').toBeGreaterThan(before * 1.9);
    await expect.poll(() => unreadable(page, '.guide', '.guide [role="status"]')).toEqual([]);
    await page.getByRole('button', { name: 'Show me around' }).click();
  },
);

test(
  'at 568x320, 28px text, Nour’s card leaves the records warning clear (#1700)',
  { tag: '@phone' },
  async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a phone held sideways');
    await page.setViewportSize({ width: 568, height: 320 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 28 } });
    await signedIn(page, [], [], played, [], {
      guideSeen: GUIDE_SAID.filter((s) => s !== 'welcome'),
    });
    await recordsDown(page);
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
  },
);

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

test('Settings offline says it is the connection, the way back stays in the app, the keeper’s room says it inside, and Settings opens once back with the unsaved round kept (#1414)', async ({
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
  // The keeper, for the room behind the key.
  for (const fn of ['is_admin', 'admin_listed'])
    await page.route(`**/rest/v1/rpc/${fn}`, (r) => r.fulfill({ json: true }));
  for (const fn of ['admin_messages', 'admin_requests'])
    await page.route(`**/rest/v1/rpc/${fn}`, (r) => r.fulfill({ json: [] }));
  await page.route('**/rest/v1/rpc/save_session_on', (r) => r.abort());
  const form = page.waitForRequest(/\/assets\/MessageBoard-[^/]*\.js$/);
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
  // The message form, fetched early, shares files with Settings: cut off between a file’s fetch()
  // and its module load, the browser keeps the failure. This import ends once all of them are in.
  await page.evaluate((src) => import(src), (await form).url());
  await settingsOffline(page);
  await expect(page.getByRole('heading', { name: 'This page didn’t load' })).toBeFocused();
  const name = /back to the square/i;
  await page.getByRole('link', { name }).or(page.getByRole('button', { name })).first().click();
  await expect(gear(page)).toBeVisible();
  // The keeper’s room, never opened before, says it inside itself; the app stays.
  await page.getByRole('button', { name: 'Keeper’s room' }).click();
  const room = page.getByRole('dialog', { name: 'Keeper’s room' });
  await expect(room.getByText('This page didn’t load')).toBeVisible();
  await expect(page.getByText('Something went wrong')).toHaveCount(0);
  await pastDoubleTap(page);
  await page.keyboard.press('Escape');
  await expect(room).toHaveCount(0);
  await settingsOffline(page);
  await onlineAgain(page);
  expect(await page.evaluate(() => 'stayed' in window), 'the page wasn’t loaded afresh').toBe(true);
});
