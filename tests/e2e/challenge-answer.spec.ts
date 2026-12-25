import type { Locator, Page } from '@playwright/test';
import { expect, lineEndsSoon, test } from './fixtures.ts';
import {
  fakeSession,
  friendCard,
  KEEPER_ID,
  PASSWORD,
  signedIn,
  TODAY,
  type Extras,
} from './fake-supabase.ts';
import { CURRENT, KEPT, keeperToken } from './two-accounts.ts';

// A challenge's answer that doesn't get through (#1377): the result says so and sends it again.

const BASMA = '00000000-0000-0000-0000-0000000000b2';
const ME = '00000000-0000-0000-0000-000000000001';
const KOCH = 'KMURESNAPTLWI.JZ=FOY,VG5';
const RUSH_READY = { unlocked: 24, met: [...KOCH], trials: [1, 2] };

// What the player reads under the result.
const MISSED = 'Your answer to Basma’s challenge didn’t get through.';
const STILL = 'It still didn’t get through. Check your connection and try again.';
const CLOSED = 'Basma’s challenge has closed, so your answer wasn’t sent.';

type Kind = 'rush' | 'words';
type Fn = 'record_round_score' | 'answer_challenge';
/** The call never reached the database, or the database did it and the reply was lost. */
type Fault = 'never arrived' | 'reply lost';

/**
 * The two calls that answer a challenge, refused the way the database refuses them
 * (migrations 20270101000000 and 20270108000000): one score to a round, one answer to a
 * challenge, and no answer from a round without a score.
 */
async function database(
  page: Page,
  challenge: { state: string; to: { score: number | null; best: number | null } },
) {
  const db = {
    /** What happens to the next calls, in turn; a call with nothing queued gets through. */
    fail: { record_round_score: [] as Fault[], answer_challenge: [] as Fault[] },
    /** A slow line: calls wait for this. */
    hold: Promise.resolve(),
    /** The 15 minutes are over: a round without a score gets none. */
    tooOld: false,
    calls: [] as { fn: Fn; args: { p_session: string; p_score?: number }; fault?: Fault }[],
    scores: new Map<string, number>(),
    answers: [] as { session: string; score: number }[],
  };
  await page.route(/\/rest\/v1\/rpc\/(record_round_score|answer_challenge)$/, async (route) => {
    const fn = route.request().url().split('/').pop() as Fn;
    const args = route.request().postDataJSON() as { p_session: string; p_score?: number };
    const fault = db.fail[fn].shift();
    db.calls.push({ fn, args, fault });
    await db.hold;
    if (fault === 'never arrived') return route.abort('connectionrefused');
    let refusal: { code: string; message: string; hint?: string } | undefined;
    const score = db.scores.get(args.p_session);
    if (fn === 'record_round_score') {
      if (score !== undefined)
        refusal = { code: '22023', message: 'that round already has a score' };
      else if (db.tooOld) refusal = { code: '22023', message: 'no such round' };
      else db.scores.set(args.p_session, args.p_score ?? 0);
    } else if (challenge.state !== 'open') {
      refusal = { code: 'P0001', message: 'that challenge is closed', hint: 'closed' };
    } else if (score === undefined) {
      refusal = { code: 'P0001', message: 'no such round', hint: 'no-round' };
    } else {
      challenge.state = 'answered';
      challenge.to = { ...challenge.to, score, best: score };
      db.answers.push({ session: args.p_session, score });
    }
    if (fault === 'reply lost') return route.abort('connectionreset');
    return refusal ? route.fulfill({ status: 400, json: refusal }) : route.fulfill({ json: null });
  });
  return db;
}

