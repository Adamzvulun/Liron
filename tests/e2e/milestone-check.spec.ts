import type { Locator, Page } from '@playwright/test';
import { MORSE_CHARS } from '../../src/subjects/morse/code.ts';
import { expect, leftBeforeTheMiss, removedByRelease, lineEndsSoon, test } from './fixtures.ts';
import { deckWord, signedIn, type SubjectCall } from './fake-supabase.ts';
import corePack from '../../content/arabic/core-words.json' with { type: 'json' };
import { arabicSeed } from '../../src/subjects/arabic/road.ts';
import { openQuests } from './quests.ts';

const ALL = MORSE_CHARS.map((c) => c.char);
const morse = {
  unlocked: ALL.length,
  met: ALL,
  trials: [1],
  runs: 3,
  charWpm: 25,
  effWpm: 25,
  rungs: [22, 25],
};

test.describe('the milestone check (#517)', () => {
  test('a check whose questions a release moved can be taken after one reload (#990)', async ({
    page,
  }) => {
    await signedIn(page, [], [], morse, [], { milestone: { checks: [], saved: [] } });
    const seen = await removedByRelease(page, '**/assets/milestone-*.js');
    await page.goto('/house#ledger');
    const take = page.getByRole('button', { name: 'Take the check' });
    await take.click();
    await expect.poll(() => seen.loads).toBe(2);
    await take.click();
    await expect(page.getByText('Signal Tower: can you?')).toBeVisible();
    expect(seen.loads).toBe(2);
  });

  test('a check left before its questions went missing doesn’t reload the room (#990)', async ({
    page,
  }) => {
    await signedIn(page, [], [], morse, [], { milestone: { checks: [], saved: [] } });
    await page.goto('/house#ledger');
    const take = page.getByRole('button', { name: 'Take the check' });
    await take.waitFor();
    await leftBeforeTheMiss(page, '**/assets/milestone-*.js', {
      open: () => take.click(),
      leave: () => page.getByText('← Back to the room').click(),
    });
  });

  test('one check: six answers, a Long Copy probe, a saved row, a new point, no rating', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const calls: SubjectCall[] = [];
    const saved: { subject: string; answers: number[]; probe: number | null }[] = [];
    await signedIn(page, [], calls, morse, [], {
      milestone: { checks: [], saved },
    });
    // The Long Copy probe is asked about here, not listened to.
    await lineEndsSoon(page, 1);
    await page.goto('/house#ledger');
    const check = page.getByRole('region', { name: 'The milestone check' });
    await check.getByRole('button', { name: 'Take the check' }).click();
    // Both roads are started (the fake serves one state to every guild); the Arabic deck isn't
    // served here, so its probe has nothing to ask.
    await expect(page.getByRole('region', { name: 'Caravanserai' })).toContainText('Step 2 of');
    for (const place of ['Signal Tower', 'Caravanserai']) {
      await expect(check.getByText(`${place}: can you?`)).toBeVisible();
      await expect(check.locator('fieldset')).toHaveCount(6);
      if (process.env.SHOT_FORM && place === 'Signal Tower')
        await check.screenshot({ path: process.env.SHOT_FORM });
      await expect(check.getByRole('button', { name: 'Next: show it' })).toBeDisabled();
      for (const fieldset of await check.locator('fieldset').all()) {
        await fieldset.getByRole('radio', { name: 'With help' }).check({ force: true });
      }
      await check.getByRole('button', { name: 'Next: show it' }).click();
      if (place === 'Signal Tower') {
        await expect(page.getByText('What did it say?')).toBeVisible({ timeout: 90_000 });
        for (const fieldset of await page.locator('fieldset').all()) {
          await fieldset.getByRole('radio').first().check({ force: true });
        }
        await page.getByRole('button', { name: 'Answer it' }).click();
      }
    }
    await expect(check.getByText(/Finished/)).toBeVisible();
    expect(saved.map((r) => r.subject)).toEqual(['morse', 'arabic']);
    expect(saved[0]?.probe).toBeGreaterThanOrEqual(0);
    // The fake serves an empty deck, so Arabic has nothing to ask and saves without a probe.
    expect(saved[1]).toMatchObject({ answers: [1, 1, 1, 1, 1, 1], probe: null });
    // The probe is a measurement: no result, review or session was saved.
    expect(calls.filter((c) => /record_result|record_review|save_session/.test(c.rpc))).toEqual([]);
    // The ledger now draws the check as a point, with the answers next to it.
    const tower = page.getByRole('region', { name: 'Signal Tower' });
    await expect(tower.getByText('Milestone checks')).toBeVisible();
    await expect(tower.getByText(/0 yes, 6 with help, 0 not yet; probe \d+%/)).toBeVisible();
    await expect(tower.locator('circle')).toHaveCount(1);
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true });
  });

  test('the compass offers it 28 days after the first practice, once', async ({ page }) => {
    await signedIn(page, [], [], morse, [], {
      ledger: { days: [{ day: '2020-01-01', minutes: 10 }] },
      milestone: { checks: [], saved: [] },
    });
    await page.goto('/');
    // The check comes after the guilds' lines, in the full list.
    await openQuests(page);
    await expect(
      page
        .getByText(/take the milestone check/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await page.reload();
    await expect(page.getByText(/take the milestone check/)).toHaveCount(0);
  });
});

