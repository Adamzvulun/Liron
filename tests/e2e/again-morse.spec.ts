import type { Page } from '@playwright/test';
import { expect, lineEndsSoon, pastDoubleTap, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, listenForMorse, morseRuns, signedIn } from './fake-supabase.ts';
import characters from '../../content/morse/characters.json' with { type: 'json' };
import { RAMP_SECONDS } from '../../src/subjects/morse/player.ts';
import { MORSE_ROAD, MORSE_ROAD_CHAPTERS, morseSeed } from '../../src/subjects/morse/road.ts';

// Playing a finished lesson again in the Signal Tower (#1534): it opens from the journey, ends with
// the two ways on, and leaves the saved progress as it was. One kind is enough: every kind saves
// through the same guard (src/core/road/replay.test.ts), and core's part is replay.spec.ts's.

const BY_CODE = new Map(characters.items.map((i) => [i.data.code, i.data.char]));

/**
 * Standing at Lamp L (step 14), one good run behind it: a run that counted would light T's
 * successor, and a trial that counted would light a lamp for free. The player plays at 22 wpm.
 */
const ON_THE_STAIR = {
  ...(morseSeed(13) as object),
  met: [...'KMURESNAPT'],
  recent: [1],
  lastRunAt: new Date().toISOString(),
  charWpm: 22,
  rungs: [22],
};
const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Every write the fake backend is sent. Reads are left out by name, so a new write shows up. */
function writes(page: Page) {
  const reads =
    /^(today_status|todays_contracts|market_today|can_invite|is_content_licensee|admin_listed|fellowship(_[a-z]+)?|my_[a-z_]+|home_of)$/;
  const sent: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(FAKE_SUPABASE_URL) || ['GET', 'HEAD', 'OPTIONS'].includes(r.method()))
      return;
    const path = new URL(r.url()).pathname;
    const rpc = path.replace('/rest/v1/rpc/', '');
    // Signing in: the session and the device's time zone.
    if (reads.test(rpc) || rpc === 'set_time_zone' || path === '/auth/v1/token') return;
    if (path.startsWith('/storage/v1/object/sign/')) return;
    const a = (r.postDataJSON() ?? {}) as { p_xp?: number; p_minutes?: number };
    const minutesOnly = rpc === 'record_progress' && a.p_xp === 0 && (a.p_minutes ?? 0) > 0;
    sent.push(minutesOnly ? 'minutes' : `${rpc} ${r.postData() ?? ''}`);
  });
  return sent;
}

/** The saved state as the database holds it, not as the app reads it. */
const savedState = (page: Page) =>
  page.evaluate(
    async (url) => ((await (await fetch(url)).json()) as { state: unknown }[])[0]?.state,
    `${FAKE_SUPABASE_URL}/rest/v1/subject_progress?select=state&subject_id=eq.morse`,
  );

/** Seconds after which a line of Morse ends. */
const LINE_ENDS = 2;

/** Presses the card’s own first button: what begins it. */
async function begin(page: Page) {
  await pastDoubleTap(page);
  await main(page)
    .getByRole('button')
    .filter({ hasNotText: /^←/ })
    // The message icon stands on every screen (#1555).
    .and(page.locator(':not(.message-icon)'))
    .first()
    .click();
}

/** What has played so far, each stretch as its characters (“+” for a prosign with no letter). */
const played = async (page: Page, wpm: number) =>
  (await morseRuns(page, 1.2 / wpm)).map((run) => run.map((c) => BY_CODE.get(c) ?? '+'));

/** Begins a copy run and checks what it plays; returns the characters. */
async function hearRun(page: Page, letters: string) {
  const before = (await played(page, 22)).length;
  await begin(page);
  await expect(page.locator('.lesson__pad .lesson__key')).toHaveText([...letters]);
  await expect.poll(async () => (await played(page, 22)).length).toBeGreaterThan(before);
  const run = (await played(page, 22)).at(-1) ?? [];
  expect([...new Set(run)].sort(), 'the letters of that day, no more').toEqual([...letters].sort());
  // At the speed the player has now: the shortest tone is one dit.
  const dit = await page.evaluate(() => {
    const keys = (window as unknown as { __keys: { ups: number[]; downs: number[] }[] }).__keys;
    const last = keys.filter((k) => k.ups.length >= 5).at(-1);
    return Math.min(...(last?.ups ?? []).map((up, i) => (last?.downs[i] ?? 0) - up));
  });
  expect(dit + RAMP_SECONDS).toBeCloseTo(1.2 / 22, 3);
  return run;
}

const type = (page: Page, keys: string[]) =>
  page.evaluate((keys) => {
    for (const key of keys)
      window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  }, keys);

const stepOf = (id: string) => {
  const step = MORSE_ROAD.find((s) => s.id === id);
  if (!step) throw new Error(`no step ${id}`);
  return step;
};