/** A player with a friend whose challenge waits in the Arena. */
async function player(page: Page, kind: Kind = 'rush', name = 'Basma') {
  const challenge = {
    id: '00000000-0000-4000-8000-0000000000c1',
    kind,
    mine: false,
    from: { id: BASMA, name, score: 534, best: 610 },
    to: { id: ME, name: 'Adam', score: null as number | null, best: null as number | null },
    state: 'open',
    sent: TODAY.day,
  };
  const extras: Extras = {
    fellowship: { friends: [friendCard(BASMA, name)], challenges: [challenge] },
  };
  await lineEndsSoon(page, 0.2);
  // In a short round every callsign is K5K, so it can be copied right: 20 + 22 + 24.
  await page.addInitScript(() => {
    if (location.search.includes('run=short')) Math.random = () => 0;
  });
  await signedIn(page, [], [], RUSH_READY, [], extras);
  return { challenge, db: await database(page, challenge) };
}

/** Plays a short rush, every call right. */
async function rush(page: Page) {
  for (let i = 1; i <= 3; i++) {
    await expect(page.getByText(new RegExp(`^Call ${i} of 3 · .* · type the call$`))).toBeVisible({
      timeout: 10_000,
    });
    for (const key of ['k', '5', 'k', 'Enter']) await page.keyboard.press(key);
  }
  await expect(page.getByText('Rush finished')).toBeVisible();
}

/** Plays a short Codebook round from its start card. */
async function codebook(page: Page) {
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
  await expect(page.getByText('Round finished')).toBeVisible();
}

/** The way in: the Arena, “Take it on”, and the round (short, for the test). */
async function takeOn(page: Page, kind: Kind = 'rush') {
  await page.goto('/arena');
  await page
    .getByRole('region', { name: 'For you' })
    .getByRole('button', { name: 'Take it on' })
    .click();
  await expect(page).toHaveURL(new RegExp(`/signal-tower\\?open=${kind}$`));
  await page.goto(`/signal-tower?open=${kind}&run=short`);
}

/** A line that a screen reader is told. */
const says = (page: Page, words: string | RegExp) =>
  page.getByRole('status').or(page.getByRole('alert')).filter({ hasText: words }).first();
const sendAgain = (page: Page) => page.getByRole('button', { name: 'Send it again' });
const offer = (page: Page) =>
  page.getByRole('button', { name: 'Challenge a friend with this score' });
const answered = (page: Page, theirs: number, you: number) =>
  says(page, `You answered Basma’s challenge: Basma ${theirs}, you ${you}.`);

/** The keyboard's place is still on the result, not back at the top of the page. */
const keptPlace = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => !!document.activeElement?.closest('.words__result')))
    .toBe(true);

