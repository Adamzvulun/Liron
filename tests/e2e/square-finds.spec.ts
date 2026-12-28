import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, roundOver, test } from './fixtures.ts';
import {
  award,
  deckWord,
  fakeSession,
  fakeSupabase,
  friendCard,
  GUIDE_SAID,
  listenForAudio,
  PASSWORD,
  signedIn,
  TODAY,
} from './fake-supabase.ts';
import { go } from './play-lesson.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };
import { cantKeep } from './cant-keep.ts';

// Old finds of the full check on the square, the Notice Board, the Arena, the Guidebook, signing
// in and the monthly check (#1594, #1622, #1369, #1414). Written before the code.

const onPhone = () => test.info().project.name === 'phone';
const played = { unlocked: 3, met: ['K', 'M', 'U'], runs: 2 };
/** 200% text, as the browser's own setting makes it: rem and em double, px don't. */
async function doubledText(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
}

// ------------------------------------------------------------------ A: friends (#1594)

const friendId = (i: number) => `00000000-0000-0000-0000-0000000000f${i}`;
const EIGHT = ['Basma', 'Omar', 'Nadia', 'Karim', 'Salma', 'Yusuf', 'Hala', 'Ziad'].map((n, i) =>
  friendCard(friendId(i), n),
);

async function squareWithFriends(page: Page, width: number, height: number, standing: number) {
  await page.setViewportSize({ width, height });
  await signedIn(page, [], [], played, [], { fellowship: { friends: EIGHT } });
  await page.goto('/');
  await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
  await expect(page.getByRole('navigation', { name: 'Next on your road' })).toBeVisible();
  await expect(page.locator('.city__friend')).toHaveCount(standing);
  await page.evaluate(() => document.fonts.ready);
}

/**
 * Every spot (4 px apart) where a friend is what is painted on top: a press there must be that
 * friend's. "Painted" is asked of the browser with every drawing's empty box switched off.
 */
const stolen = (page: Page) =>
  page.evaluate(() => {
    const off = document.createElement('style');
    off.textContent = `
      .city__place, .city__friend, .city__nour, .city__friend svg, .city__nour svg, .city__plaque
        { pointer-events: none !important; }
      .city__friend svg *, .city__nour svg *, .city__plaque > *, .city__friend-name
        { pointer-events: visiblePainted !important; }
      .city__friend svg .figure-shadow
        { pointer-events: none !important; }`;
    const out: string[] = [];
    for (const friend of document.querySelectorAll('a.city__friend')) {
      const r = (friend.querySelector('svg') as Element).getBoundingClientRect();
      document.head.append(off);
      const drawn: [number, number][] = [];
      for (let x = r.left; x < r.right; x += 4) {
        for (let y = r.top; y < r.bottom; y += 4) {
          if (friend.contains(document.elementFromPoint(x, y))) drawn.push([x, y]);
        }
      }
      off.remove();
      const taken = new Map<string, { n: number; at: string }>();
      for (const [x, y] of drawn) {
        const to = document.elementFromPoint(x, y)?.closest('a, button');
        if (to === friend) continue;
        const who = to?.getAttribute('aria-label')?.split(/[,:]/)[0] ?? 'nothing';
        const seen = taken.get(who) ?? { n: 0, at: `${Math.round(x)},${Math.round(y)}` };
        taken.set(who, { ...seen, n: seen.n + 1 });
      }
      if (!drawn.length) out.push(`${friend.textContent} is drawn nowhere`);
      for (const [who, { n, at }] of taken) {
        out.push(
          `${friend.textContent}: ${n} of ${drawn.length} painted spots open ${who} (${at})`,
        );
      }
    }
    return out;
  });