/** The tower’s journey, the step’s chapter open. */
async function journeyAt(page: Page, id: string, state: object) {
  await page.clock.install();
  await listenForMorse(page);
  await lineEndsSoon(page, LINE_ENDS);
  await signedIn(page, [], [], state);
  await page.goto('/signal-tower');
  await page.getByRole('button', { name: /^Chapter \d+: / }).click();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: /·\s*your journey$/ }).click();
  await expect(page.getByRole('region', { name: 'Your journey' })).toContainText('The Silent');
  const n = stepOf(id).chapter;
  const row = button(page, `Chapter ${n}: ${MORSE_ROAD_CHAPTERS[n - 1]?.title ?? ''}`);
  await pastDoubleTap(page);
  if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click();
}

const rowButton = (page: Page, id: string) => button(page, `Play again: ${stepOf(id).title}`);

async function playAgain(page: Page, id: string) {
  await expect(rowButton(page, id)).toBeVisible();
  await pastDoubleTap(page);
  await rowButton(page, id).click();
}

/** Back on the journey: the step’s row in sight, its button focused. */
async function atRow(page: Page, id: string) {
  await expect(rowButton(page, id)).toBeFocused();
  await expect(rowButton(page, id)).toBeInViewport();
  await expect(page.getByText(/^Playing again/)).toHaveCount(0);
  await pastDoubleTap(page);
}

/** Every button on the screen under the way back. */
const buttons = async (page: Page) =>
  (
    await main(page)
      .getByRole('button')
      // The message icon stands on every screen (#1555).
      .and(page.locator(':not(.message-icon)'))
      .evaluateAll((all) =>
        all.map((b) => b.getAttribute('aria-label') ?? (b as HTMLElement).innerText),
      )
  ).filter((name) => !name.startsWith('←'));

/** Nothing on the first card counts, costs or leads elsewhere. */
async function firstCard(page: Page, heading: RegExp) {
  await expect(main(page).getByRole('heading', { name: heading })).toBeVisible();
  await expect(page.getByText('Playing again: your road stays where it is.')).toBeVisible();
  await expect(button(page, '← Your journey')).toBeVisible();
  await expect.poll(() => buttons(page), 'one button, to begin').toHaveLength(1);
  const text = await main(page).innerText();
  expect(text).not.toMatch(
    /\bXP\b|passed|to pass|\bopen(s|ed)?\b|will open|\blit\b|\blights? (a|the) |\bearn|\brank\b/i,
  );
  // Nor a number still to reach, a count of runs or a warm-up.
  expect(text).not.toMatch(
    /\d+\s?%|\d+ of them|\d+ of \d+|in a row|runs? done|warm-?up|\bmust\b|or faster/i,
  );
}

/** The end: “Session done”, the score, a line and the two ways on. */
async function endCard(page: Page) {
  await expect(main(page).getByText('Session done', { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await expect(main(page).getByText('100%', { exact: true }).first()).toBeVisible();
  await expect(
    main(page).getByText('Sharp. Those letters are settling in.', { exact: true }),
  ).toBeVisible();
  await expect(main(page).locator('.btn--main')).toHaveText(['Back to your journey']);
  await expect.poll(() => buttons(page)).toEqual(['Back to your journey', 'Play again']);
  await expect(main(page).getByRole('link')).toHaveCount(0);
  const text = await main(page).innerText();
  expect(text).not.toMatch(
    /\bXP\b|passed|to pass|\bopen(s|ed)?\b|\b(un)?lit\b|\blights? (a|the) |\bgate\b|\bearn|\brank\b/i,
  );
  expect(text).not.toMatch(/90%|in a row|one more|is next|new chapter|or faster|\bneeds \d/i);
}

test('a lamp played again: only its minutes are saved, and both ways back lead to its row', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const sent = writes(page);
  await journeyAt(page, 'lamp:R', ON_THE_STAIR);
  const before = await savedState(page);
  expect(before).toEqual(ON_THE_STAIR);

  await test.step('played right to the end', async () => {
    await playAgain(page, 'lamp:R');
    await firstCard(page, /\bR\b/);
    const run = await hearRun(page, 'KMUR');
    await type(page, run);
    await endCard(page);
    await expect.poll(() => sent).toEqual(['minutes']);
    expect(await savedState(page)).toEqual(before);
  });

  await test.step('“Play again” starts afresh, and the way back', async () => {
    await pastDoubleTap(page);
    await button(page, 'Play again').click();
    await firstCard(page, /\bR\b/);
    await expect(page.getByText('Session done')).toHaveCount(0);
    await begin(page);
    await expect(page.getByText('Your copy appears here')).toBeVisible();
    await pastDoubleTap(page);
    await button(page, '← Your journey').click();
    await atRow(page, 'lamp:R');
  });

  await test.step('left in the middle by the browser’s back', async () => {
    await playAgain(page, 'lamp:R');
    const run = await hearRun(page, 'KMUR');
    await type(page, run.slice(0, 3));
    // A round under way asks first, played again or not (#1416).
    await page.goBack();
    await expect(page.getByText(/go back again to leave/i)).toBeVisible();
    await pastDoubleTap(page);
    await page.goBack();
    await atRow(page, 'lamp:R');
    // Past where the line left playing would have ended, and saved.
    await page.waitForTimeout((LINE_ENDS + 1.5) * 1000);
    expect(sent).toEqual(['minutes']);
    expect(await savedState(page)).toEqual(before);
  });
});