test.describe('a challenge’s answer that didn’t get through (#1377)', () => {
  const lost: { name: string; fault: Fault }[] = [
    { name: 'the score never arrives', fault: 'never arrived' },
    { name: 'the score arrives and its reply is lost', fault: 'reply lost' },
  ];
  for (const { name, fault } of lost) {
    test(`${name}: “Send it again” answers once, with this round’s score`, async ({ page }) => {
      const { db } = await player(page);
      db.fail.record_round_score.push(fault);
      await takeOn(page);
      await rush(page);
      await expect.poll(() => db.calls.map((c) => c.fault)).toEqual([fault]);

      await expect(says(page, MISSED)).toBeVisible();
      await expect(sendAgain(page)).toBeVisible();
      // The app can't know the score is there, so it isn't offered to anyone yet.
      await expect(offer(page)).toHaveCount(0);

      await sendAgain(page).click();
      await expect(answered(page, 534, 66)).toBeVisible();
      await expect(sendAgain(page)).toHaveCount(0);
      await expect(page.getByText(MISSED)).toHaveCount(0);
      await expect(offer(page)).toBeVisible();
      // The same round both times, and one answer.
      const session = db.calls[0]?.args.p_session ?? '';
      expect(new Set(db.calls.map((c) => c.args.p_session))).toEqual(new Set([session]));
      expect(db.answers).toEqual([{ session, score: 66 }]);

      await page.getByRole('link', { name: 'See it in the Arena' }).click();
      const done = page.getByRole('region', { name: 'Done' });
      await expect(done).toContainText('534');
      await expect(done).toContainText('66');
      await expect(page.getByRole('region', { name: 'For you' })).toHaveCount(0);
    });
  }

  test('a Codebook answer fails twice and gets through the third time', async ({ page }) => {
    const { db } = await player(page, 'words');
    db.fail.answer_challenge.push('never arrived', 'never arrived');
    await takeOn(page, 'words');
    await codebook(page);
    await expect.poll(() => db.calls.map((c) => c.fault)).toEqual([undefined, 'never arrived']);

    await expect(says(page, MISSED)).toBeVisible();
    // The score is recorded, so it can be sent on to a friend meanwhile.
    await expect(offer(page)).toBeVisible();

    await sendAgain(page).click();
    await expect(says(page, STILL)).toBeVisible();
    await expect(page.getByText(MISSED)).toHaveCount(0);
    await expect(sendAgain(page)).toBeVisible();
    expect(db.answers).toEqual([]);

    await sendAgain(page).click();
    await expect(answered(page, 534, db.calls[0]?.args.p_score ?? -1)).toBeVisible();
    await expect(sendAgain(page)).toHaveCount(0);
    await expect(page.getByText(STILL)).toHaveCount(0);
    expect(db.answers).toHaveLength(1);
  });

  test('the answer arrived and its reply was lost: sending again says it was answered', async ({
    page,
  }) => {
    const { db } = await player(page);
    db.fail.answer_challenge.push('reply lost');
    await takeOn(page);
    await rush(page);
    await expect.poll(() => db.answers.length).toBe(1);

    await expect(says(page, MISSED)).toBeVisible();
    await sendAgain(page).click();
    await expect(answered(page, 534, 66)).toBeVisible();
    await expect(sendAgain(page)).toHaveCount(0);
    await expect(page.getByText(CLOSED)).toHaveCount(0);
    expect(db.answers).toHaveLength(1);
  });

  test('a challenge that closed before the round ended says so, with no button', async ({
    page,
  }) => {
    const { db, challenge } = await player(page);
    await takeOn(page);
    challenge.state = 'expired';
    await rush(page);
    await expect.poll(() => db.calls.length).toBe(2);

    await expect(says(page, CLOSED)).toBeVisible();
    await expect(sendAgain(page)).toHaveCount(0);
    await expect(page.getByText(/You answered|didn’t get through/)).toHaveCount(0);
    await expect(offer(page)).toBeVisible();
    // An earlier round may have answered it: the Arena says.
    await expect(
      says(page, CLOSED).getByRole('link', { name: 'See it in the Arena' }),
    ).toHaveAttribute('href', '/arena');

    // It is forgotten: the next rush says nothing about it.
    await page.getByRole('button', { name: 'Rush again' }).click();
    await rush(page);
    await expect(offer(page)).toBeVisible();
    await expect(page.getByText(CLOSED)).toHaveCount(0);
    expect(db.calls.filter((c) => c.fn === 'answer_challenge')).toHaveLength(1);
  });

  test('a challenge that closed before “Send it again” says so, and the keyboard keeps its place', async ({
    page,
  }) => {
    const { db, challenge } = await player(page);
    db.fail.answer_challenge.push('never arrived');
    await takeOn(page);
    await rush(page);
    await expect(says(page, MISSED)).toBeVisible();

    challenge.state = 'declined';
    await sendAgain(page).focus();
    await page.keyboard.press('Enter');
    await expect(says(page, CLOSED)).toBeVisible();
    await expect(sendAgain(page)).toHaveCount(0);
    await expect(page.getByText(/You answered|didn’t get through/)).toHaveCount(0);
    await keptPlace(page);
    expect(db.answers).toEqual([]);
  });

  test('left unsent, the next rush answers it and the old line is gone', async ({ page }) => {
    const { db } = await player(page);
    db.fail.answer_challenge.push('never arrived');
    await takeOn(page);
    await rush(page);
    await expect(says(page, MISSED)).toBeVisible();

    await page.getByRole('button', { name: 'Rush again' }).click();
    await rush(page);
    await expect(answered(page, 534, 66)).toBeVisible();
    await expect(page.getByText(MISSED)).toHaveCount(0);
    await expect(sendAgain(page)).toHaveCount(0);
    expect(db.answers).toHaveLength(1);
  });

  /** Each rush’s score call waits until the test lets it go. */
  async function slowScores(page: Page) {
    const release: (() => void)[] = [];
    await page.route(/\/rest\/v1\/rpc\/record_round_score$/, async (route) => {
      await new Promise<void>((done) => release.push(done));
      await route.fallback();
    });
    return release;
  }

  test('an earlier rush’s reply that comes first doesn’t stand in for this rush’s', async ({
    page,
  }) => {
    const { db } = await player(page);
    const release = await slowScores(page);
    db.fail.answer_challenge.push('never arrived');
    await takeOn(page);
    await rush(page);
    await page.getByRole('button', { name: 'Rush again' }).click();
    await rush(page);
    await expect.poll(() => release.length).toBe(2);

    release[0]?.();
    await expect.poll(() => db.calls.length).toBe(2);
    release[1]?.();
    await expect(answered(page, 534, 66)).toBeVisible();
    await expect(page.getByText(MISSED)).toHaveCount(0);
    await expect(sendAgain(page)).toHaveCount(0);
    expect(db.answers[0]?.session).toBe(db.calls[2]?.args.p_session);
  });

  test('an earlier rush’s reply that comes last doesn’t replace this rush’s', async ({ page }) => {
    const { db } = await player(page);
    const release = await slowScores(page);
    await takeOn(page);
    await rush(page);
    await page.getByRole('button', { name: 'Rush again' }).click();
    await rush(page);
    await expect.poll(() => release.length).toBe(2);

    release[1]?.();
    await expect(answered(page, 534, 66)).toBeVisible();
    // The earlier rush now finds no challenge taken on, so it only records its score.
    release[0]?.();
    await expect.poll(() => db.calls.length).toBe(3);
    // Nothing is meant to change, so there is no signal: give the app time to get it wrong.
    await page.waitForTimeout(1000);
    await expect(answered(page, 534, 66)).toBeVisible();
    await expect(page.getByText(CLOSED)).toHaveCount(0);
  });

  test('a round without a challenge whose score call fails shows nothing new', async ({ page }) => {
    const { db } = await player(page);
    db.fail.record_round_score.push('never arrived');
    const failed = page.waitForEvent('requestfailed', (r) =>
      r.url().endsWith('record_round_score'),
    );
    await page.goto('/signal-tower?open=rush&run=short');
    await rush(page);
    await failed;
    // Nothing is meant to appear, so there is no signal: give the app time to show something.
    await page.waitForTimeout(1000);
    await expect(page.getByRole('button', { name: 'Rush again' })).toBeVisible();
    await expect(page.getByText(/challenge|get through|Send it again/i)).toHaveCount(0);
    expect(db.calls).toHaveLength(1);
  });
});