test.describe('a press on a friend opens that friend (#1594)', () => {
  for (const [width, height] of [
    [900, 670],
    [1024, 768],
    [1280, 800],
    [1920, 1080],
  ] as const) {
    test(`eight friends at ${width}x${height}: every painted spot of each is theirs`, async ({
      page,
    }) => {
      test.skip(onPhone(), 'a computer’s sizes');
      await squareWithFriends(page, width, height, 8);
      await expect.poll(() => stolen(page)).toEqual([]);
    });
  }

  test('a click on the right side of the first front friend’s head opens their house', async ({
    page,
  }) => {
    test.skip(onPhone(), 'the point is a computer’s');
    await squareWithFriends(page, 1280, 800, 8);
    await page.mouse.click(578, 466);
    await expect(page).toHaveURL(new RegExp(`/house/visit/${friendId(0)}$`));
  });

  for (const [width, height] of [
    [640, 360],
    [844, 390],
  ] as const) {
    test(`a phone held sideways, ${width}x${height}: every painted spot of each is theirs`, async ({
      page,
    }) => {
      test.skip(!onPhone(), 'a phone held sideways');
      await squareWithFriends(page, width, height, 4);
      await expect.poll(() => stolen(page)).toEqual([]);
    });
  }
});

// ------------------------------------------------------------- C: monthly check (#1622)

test('the monthly check: words that can’t be loaded are not “Left early” (#1622)', async ({
  page,
}) => {
  await signedIn(page, [], [], played, [], { milestone: { checks: [], saved: [] } });
  await page.route('**/rest/v1/content_items*', (r) =>
    r.fulfill({ status: 500, json: { message: 'down' } }),
  );
  await page.goto('/house#ledger');
  const check = page.getByRole('region', { name: 'The milestone check' });
  await check.getByRole('button', { name: 'Take the check' }).click();
  for (const place of ['Signal Tower', 'Caravanserai']) {
    await expect(check.getByText(`${place}: can you?`)).toBeVisible();
    await expect(check.locator('fieldset')).toHaveCount(6);
    for (const fieldset of await check.locator('fieldset').all()) {
      await fieldset.getByRole('radio', { name: 'With help' }).check({ force: true });
    }
    await check.getByRole('button', { name: 'Next: show it' }).click();
    // The player leaves the Tower’s probe; the Caravanserai’s words never come.
    if (place === 'Signal Tower') await check.getByRole('button', { name: 'Leave' }).click();
  }
  await expect(check.getByRole('button', { name: 'Take it again' })).toBeVisible();
  await expect(check.getByText(/^Left early/)).toHaveText(
    'Left early, so not saved: Signal Tower.',
  );
  const lost = check.getByText(/load.*Caravanserai|Caravanserai.*load/i);
  await expect(lost).toContainText(/again/i);
});

test('the monthly check: the Tower’s words that can’t be loaded are not “Left early” (#1622)', async ({
  page,
}) => {
  await signedIn(page, [], [], played, [], { milestone: { checks: [], saved: [] } });
  await page.goto('/house#ledger');
  const check = page.getByRole('region', { name: 'The milestone check' });
  await check.getByRole('button', { name: 'Take the check' }).click();
  const progress = '**/rest/v1/subject_progress*';
  for (const place of ['Signal Tower', 'Caravanserai']) {
    await expect(check.getByText(`${place}: can you?`)).toBeVisible();
    await expect(check.locator('fieldset')).toHaveCount(6);
    for (const fieldset of await check.locator('fieldset').all()) {
      await fieldset.getByRole('radio', { name: 'With help' }).check({ force: true });
    }
    // The Tower’s line never comes; the Caravanserai’s probe has nothing to ask and saves.
    if (place === 'Signal Tower') {
      await page.route(progress, (r) => r.fulfill({ status: 500, json: { message: 'down' } }));
    } else await page.unroute(progress);
    await check.getByRole('button', { name: 'Next: show it' }).click();
  }
  await expect(check.getByRole('button', { name: 'Take it again' })).toBeVisible();
  await expect(check.getByText(/^Couldn’t load/)).toContainText('not saved: Signal Tower.');
  await expect(check.getByText(/^Left early/)).toHaveCount(0);
});

// --------------------------------------------------- D: “Next” and the late fonts (#1369)