// ------------------------------------------------ what the plays left in the check (#1700)
// 14, 15, 17, 18 and the end's line. Written before the code.

const onPhone = () => test.info().project.name === 'phone';
const played = { unlocked: 3, met: ['K', 'M', 'U'], runs: 2 };
/** The first chapter's words, each under an Arabic of its own, so a test can answer rightly. */
const FIRST = corePack.items[0]?.data.words ?? [];
const LETTERS = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';
const arabicOf = (i: number) => `${LETTERS[i % 28]}${LETTERS[Math.floor(i / 28) + 1]}م`;
const meaning = new Map(FIRST.map((w, i) => [arabicOf(i), w.gloss]));
const words = FIRST.map((w, i) => ({
  ...deckWord(i + 1, arabicOf(i), w.gloss),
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

type Saved = { subject: string; answers: number[]; probe: number | null };

/** A press of its own, not the second of a double tap (useDialogFocus.ts holds those 500 ms). */
const aMoment = (page: Page) => page.waitForTimeout(600);
const press = (page: Page, x: number, y: number) =>
  onPhone() ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
/** A spot near the left of a button: the first choice starts there on every question. */
async function spot(at: Locator) {
  await at.scrollIntoViewIfNeeded();
  const box = (await at.boundingBox()) as { x: number; y: number; height: number };
  return [box.x + 12, box.y + box.height / 2] as const;
}

/** The ledger of a player on both roads, the check not yet taken. */
async function ledger(page: Page, state: object = played, saved: Saved[] = []) {
  await signedIn(page, [], [], state, state === readers ? words : [], {
    milestone: { checks: [], saved },
  });
  await page.goto('/house#ledger');
  const check = page.getByRole('region', { name: 'The milestone check' });
  await expect(check.getByRole('button', { name: 'Take the check' })).toBeVisible();
  return check;
}
/** The six statements of the guild in view, and on to its “show it”. */
async function statements(check: Locator, place: string) {
  await aMoment(check.page());
  await expect(check.getByText(`${place}: can you?`)).toBeVisible();
  await expect(check.locator('fieldset')).toHaveCount(6);
  for (const fieldset of await check.locator('fieldset').all()) {
    await fieldset.getByRole('radio', { name: 'With help' }).check({ force: true });
  }
  await check.getByRole('button', { name: 'Next: show it' }).click();
}
async function leaveIt(check: Locator) {
  await aMoment(check.page());
  await check.getByRole('button', { name: 'Leave' }).click();
}
/** To the Caravanserai’s first word, the Signal Tower left. */
async function atTheWords(page: Page, saved: Saved[] = []) {
  const check = await ledger(page, readers, saved);
  await check.getByRole('button', { name: 'Take the check' }).click();
  await statements(check, 'Signal Tower');
  await expect(check.getByText(/The Long Copy/)).toBeVisible();
  await leaveIt(check);
  await statements(check, 'Caravanserai');
  const choices = check.getByRole('group', { name: 'Choices' }).getByRole('button');
  await expect(choices.first()).toBeVisible();
  await aMoment(page);
  return { check, choices, kicker: check.getByText(/^Read · \d of 6$/) };
}
/** The right choice of the word in view. */
async function right(check: Locator) {
  const word = (await check.locator('.milestone__word').innerText()).trim();
  return check.getByRole('button', { name: meaning.get(word) as string, exact: true });
}

test.describe('the check, pressed in a hurry (#1700)', () => {
  test('a double tap on a choice answers one word (14)', async ({ page }) => {
    const { choices, kicker } = await atTheWords(page);
    const [x, y] = await spot(choices.first());
    await press(page, x, y);
    await expect(kicker).toHaveText('Read · 2 of 6');
    await aMoment(page);
    await press(page, x, y);
    await page.waitForTimeout(100);
    await press(page, x, y);
    await expect(kicker).toHaveText('Read · 3 of 6');
    await aMoment(page);
    await press(page, x, y);
    await expect(kicker).toHaveText('Read · 4 of 6');
  });

  test('presses on the last word while its save is on the way save it once (14)', async ({
    page,
  }) => {
    const saved: Saved[] = [];
    const { check, kicker } = await atTheWords(page, saved);
    const held: (() => void)[] = [];
    let free = false;
    await page.route('**/rest/v1/rpc/save_milestone_check', async (route) => {
      if (!free) await new Promise<void>((go) => held.push(go));
      await route.fallback();
    });
    for (let n = 1; n < 6; n++) {
      await expect(kicker).toHaveText(`Read · ${n} of 6`);
      await (await right(check)).click();
      await aMoment(page);
    }
    await expect(kicker).toHaveText('Read · 6 of 6');
    const [x, y] = await spot(await right(check));
    // A double tap, then a slower press: nothing seems to have happened yet.
    await press(page, x, y);
    await page.waitForTimeout(100);
    await press(page, x, y);
    await page.waitForTimeout(600);
    await press(page, x, y);
    await expect.poll(() => held.length).toBeGreaterThan(0);
    free = true;
    for (const go of held.splice(0)) go();
    const end = check.getByText(/^Finished/);
    await expect(end).toBeVisible();
    await aMoment(page);
    expect(saved).toEqual([{ subject: 'arabic', answers: [1, 1, 1, 1, 1, 1], probe: 100 }]);
    // One was saved, so the end still points at the ledger.
    await expect(end).toContainText('on the ledger');
  });

  test('the Long Copy answered while its save is on the way saves once, and stays (14)', async ({
    page,
  }) => {
    const saved: Saved[] = [];
    await lineEndsSoon(page, 1);
    const check = await ledger(page, played, saved);
    const held: (() => void)[] = [];
    await page.route('**/rest/v1/rpc/save_milestone_check', async (route) => {
      await new Promise<void>((go) => held.push(go));
      await route.fallback();
    });
    await check.getByRole('button', { name: 'Take the check' }).click();
    await statements(check, 'Signal Tower');
    await expect(check.getByText('What did it say?')).toBeVisible({ timeout: 40_000 });
    for (const fieldset of await check.locator('fieldset').all())
      await fieldset.getByRole('radio').first().check({ force: true });
    const answer = check.getByRole('button', { name: 'Answer it' });
    await aMoment(page);
    await answer.click();
    await expect.poll(() => held.length).toBe(1);
    await aMoment(page);
    await answer.click({ force: true });
    await check.getByRole('button', { name: 'Leave' }).click({ force: true });
    await aMoment(page);
    expect(held.length, 'saves on the way').toBe(1);
    await expect(answer).toHaveAttribute('aria-disabled', 'true');
    for (const go of held.splice(0)) go();
    await expect(check.getByText('Caravanserai: can you?')).toBeVisible();
    expect(saved.map((r) => r.subject)).toEqual(['morse']);
  });

  /** Holds every save of a check until it is let go. */
  async function heldSaves(page: Page) {
    const held: (() => void)[] = [];
    await page.route('**/rest/v1/rpc/save_milestone_check', async (route) => {
      await new Promise<void>((go) => held.push(go));
      await route.fallback();
    });
    return held;
  }

  test('a guild with no words to ask, saved slowly, offers no press that does nothing (14)', async ({
    page,
  }) => {
    await page.clock.install();
    const saved: Saved[] = [];
    // The fake’s deck is empty here: the Caravanserai has nothing to ask and saves at once.
    const check = await ledger(page, played, saved);
    const held = await heldSaves(page);
    await check.getByRole('button', { name: 'Take the check' }).click();
    await statements(check, 'Signal Tower');
    await expect(check.getByText(/The Long Copy/)).toBeVisible();
    await leaveIt(check);
    await statements(check, 'Caravanserai');
    await expect.poll(() => held.length).toBe(1);
    // LATE_AFTER_MS (src/core/ui/PlaceWait.tsx) and a little.
    await page.clock.fastForward(11_000);
    await expect(check.getByText('Setting out the words…')).toHaveCount(0);
    await expect(check.getByRole('button', { name: /Leave|Try again/ })).toHaveCount(0);
    for (const go of held.splice(0)) go();
    await expect(check.getByText(/^Finished/)).toBeVisible();
    expect(saved.map((r) => r.subject)).toEqual(['arabic']);
  });

  test('a slow save says “Saving…”, and the keyboard keeps its place (14)', async ({ page }) => {
    const { check, kicker } = await atTheWords(page);
    const held = await heldSaves(page);
    const saving = check.getByRole('status').filter({ hasText: 'Saving…' });
    for (let n = 1; n < 6; n++) {
      await expect(kicker).toHaveText(`Read · ${n} of 6`);
      await (await right(check)).click();
      await aMoment(page);
    }
    await expect(saving).toHaveCount(0);
    const last = await right(check);
    await last.press('Enter');
    await expect(saving).toBeVisible();
    await expect(last).toBeFocused();
    if (process.env.SHOT_SAVING) await page.screenshot({ path: process.env.SHOT_SAVING });
    for (const go of held.splice(0)) go();
    await expect(check.getByText(/^Finished/)).toBeVisible();
    await expect(saving).toHaveCount(0);
  });

  /** To the Long Copy’s questions, or its field, with every save held. */
  async function atTheLongCopy(page: Page, state: object = played) {
    await lineEndsSoon(page, 1);
    const check = await ledger(page, state);
    await heldSaves(page);
    await check.getByRole('button', { name: 'Take the check' }).click();
    await statements(check, 'Signal Tower');
    await expect(check.getByText(/The Long Copy/)).toBeVisible();
    return check;
  }

  test('while its save is on the way, the Long Copy’s answers stay as sent, and “Saving…” is in sight (14)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const check = await atTheLongCopy(page);
    await expect(check.getByText('What did it say?')).toBeVisible({ timeout: 40_000 });
    const fieldsets = await check.locator('fieldset').all();
    for (const fieldset of fieldsets)
      await fieldset.getByRole('radio').first().check({ force: true });
    const answer = check.getByRole('button', { name: 'Answer it' });
    await aMoment(page);
    await answer.press('Enter');
    const saving = check.getByText('Saving…');
    await expect(saving).toBeInViewport({ ratio: 0.99 });
    await expect(answer).toBeFocused();
    const other = check.locator('fieldset').first().getByRole('radio').nth(1);
    await expect(other).toHaveAttribute('aria-disabled', 'true');
    await other.click({ force: true });
    await expect(other).not.toBeChecked();
    await expect(check.locator('fieldset').first().getByRole('radio').first()).toBeChecked();
  });

  test('while its save is on the way, the typed copy can’t be edited (14)', async ({ page }) => {
    // From 28 wpm the line is typed.
    const check = await atTheLongCopy(page, {
      ...morse,
      charWpm: 28,
      effWpm: 28,
      rungs: [22, 25, 28],
    });
    const field = check.getByRole('textbox');
    await field.fill('CQ');
    const done = check.getByRole('button', { name: 'Done' });
    await expect(done).toBeEnabled({ timeout: 40_000 });
    await aMoment(page);
    await done.click();
    await expect(check.getByText('Saving…')).toBeVisible();
    await expect(field).toHaveAttribute('readonly', '');
    await expect(field).toHaveValue('CQ');
  });

  test('the ring on a new word goes round the word, with no notch (14)', async ({ page }) => {
    const { check, choices, kicker } = await atTheWords(page);
    await choices.first().press('Enter');
    await expect(kicker).toHaveText('Read · 2 of 6');
    const word = check.locator('.milestone__word');
    await expect(word).toBeFocused();
    const ring = await word.evaluate((p) => {
      const box = p.getBoundingClientRect();
      const ink = (p.firstElementChild as HTMLElement).getBoundingClientRect();
      return {
        style: getComputedStyle(p).outlineStyle,
        // What reaches past the box is what the ring bends round.
        past: Math.max(0, box.top - ink.top, ink.bottom - box.bottom),
        share: box.width / (p.parentElement as HTMLElement).getBoundingClientRect().width,
      };
    });
    expect(ring).toMatchObject({ style: 'solid', past: 0 });
    expect(ring.share, 'the ring’s share of the check’s width').toBeLessThan(0.6);
  });

  test('Enter on a choice answers one word, and the keyboard keeps its place (14)', async ({
    page,
  }) => {
    const { check, choices, kicker } = await atTheWords(page);
    await choices.first().focus();
    for (let n = 2; n <= 4; n++) {
      await page.keyboard.press('Enter');
      await expect(kicker).toHaveText(`Read · ${n} of 6`);
      await expect
        .poll(
          () => check.evaluate((c) => c.contains(document.activeElement)),
          `after word ${n - 1}, the keyboard’s place is in the check`,
        )
        .toBe(true);
      await aMoment(page);
      await choices.first().focus();
    }
  });

  test('a held Enter on a choice answers one word (14)', async ({ page }) => {
    const { choices, kicker } = await atTheWords(page);
    await choices.first().focus();
    // Down again with no release between: the key repeating.
    for (let i = 0; i < 4; i++) await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await expect(kicker).toHaveText('Read · 2 of 6');
  });

  for (const button of ['Take the check', 'Take it again']) {
    test(`a double tap on “${button}” picks no answer (15)`, async ({ page }) => {
      test.skip(!onPhone(), 'a phone');
      const check = await ledger(page);
      if (button === 'Take it again') {
        await check.getByRole('button', { name: 'Take the check' }).click();
        await statements(check, 'Signal Tower');
        await expect(check.getByText(/The Long Copy/)).toBeVisible();
        await leaveIt(check);
        // The fake’s deck is empty here: the Caravanserai has no words to ask, and finishes.
        await statements(check, 'Caravanserai');
        await expect(check.getByText(/^Finished/)).toBeVisible();
        await aMoment(page);
      }
      const [x, y] = await spot(check.getByRole('button', { name: button }));
      await press(page, x, y);
      // The statement comes under the finger, wherever the layout would put it.
      await check
        .locator('fieldset')
        .first()
        .locator('label')
        .last()
        .evaluate(
          (el, [x, y]) => {
            Object.assign((el as HTMLElement).style, {
              position: 'fixed',
              left: `${x - 10}px`,
              top: `${y - 10}px`,
              zIndex: '99',
            });
          },
          [x, y] as const,
        );
      await press(page, x, y);
      await expect(check.locator('fieldset')).toHaveCount(6);
      await expect(check.locator('input:checked')).toHaveCount(0);
    });
  }
});

test.describe('the check, on the screen (#1700)', () => {
  test('between two guilds on a slow connection the view stays on the check (17)', async ({
    page,
  }) => {
    const check = await ledger(page);
    await check.getByRole('button', { name: 'Take the check' }).click();
    await statements(check, 'Signal Tower');
    await expect(check.getByText(/The Long Copy/)).toBeVisible();
    // The next guild’s questions are slow to come.
    const held: (() => void)[] = [];
    let free = false;
    await page.route('**/assets/milestone-*.js', async (route) => {
      if (!free) await new Promise<void>((go) => held.push(go));
      await route.fallback();
    });
    await leaveIt(check);
    await expect.poll(() => held.length).toBeGreaterThan(0);
    const waiting = check.getByText('Opening the check…');
    await expect(waiting).toBeInViewport();
    const title = check.getByRole('heading', { name: 'The milestone check' });
    const height = page.viewportSize()?.height ?? 0;
    expect((await title.boundingBox())?.y, 'how far down the check has slid').toBeLessThan(
      height / 3,
    );
    free = true;
    for (const go of held.splice(0)) go();
    await expect(check.getByRole('heading', { name: 'Caravanserai: can you?' })).toBeInViewport();
  });

  test('with a step in view, the title is whole or out of sight (18)', async ({ page }) => {
    const check = await ledger(page);
    const title = check.getByRole('heading', { name: 'The milestone check' });
    /** How many of 15 spots on the title’s words can be seen. */
    const seen = () =>
      title.evaluate((h) => {
        const range = document.createRange();
        range.selectNodeContents(h);
        const r = range.getClientRects()[0] as DOMRect;
        const xs = [0.02, 0.25, 0.5, 0.75, 0.98].map((f) => r.left + r.width * f);
        const ys = [0.15, 0.5, 0.85].map((f) => r.top + r.height * f);
        return xs.flatMap((x) => ys.filter((y) => h.contains(document.elementFromPoint(x, y))))
          .length;
      });
    const inView = async (heading: Locator, step: string) => {
      await expect(heading).toBeFocused();
      expect.soft([0, 15], `${step}: spots of the title seen, of 15`).toContain(await seen());
    };
    await check.getByRole('button', { name: 'Take the check' }).click();
    await inView(check.getByRole('heading', { name: 'Signal Tower: can you?' }), 'statements');
    await statements(check, 'Signal Tower');
    await inView(check.getByRole('heading', { name: 'Signal Tower: show it' }), 'show it');
    await leaveIt(check);
    await statements(check, 'Caravanserai');
    await inView(check.getByText(/^Finished/), 'the end');
  });
});

test.describe('the end of a check that saved nothing (#1700)', () => {
  const claim = /new points are on the ledger/i;

  test('every guild left early: no word of new points', async ({ page }) => {
    const { check } = await atTheWords(page);
    await check.getByRole('button', { name: 'Leave' }).click();
    await expect(check.getByText(/Left early/)).toContainText('Signal Tower, Caravanserai');
    await expect(check.getByText(/^Finished/)).toBeVisible();
    await expect(check.getByText(claim)).toHaveCount(0);
  });

  test('a save that failed: no word of new points', async ({ page }) => {
    const check = await ledger(page);
    await page.route('**/rest/v1/rpc/save_milestone_check', (route) =>
      route.fulfill({ status: 500, json: { message: 'down' } }),
    );
    await check.getByRole('button', { name: 'Take the check' }).click();
    await statements(check, 'Signal Tower');
    await expect(check.getByText(/The Long Copy/)).toBeVisible();
    await leaveIt(check);
    await statements(check, 'Caravanserai');
    await expect(check.getByText(/Couldn’t save: Caravanserai/)).toBeVisible();
    await expect(check.getByText(/^Finished/)).toBeVisible();
    await expect(check.getByText(claim)).toHaveCount(0);
  });

  test('checks that couldn’t load: no word of new points', async ({ page }) => {
    const check = await ledger(page);
    await page.route('**/rest/v1/subject_progress*', (route) =>
      route.fulfill({ status: 500, json: { message: 'down' } }),
    );
    await check.getByRole('button', { name: 'Take the check' }).click();
    await statements(check, 'Signal Tower');
    await statements(check, 'Caravanserai');
    await expect(check.getByText(/Couldn’t load/)).toContainText('Signal Tower, Caravanserai');
    await expect(check.getByText(/^Finished/)).toBeVisible();
    await expect(check.getByText(claim)).toHaveCount(0);
  });
});