test.describe('a challenge taken on stays with its account (#1377)', () => {
  const OTHER = '00000000-0000-0000-0000-0000000000a9';

  /** Takes it on, signs out by Settings, and signs in on the same tab. */
  async function signInAgain(page: Page, id: string) {
    await takeOn(page);
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/welcome\/$/);
    // A sign-in takes a moment, so the wait below has to be for the sign-in itself (#1377).
    await page.route(/\/auth\/v1\/token\?grant_type=password/, async (route) => {
      await new Promise((done) => setTimeout(done, 500));
      await route.fulfill({ json: fakeSession(id) });
    });
    await page.goto('/login');
    await page.getByLabel('Email').fill('next@example.com');
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    // Not the button: it reads “Signing in…” from the press on, and leaving then stops the sign-in.
    await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0);
    await page.goto('/signal-tower?open=rush&run=short');
    await rush(page);
  }

  test('another account that signs in on the tab hears nothing of it', async ({ page }) => {
    const { db, challenge } = await player(page);
    // The database refuses an answer to someone else’s challenge as closed.
    await page.route(/answer_challenge$/, (route) => {
      challenge.state = 'expired';
      return route.fallback();
    });
    await signInAgain(page, OTHER);
    await expect.poll(() => db.calls.length).toBe(1);
    await expect(offer(page)).toBeVisible();
    // Nothing is meant to appear, so there is no signal: give the app time to show something.
    await page.waitForTimeout(1000);
    await expect(page.getByText(/Basma’s|get through/)).toHaveCount(0);
    expect(db.calls.map((c) => c.fn)).toEqual(['record_round_score']);
  });

  test('switching to another account and back keeps it', async ({ page }) => {
    const { db } = await player(page);
    await page.addInitScript(
      ([key, token, id]) => {
        if (sessionStorage.getItem('kept-seeded')) return;
        const kept = { userId: id, name: 'Keeper', access_token: token, refresh_token: 'r-keeper' };
        localStorage.setItem(key, JSON.stringify(kept));
        sessionStorage.setItem('kept-seeded', '1');
      },
      [KEPT, keeperToken, KEEPER_ID] as const,
    );
    // Null while the page is reloading.
    const who = () =>
      page
        .evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.user?.id, CURRENT)
        .catch(() => null);
    await takeOn(page);
    for (const [name, id] of [
      ['Keeper', KEEPER_ID],
      ['Adam', ME],
    ] as const) {
      await page.goto('/settings');
      await page.getByRole('button', { name: `Switch to ${name}` }).click();
      await expect.poll(who).toBe(id);
      // The switch then loads the square itself; a goto before that is cut off by it.
      await expect(page).toHaveURL('/');
    }
    await page.goto('/signal-tower?open=rush&run=short');
    await rush(page);
    await expect(answered(page, 534, 66)).toBeVisible();
    expect(db.answers).toHaveLength(1);
  });

  test('the same account that signs back in still answers it', async ({ page }) => {
    const { db } = await player(page);
    await signInAgain(page, ME);
    await expect(answered(page, 534, 66)).toBeVisible();
    expect(db.answers).toHaveLength(1);
  });
});