test('the Arabic word round: “Next” stays where it is when the fonts arrive (#1369)', async ({
  page,
}) => {
  const words = (pack.items[0]?.data.words ?? []).filter((w) =>
    ['you’re welcome', 'good morning', 'thank you', 'welcome'].includes(w.gloss),
  );
  const rows = words.map((w, i) => ({
    ...deckWord(i + 1, ['عفوا', 'صباح', 'شكرا', 'أهلا'][i] ?? 'كلمة', w.gloss),
    item_id: w.deck,
  }));
  const state = {
    lesson: 8,
    done: true,
    guest: true,
    ranks: ['guest'],
    words: { chapter: 1, met: words.map((w) => w.deck), cards: ['grammar:no-is'] },
  };
  const held: (() => Promise<void>)[] = [];
  await page.route(/\.woff2?$/, (route) => void held.push(() => route.continue()));
  await listenForAudio(page);
  await signedIn(page, [], [], state, rows);
  await page.goto('/caravanserai?open=words', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Start a session' }).click();
  const choices = page.getByRole('group', { name: 'Choices' });
  const next = page.getByRole('button', { name: 'Next', exact: true });
  // Recall’s choices are Arabic: go on until the choices are meanings.
  for (let i = 0; i < 12; i++) {
    await expect(choices).toBeVisible();
    if (await choices.evaluate((el) => el.classList.contains('is-meanings'))) break;
    await choices.getByRole('button').first().click();
    await next.click();
  }
  await expect(choices).toHaveClass(/is-meanings/);
  await choices.getByRole('button').first().click();
  await expect(next).toBeVisible();
  const where = () =>
    next.evaluate(async (el) => {
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return el.getBoundingClientRect().y;
    });
  const arrived = () =>
    page.evaluate(() =>
      [...document.fonts].some((f) => /Alegreya Sans/.test(f.family) && f.status === 'loaded'),
    );
  expect(await arrived(), 'the fonts are still held').toBe(false);
  const before = await where();
  await Promise.all(held.splice(0).map((release) => release()));
  await expect.poll(arrived).toBe(true);
  await page.evaluate(() => document.fonts.ready);
  const after = await where();
  expect(Math.abs(after - before), `“Next” went from ${before} to ${after}`).toBeLessThanOrEqual(2);
});

// ----------------------------------------------------------------- G: the rest (#1414)

test('an expired email link, signed out, says the link expired (#1414, 33)', async ({ page }) => {
  await fakeSupabase(page);
  await page.goto('/#error=access_denied&error_code=otp_expired&error_description=expired');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByText(/link has expired/)).toBeVisible();
});

test('a second, new account on the same device gets the first page (#1414, 36)', async ({
  page,
}) => {
  await signedIn(page, [], [], null, [], { firstPage: true });
  await page.goto('/');
  const first = page.getByRole('dialog', { name: 'Waymark' });
  await first.getByRole('button', { name: 'Look around the square first' }).click();
  await expect(first).toHaveCount(0);
  // Another account signs in on this device.
  await page.evaluate(
    (session) => localStorage.setItem('sb-127-auth-token', JSON.stringify(session)),
    fakeSession('00000000-0000-0000-0000-000000000009'),
  );
  await page.reload();
  await expect(page.getByText('Adam', { exact: true })).toBeVisible();
  await expect(first).toBeVisible();
});

test('joining with the connection down names the connection (#1414, 47)', async ({ page }) => {
  await fakeSupabase(page);
  await page.route('**/api/join', (route) =>
    route.request().postDataJSON().action === 'check'
      ? route.fulfill({ json: { open: true } })
      : route.abort('internetdisconnected'),
  );
  await page.goto(`/join#${'ab'.repeat(32)}`);
  await page.getByLabel('Email').fill('friend@example.com');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert').or(page.getByRole('status'))).toContainText(/connection/i);
});