/** Each is all there: inside the result’s board and the screen, and nothing scrolls sideways. */
async function whole(...parts: Locator[]) {
  for (const part of parts) {
    await part.scrollIntoViewIfNeeded();
    const faults = await part.evaluate((el) => {
      const found: string[] = [];
      const box = el.getBoundingClientRect();
      const board = el.closest('.words__result')?.getBoundingClientRect();
      if (!board) return ['not on the result’s board'];
      if (
        box.left < Math.max(0, board.left) - 1 ||
        box.right > Math.min(innerWidth, board.right) + 1
      )
        found.push('past the edge');
      const text = document.createRange();
      text.selectNodeContents(el);
      for (const line of text.getClientRects())
        if (
          line.left < box.left - 1 ||
          line.right > box.right + 1 ||
          line.top < box.top - 4 ||
          line.bottom > box.bottom + 4
        )
          found.push('its words spill');
      for (let at: Element | null = el; at; at = at.parentElement)
        if (at.clientWidth && at.scrollWidth > at.clientWidth + 1)
          if (at === document.documentElement || getComputedStyle(at).overflowX !== 'visible')
            found.push(`sideways: ${at.className || at.tagName}`);
      return found;
    });
    expect(faults, await part.innerText()).toEqual([]);
  }
}

test.describe('sending again on a small phone with large text (#1377)', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

  test('the lines are whole, a double tap sends once, and the keyboard keeps its place', async ({
    page,
  }) => {
    // The longest name the app shows (40), with nowhere to break it.
    const name = 'Basm'.padEnd(40, 'a');
    const { db } = await player(page, 'rush', name);
    const missed = says(page, `Your answer to ${name}’s challenge didn’t get through.`);
    const done = says(page, `You answered ${name}’s challenge: ${name} 534, you 66.`);
    db.fail.record_round_score.push('never arrived', 'never arrived');
    await takeOn(page);
    await rush(page);
    // 200% text: the root is 112.5% of the browser's size, so twice that is 225%.
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await page.evaluate(() => document.fonts.ready);
    await expect(missed).toBeVisible();
    await whole(missed, sendAgain(page));

    let release = () => {};
    const slowLine = () => (db.hold = new Promise<void>((done) => (release = done)));

    await test.step('a double tap sends once', async () => {
      slowLine();
      const box = await sendAgain(page).boundingBox();
      if (!box) throw new Error('no button on screen');
      const spot = [box.x + box.width / 2, box.y + box.height / 2] as const;
      await page.touchscreen.tap(...spot);
      await page.touchscreen.tap(...spot);
      const sending = page.getByRole('button', { name: 'Sending…' });
      await expect(sending).toBeVisible();
      await whole(sending);
      release();
      await expect(says(page, STILL)).toBeVisible();
      expect(db.calls.map((c) => c.fn)).toEqual(['record_round_score', 'record_round_score']);
      await whole(says(page, STILL), sendAgain(page));
    });

    await test.step('by keyboard, the place is kept while it sends and after', async () => {
      slowLine();
      await sendAgain(page).focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('button', { name: 'Sending…' })).toBeFocused();
      release();
      await expect(done).toBeVisible();
      await expect(sendAgain(page)).toHaveCount(0);
      await keptPlace(page);
      await whole(done);
      expect(db.answers).toHaveLength(1);
      await offer(page).click();
      await whole(page.locator('.challenge-offer__friends').getByRole('button', { name }));
    });
  });

  test('a challenge closed meanwhile: the line and its link are whole, with the place kept', async ({
    page,
  }) => {
    const { db, challenge } = await player(page);
    db.fail.answer_challenge.push('never arrived');
    await takeOn(page);
    await rush(page);
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await page.evaluate(() => document.fonts.ready);
    await expect(says(page, MISSED)).toBeVisible();

    await test.step('by keyboard, the focus goes to the line, and Tab to its link', async () => {
      challenge.state = 'declined';
      await sendAgain(page).focus();
      await page.keyboard.press('Enter');
      await expect(says(page, CLOSED)).toBeFocused();
      const link = says(page, CLOSED).getByRole('link', { name: 'See it in the Arena' });
      await whole(says(page, CLOSED), link);
      await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
    });
  });
});

test.describe('a round too old to send, on a small phone with large text (#1377)', () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true });

  for (const [kind, play, next] of [
    ['rush', rush, 'rush'],
    ['words', codebook, 'Codebook round'],
  ] as const) {
    test(`past 15 minutes the ${next} says so, in whole lines`, async ({ page }) => {
      await page.clock.install();
      const { db } = await player(page, kind);
      db.fail.record_round_score.push('never arrived');
      await takeOn(page, kind);
      await play(page);
      await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
      await page.evaluate(() => document.fonts.ready);
      await expect(says(page, MISSED)).toBeVisible();

      db.tooOld = true;
      await page.clock.fastForward('16:00');
      await sendAgain(page).click();
      const old = says(
        page,
        `This round is too old to send now. Basma’s challenge is still open: your next ${next} here answers it.`,
      );
      await expect(old).toBeVisible();
      await expect(sendAgain(page)).toHaveCount(0);
      await expect(offer(page)).toHaveCount(0);
      await whole(old);
    });
  }
});