test('two locked challenges: the Arena says once what opens them (#1414, 44)', async ({ page }) => {
  const rush = (n: number, name: string) => ({
    id: `00000000-0000-4000-8000-0000000000c${n}`,
    kind: 'rush',
    mine: false,
    from: { id: friendId(n), name, score: 500 + n, best: 610 },
    to: { id: '00000000-0000-0000-0000-000000000001', name: 'Adam', score: null, best: null },
    state: 'open',
    sent: TODAY.day,
  });
  await signedIn(page, [], [], { unlocked: 8, met: [...'KMURESNA'], trials: [] }, [], {
    fellowship: { friends: EIGHT.slice(0, 2), challenges: [rush(0, 'Basma'), rush(1, 'Omar')] },
  });
  await page.goto('/arena');
  const forYou = page.getByRole('region', { name: 'For you' });
  await expect(forYou.getByRole('button', { name: 'Let it go' })).toHaveCount(2);
  await expect(forYou.getByText(/Gatekeeper/)).toHaveCount(1);
});

test('the Guidebook’s page about Your House has no broken list (#1414, 126)', async ({ page }) => {
  await signedIn(page);
  await page.goto('/guidebook?page=house');
  await expect(page.getByRole('article').locator('.guidebook__parts img').first()).toBeAttached();
  const { violations } = await new AxeBuilder({ page })
    .withRules(['definition-list', 'dlitem'])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 80))}`)).toEqual([]);
});

for (const [id, path] of [
  ['board', '/notice-board'],
  ['arena', '/arena'],
  // A hall’s card has a speaker’s line too.
  ['arabic:hall', '/caravanserai'],
] as const) {
  test(`the first visit’s card on ${path} grows with 200% text (#1414, 100)`, async ({ page }) => {
    await signedIn(page, [], [], played, [], {
      guideSeen: GUIDE_SAID.filter((s) => s !== `card:${id}`),
    });
    await page.goto(path);
    const got = page.getByRole('button', { name: 'Got it' });
    await expect(got).toBeVisible();
    const spoken = id.includes(':');
    const card = () =>
      page.locator('.first-visit').evaluate((el) => {
        const size = (what: string) => {
          const found = el.querySelector(what);
          return found && parseFloat(getComputedStyle(found).fontSize);
        };
        return {
          words: size('.first-visit__text'),
          who: size('.first-visit__who'),
          width: (el as HTMLElement).offsetWidth,
        };
      });
    // The approved look at the usual size: 16 and 14 px, never wider than 520. A phone’s hall
    // frame sets its card’s words at 14 (hall-frame.css).
    const normal = await card();
    expect(normal).toMatchObject({
      words: spoken && onPhone() ? 14 : 16,
      who: spoken ? 14 : null,
    });
    if (onPhone()) expect(normal.width).toBeLessThanOrEqual(520);
    else expect(normal.width).toBe(520);
    await doubledText(page);
    await expect.poll(async () => (await card()).words).toBeGreaterThanOrEqual(28);
    const large = await card();
    if (spoken) expect(large.who).toBeGreaterThanOrEqual(28);
  });
}

test('unsaved rounds in two other tabs: the warning speaks of tabs (#1414, 123)', async ({
  page,
}) => {
  const rpc = '**/rest/v1/rpc/save_session_on';
  const state = { unlocked: 2, met: ['K', 'M'], runs: 1 };
  const tabs = [page, await page.context().newPage(), await page.context().newPage()] as const;
  for (const tab of tabs) await signedIn(tab, [], [], state);
  for (const tab of tabs.slice(0, 2)) {
    await tab.bringToFront();
    // A switch asks only about what the device doesn’t keep (#1698).
    await cantKeep(tab);
    await tab.route(rpc, (route) => route.abort());
    await tab.goto('/');
    await go(tab, '/signal-tower?open=koch&run=short');
    await tab.getByRole('button', { name: 'Begin' }).click();
    for (const c of 'KMKMKK')
      await tab.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
    await expect(tab.getByText('Not saved yet.')).toBeVisible({
      timeout: 20_000,
    });
  }
  const settings = tabs[2];
  await settings.bringToFront();
  await settings.goto('/settings');
  await settings
    .getByRole('button', { name: 'Sign in to another account' })
    .or(settings.getByRole('button', { name: 'Another account' }))
    .first()
    .click();
  const way = settings.getByRole('button', { name: 'Sign in to another account' });
  if (await way.isVisible()) await way.click();
  const warning = settings.getByText(/isn’t all saved yet/);
  await expect(warning).toBeVisible();
  await expect(warning).toContainText(/other tabs/);
});

/** Pays `habit-sessions` in every save from here on, as the database does inside one. */
const payContract = (page: Page) =>
  page.route('**/rest/v1/rpc/save_session_on', (route) =>
    route.fulfill({
      json: {
        duplicate: false,
        award: award(15, 1),
        contracts_paid: ['habit-sessions'],
        state_kept: true,
        save_id: route.request().postDataJSON().p_session,
      },
    }),
  );

/** The line comes late: every button of its card is where it would be without it, and above it. */
async function movesNoButton(said: Locator) {
  const off = await said.evaluate((line: HTMLElement) => {
    const buttons = () =>
      [...(line.closest('.lesson__card') as Element).querySelectorAll('.btn')].map((b) => {
        const r = b.getBoundingClientRect();
        return { name: b.textContent, x: r.x, y: r.y, bottom: r.bottom };
      });
    const shown = buttons();
    const under = Math.max(...shown.map((b) => b.bottom)) <= line.getBoundingClientRect().top;
    line.style.display = 'none';
    const without = buttons();
    line.style.display = '';
    return { under, shown, without };
  });
  expect(off.shown.length).toBeGreaterThan(0);
  expect(off.shown).toEqual(off.without);
  expect(off.under, 'the line is under every button').toBe(true);
}

test('the line moves no button in a row of them: the Key drill (#1414, 99)', async ({ page }) => {
  await signedIn(page, [], [], { unlocked: 8, met: [...'KMURESNA'], runs: 3 });
  await payContract(page);
  await page.goto('/signal-tower?open=sending');
  await page.getByRole('button', { name: 'Sit at the key' }).click();
  await page.keyboard.press('Space', { delay: 80 });
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Next: / })).toBeVisible();
  const said = page.getByText('Daily contract done: +10 gold.');
  await expect(said).toBeVisible();
  await movesNoButton(said);
});

test('the line moves no button under the way on: Instant Recognition (#1414, 99)', async ({
  page,
}) => {
  await signedIn(page);
  await payContract(page);
  await page.clock.install();
  await page.goto('/signal-tower?run=short');
  await page.getByRole('button', { name: /Instant Recognition/ }).click();
  await page.getByRole('button', { name: 'Start round' }).click();
  await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
  await page.getByRole('button', { name: 'K', exact: true }).click();
  await roundOver(page);
  await expect(page.getByRole('button', { name: /^Next: / })).toBeVisible({ timeout: 10_000 });
  const said = page.getByText('Daily contract done: +10 gold.');
  await expect(said).toBeVisible();
  await movesNoButton(said);
});

test('a contract paid with no result up isn’t said on the next door’s (#1414, 99)', async ({
  page,
}) => {
  const koch = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
  await signedIn(page, [], [], { unlocked: 41, met: [...koch], trials: [1, 2, 3, 4, 5] });
  // Only the rank’s save pays: taken in the hall, where no result is up.
  await payContract(page);
  await page.clock.install();
  await page.goto('/signal-tower?run=short');
  const card = page.getByRole('dialog', { name: 'Listener' });
  await card.getByRole('button', { name: 'Take the rank' }).click();
  await expect(card).toHaveCount(0);
  await page.unroute('**/rest/v1/rpc/save_session_on');
  await page.getByRole('button', { name: /Instant Recognition/ }).click();
  await page.getByRole('button', { name: 'Start round' }).click();
  await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
  await page.getByRole('button', { name: 'K', exact: true }).click();
  await roundOver(page);
  await expect(page.getByRole('button', { name: /^Next: / })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/contract done/)).toHaveCount(0);
});

test('a round that pays a contract says so on its result (#1414, 99)', async ({ page }) => {
  await signedIn(page, [], [], { unlocked: 2, met: ['K', 'M'], runs: 1 });
  // The database pays a finished contract inside the round’s own save, and names it there.
  await payContract(page);
  await page.goto('/');
  await go(page, '/signal-tower?open=koch&run=short');
  await page.getByRole('button', { name: 'Begin' }).click();
  for (const c of 'KMKMKK')
    await page.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
  const said = page.getByText('Daily contract done: +10 gold.');
  await expect(said).toBeVisible({ timeout: 20_000 });
  await movesNoButton(said);
  const next = page.getByRole('button', { name: 'Next run' });
  // The next run’s result doesn’t repeat it.
  await page.unroute('**/rest/v1/rpc/save_session_on');
  await page.waitForTimeout(500); // the double-tap guard
  await next.click();
  await expect(said).toHaveCount(0);
});

// --------------------------------------------------------- H: late finds (#1414, 25 Dec)

test('the Fellowship’s “Take me there” opens the friends list (#1414)', async ({ page }) => {
  await signedIn(page, [], [], played, [], { fellowship: { friends: EIGHT.slice(0, 2) } });
  await page.goto('/guidebook?page=fellowship');
  await page.getByRole('link', { name: 'Take me there' }).click();
  await expect(page.getByRole('dialog', { name: 'Fellowship' })).toBeVisible();
});

test('upright, “records couldn’t be read” and Reload stay while Nour speaks (#1414)', async ({
  page,
}) => {
  test.skip(!onPhone(), 'only an upright phone gives Nour’s card the bar’s place');
  await page.setViewportSize({ width: 390, height: 844 });
  await signedIn(page, [], [], played, [], {
    guideSeen: GUIDE_SAID.filter((s) => s !== 'welcome'),
  });
  await page.route('**/rest/v1/subject_progress*', (r) =>
    r.fulfill({ status: 500, json: { message: 'down' } }),
  );
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Nour, the lamplighter' })).toBeVisible();
  const bar = page.locator('.square-next');
  const words = bar.getByText('Your records couldn’t be read. Check your connection.');
  await expect(words).toBeAttached();
  await expect(words).toBeVisible({ timeout: 2000 });
  await expect(bar.getByRole('button', { name: 'Reload' })).toBeVisible();
});

for (const [width, height] of [
  [320, 568],
  [390, 844],
] as const) {
  test(`at ${width}x${height} the unsaved warning and Nour’s card cover nothing (#1414)`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'only an upright phone gives Nour’s card the bar’s place');
    await page.setViewportSize({ width, height });
    await signedIn(page, [], [], { unlocked: 2, met: ['K', 'M'], runs: 1 }, [], {
      guideSeen: GUIDE_SAID.filter((s) => s !== 'welcome'),
    });
    const rpc = '**/rest/v1/rpc/save_session_on';
    // It can’t be kept on the device either, or there would be nothing to warn about (#1698).
    await cantKeep(page);
    // The first round’s report never gets through; a later one does (next-bar.spec.ts).
    let first: string | undefined;
    await page.route(rpc, (route) => {
      // By its own id alone: a later save names this one in `p_on`, as a mark (#1698).
      const { p_session } = route.request().postDataJSON() as { p_session: string };
      first ??= p_session;
      return p_session === first ? route.abort() : route.fallback();
    });
    const round = async () => {
      await page.getByRole('button', { name: 'Begin' }).click();
      const sent = page.waitForRequest(rpc);
      for (const c of 'KMKMKK')
        await page.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
      await sent;
      // The save’s answer is in before the player moves on.
      await page.waitForTimeout(1500);
    };
    // As next-bar.spec.ts: the roads are read again only after a round since the last visit.
    await page.goto('/signal-tower?open=koch&run=short');
    await round();
    await go(page, '/');
    await go(page, '/signal-tower?open=koch&run=short');
    await round();
    await page.route('**/rest/v1/subject_progress*', (r) =>
      r.fulfill({ status: 500, json: { message: 'down' } }),
    );
    await go(page, '/');
    const card = page.getByRole('region', { name: 'Nour, the lamplighter' });
    await expect(card).toBeVisible();
    const bar = page.locator('.square-next');
    await bar.getByRole('button', { name: 'Reload' }).click();
    const words = bar.getByRole('group', { name: 'Unsaved work' });
    await expect(words).toContainText('a reload would lose it');
    await expect(words).toBeInViewport({ ratio: 1 });
    const [a, b] = [await card.boundingBox(), await bar.boundingBox()];
    expect(
      (a?.y ?? 0) + (a?.height ?? Infinity),
      'the card ends above the warning',
    ).toBeLessThanOrEqual((b?.y ?? 0) + 1);
    await page.screenshot({
      path: test.info().outputPath('nour-and-warning.png'),
    });
    // Every button of the two is what a press on it reaches.
    for (const button of await card.or(bar).getByRole('button').all()) {
      await button.click({ trial: true });
    }
  });
}

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [768, 1024],
] as const) {
  test(`at ${width}x${height}, 200% text, the name and level stand on their plate (#1414)`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'the sizes are set here; one run is enough');
    await page.setViewportSize({ width, height });
    await doubledText(page);
    await signedIn(page, [], [], played);
    await page.goto('/');
    await expect(page.getByText('Adam', { exact: true })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const off = await page.locator('.hud__player').evaluate((plate) => {
      const p = plate.getBoundingClientRect();
      return ['.hud__name', '.hud__level'].flatMap((what) => {
        const r = (plate.querySelector(what) as Element).getBoundingClientRect();
        const by = Math.max(p.top - r.top, r.bottom - p.bottom);
        return by > 1 ? [`${what} stands ${Math.round(by)} px off the plate`] : [];
      });
    });
    expect(off).toEqual([]);
  });
}

// ----------------------------------------------------------------- I: “Habit contract”

test('the Notice Board’s “Habit contract” line is no link to the page it is on (#1414)', async ({
  page,
}) => {
  await signedIn(page);
  await page.goto('/notice-board');
  const giver = page.getByText('Habit contract', { exact: true });
  await expect(giver).toBeVisible();
  // Words, or a way to its own place on the page (as “chests are waiting”, #1451).
  const href = await giver.evaluate((el) => el.closest('a')?.getAttribute('href') ?? null);
  if (href === null) return;
  expect(href, 'a press goes nowhere').not.toBe('/notice-board');
  await expect(page.locator(href)).toBeVisible();
});

// ------------------------------------------------------ J: the signs at 200% text (#1414)

/** Each sign’s badge and name, in screen px, and the room between the top boards and the Next bar. */
const signRoom = (page: Page) =>
  page.evaluate(() => {
    const box = (s: string) => (document.querySelector(s) as Element).getBoundingClientRect();
    const view = box('.city__view');
    const top = Math.max(
      ...[...document.querySelectorAll('.lobby__top .hud > *')].map(
        (e) => e.getBoundingClientRect().bottom,
      ),
    );
    const bottom = Math.min(view.bottom, box('.square-next').top);
    const signs = [...document.querySelectorAll('a.city__place')].map((a) => {
      const parts = [...a.querySelectorAll('.city__badge, .city__board')].map((e) =>
        e.getBoundingClientRect(),
      );
      return {
        id: /city__place--(\w+)/.exec(a.getAttribute('class') ?? '')?.[1] ?? '',
        top: Math.min(...parts.map((r) => r.top)),
        bottom: Math.max(...parts.map((r) => r.bottom)),
        left: Math.min(...parts.map((r) => r.left)),
        right: Math.max(...parts.map((r) => r.right)),
      };
    });
    return { top, bottom, left: view.left, right: view.right, signs };
  });

/** What keeps a sign from being wholly in the room, in words. */
async function hidden(page: Page, id: string) {
  const room = await signRoom(page);
  const s = room.signs.find((x) => x.id === id);
  if (!s) return `${id} is missing`;
  return [
    s.top < room.top - 1 && `${Math.round(room.top - s.top)} px under the top boards`,
    s.bottom > room.bottom + 1 && `${Math.round(s.bottom - room.bottom)} px under the Next bar`,
    s.left < room.left - 1 && 'past the left edge',
    s.right > room.right + 1 && 'past the right edge',
  ]
    .filter(Boolean)
    .join(', ');
}

/** A finger drags the square by this much (screen px the signs are to move). */
async function drag(page: Page, x: number, y: number) {
  const view = (await page.locator('.city__view').boundingBox()) as { y: number; height: number };
  // The browser takes the first 15 px of a drag for a tap that shook.
  const past = (d: number) => Math.round(d) + 15 * Math.sign(Math.round(d));
  const cdp = await page.context().newCDPSession(page);
  const from = { x: (page.viewportSize()?.width ?? 0) / 2, y: view.y + view.height / 2 };
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', k: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints:
        type === 'touchEnd'
          ? []
          : [{ x: from.x + (past(x) * k) / 10, y: from.y + (past(y) * k) / 10 }],
    });
  await touch('touchStart', 0);
  for (let k = 1; k <= 10; k++) await touch('touchMove', k);
  // The finger rests before it lifts, so no glide goes on under what is measured next.
  await page.waitForTimeout(100);
  await touch('touchEnd', 10);
  await cdp.detach();
}

for (const [width, height] of [
  [320, 568],
  [320, 640],
  [375, 600],
  [375, 620],
] as const) {
  test(`at ${width}x${height}, 200% text, no top board hides a sign, and each can be reached (#1414)`, async ({
    page,
  }) => {
    test.skip(!onPhone(), 'only an upright view pans');
    await page.setViewportSize({ width, height });
    await doubledText(page);
    await signedIn(page, [], [], played, [], { fellowship: { friends: EIGHT } });
    await page.goto('/');
    await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
    await expect(page.getByRole('navigation', { name: 'Next on your road' })).toBeVisible();
    await expect(page.locator('a.city__place .city__plaque')).toHaveCount(6);
    await page.evaluate(() => document.fonts.ready);
    // As the square opens: nothing starts under the top boards.
    await expect
      .poll(async () => {
        const room = await signRoom(page);
        return room.signs.flatMap((s) =>
          s.top < room.top - 1 ? [`${s.id} by ${Math.round(room.top - s.top)}`] : [],
        );
      })
      .toEqual([]);
    const opened = await signRoom(page);
    // Where the room takes the signs’ whole span, the square opens with all of them in it.
    const span =
      Math.max(...opened.signs.map((s) => s.bottom)) - Math.min(...opened.signs.map((s) => s.top));
    if (span <= opened.bottom - opened.top) {
      for (const { id } of opened.signs) {
        await expect.soft.poll(() => hidden(page, id), `${id}, as it opens`).not.toMatch(/px/);
      }
    }
    // By keyboard, with the view left at its start and at its end.
    for (const end of [0, 1e6]) {
      await page.locator('.city__view').evaluate((view, y) => view.scrollTo(0, y), end);
      await page.getByRole('heading', { name: 'Waymark', level: 1 }).focus();
      const seen = new Set<string>();
      for (let i = 0; i < 40 && seen.size < 6; i++) {
        await page.keyboard.press('Tab');
        const id = await page.evaluate(
          () => document.activeElement?.className.match(/city__place--(\w+)/)?.[1],
        );
        if (!id) continue;
        seen.add(id);
        await expect.soft.poll(() => hidden(page, id), `${id}, focused`).toBe('');
      }
      expect(seen.size).toBe(6);
    }
    // By touch.
    for (const { id } of opened.signs) {
      const room = await signRoom(page);
      const s = room.signs.find((x) => x.id === id) as (typeof room.signs)[number];
      // Across, then up or down: a slanted drag keeps to one of the two.
      await drag(page, (room.left + room.right - s.left - s.right) / 2, 0);
      await drag(page, 0, (room.top + room.bottom - s.top - s.bottom) / 2);
      await expect.soft.poll(() => hidden(page, id), `${id}, dragged to`).toBe('');
    }
  });
}
