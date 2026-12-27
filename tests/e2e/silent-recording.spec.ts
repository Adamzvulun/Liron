import type { Page, Route } from '@playwright/test';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };
import { expect, test } from './fixtures.ts';
import {
  deckWord,
  GREETINGS,
  lessonWord,
  signedIn,
  type SaveSessionArgs,
  type SubjectCall,
} from './fake-supabase.ts';
import { openStation } from './inn.ts';
import { secondTap } from './second-tap.ts';
import grammar from '../../content/arabic/grammar.json' with { type: 'json' };
import mak from '../../content/arabic/maknuune-words.json' with { type: 'json' };
import voiced from '../../content/arabic/maknuune-voiced.json' with { type: 'json' };
import { SLATE_IDS } from '../../src/subjects/arabic/ranks.ts';
import { REVIEWS } from '../../src/subjects/arabic/words.ts';

// A recording that couldn't play (#1373): said, never graded, and it plays after "Try again".
const ROWS = ['بيت', 'تين', 'أنا', 'بنت', 'نبي', 'يابا', 'بنّ', 'تبن', 'باب', 'بابا'].map((a, i) =>
  lessonWord(i + 1, a, `word ${i + 1}`),
);
const ROWS_AR = ['نعم', 'لا', 'شكرا', 'عفوا', 'آسف', 'مرحبا', 'صباح', 'أهلا'];
const LINE = 'This recording couldn’t play. Check your connection.';

/** Recordings fail this way until `mend` is called. */
async function breakRecordings(page: Page, how: (route: Route) => Promise<void>) {
  let broken = true;
  await page.route('**/storage/v1/object/sign/private-media/**', (route) =>
    broken && route.request().method() === 'GET' ? how(route) : route.fallback(),
  );
  return () => void (broken = false);
}

for (const [name, how] of [
  ['a dropped connection', (r: Route) => r.abort('internetdisconnected')],
  ['an error from storage', (r: Route) => r.fulfill({ status: 500, body: 'no' })],
] as const) {
  test(`a round by ear after ${name}: skip one, hear the next after Try again`, async ({
    page,
  }) => {
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls, { lesson: 2, met: ['alif', 'ba', 'ta', 'tha'] }, ROWS);
    const mend = await breakRecordings(page, how);
    await page.goto('/caravanserai?open=listen');
    await page.getByRole('button', { name: 'Begin' }).click();
    const choices = page.getByRole('group', { name: 'Choices' }).getByRole('button');
    await expect(page.getByRole('alert')).toContainText(LINE);
    await expect(choices.first()).toBeDisabled();
    await page.getByRole('button', { name: 'Skip it' }).click();
    await expect(page.getByText(/^Listen · 2 of \d+$/)).toBeVisible();
    const kicker = await page.getByText(/^Listen · /).textContent();
    const count = Number(/of (\d+)/.exec(kicker ?? '')?.[1]);
    await expect(choices.first()).toBeDisabled();
    await expect(
      page.getByRole('heading', { name: 'Which letter does it start with?' }),
    ).toBeFocused();
    // This question's own recording has failed: mended sooner, it would simply play.
    await expect(page.getByRole('alert')).toContainText(LINE);
    mend();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Play the word again' })).toBeFocused();
    for (let i = 2; i <= count; i++) {
      await expect(page.getByText(`Listen · ${i} of ${count}`)).toBeVisible();
      await choices.first().click();
      await page.getByRole('button', { name: 'Next' }).click();
    }
    await expect(page.getByText('Session done')).toBeVisible();
    // All but one answered, all but one rated: the skipped one is nowhere.
    await expect.poll(() => calls.filter((c) => c.rpc === 'record_result').length).toBe(count - 1);
  });
}

test('a trial has no skip: nothing is graded until the recording plays', async ({ page }) => {
  const done = { lesson: 8, streak: 0, met: [], done: true, sessions: 20 };
  await signedIn(page, [], [], done, ROWS);
  const mend = await breakRecordings(page, (r) => r.abort('internetdisconnected'));
  await page.goto('/caravanserai?open=trial');
  await page.getByRole('button', { name: 'Read the sign' }).click();
  const recordings = page.getByRole('group', { name: 'Recordings' }).getByRole('button');
  await recordings.first().click();
  await expect(page.getByRole('alert')).toContainText(
    'Recording 1 couldn’t play. Check your connection.',
  );
  await expect(page.getByRole('button', { name: 'This one: 1' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Skip it' })).toHaveCount(0);
  mend();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'This one: 1' }).click();
  await expect(page.getByRole('button', { name: 'Next' })).toBeVisible();
});

test('a new word says its recording couldn’t play, and plays after Try again', async ({ page }) => {
  const words = (pack.items[0]?.data.words ?? []).slice(0, 8).map((w, i) => ({
    ...deckWord(i + 1, ROWS_AR[i] ?? '', w.gloss),
    item_id: w.deck,
  }));
  const state = { lesson: 8, done: true, guest: true, ranks: ['guest'] };
  await signedIn(page, [], [], { ...state, words: { cards: ['grammar:no-is'] } }, words);
  // Nothing from storage at all: not even the link.
  let broken = true;
  await page.route('**/storage/v1/**', (route) => (broken ? route.abort() : route.fallback()));
  await page.goto('/caravanserai?open=words');
  await page.getByRole('button', { name: 'Start a session' }).click();
  await expect(page.getByText(/^New word · 1 of/)).toBeVisible();
  await expect(page.getByRole('alert')).toContainText(LINE);
  await page.getByRole('button', { name: 'Play the word' }).click();
  await expect(page.getByRole('alert')).toBeInViewport();
  broken = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('an answer once given stands, when the right recording then can’t play', async ({ page }) => {
  const done = { lesson: 8, streak: 0, met: [], done: true, sessions: 20 };
  await signedIn(page, [], [], done, ROWS);
  let broken = false;
  await page.route('**/storage/v1/object/sign/private-media/**', (route) =>
    broken && route.request().method() === 'GET' ? route.abort() : route.fallback(),
  );
  await page.goto('/caravanserai?open=trial');
  await page.getByRole('button', { name: 'Read the sign' }).click();
  const recordings = page.getByRole('group', { name: 'Recordings' }).getByRole('button');
  const next = page.getByRole('button', { name: 'Next' });
  // Which pick is wrong isn't known beforehand: the first wrong one is the case.
  for (let i = 0; i < 8; i++) {
    broken = false;
    await recordings.first().click();
    const pick = page.getByRole('button', { name: 'This one: 1' });
    await expect(pick).toBeEnabled();
    broken = true;
    await pick.click();
    await expect(next).toBeVisible();
    const wrong = await page
      .getByRole('group', { name: 'Recordings' })
      .locator('.is-wrong')
      .count();
    if (wrong) break;
    await next.click();
  }
  await expect(page.getByRole('alert')).toContainText(/Recording \d couldn’t play\./);
  await expect(next).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Recordings' }).locator('.is-wrong'),
  ).not.toHaveCount(0);
});

test('a recording still loading holds the choices, and is said after ten seconds', async ({
  page,
}) => {
  await signedIn(page, [], [], { lesson: 2, met: ['alif', 'ba', 'ta', 'tha'] }, ROWS);
  let arrive = () => {};
  const arrived = new Promise<void>((done) => (arrive = done));
  await page.route('**/storage/v1/object/sign/private-media/**', async (route) => {
    if (route.request().method() === 'GET') await arrived;
    await route.fallback();
  });
  await page.clock.install();
  await page.goto('/caravanserai?open=listen');
  await page.getByRole('button', { name: 'Begin' }).click();
  const choices = page.getByRole('group', { name: 'Choices' }).getByRole('button');
  await expect(choices.first()).toBeDisabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.clock.runFor(10_000);
  await expect(page.getByRole('alert')).toContainText(LINE);
  await expect(page.getByRole('button', { name: 'Skip it' })).toBeVisible();
  arrive();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(choices.first()).toBeEnabled();
});

/** The first recording asked for never arrives; the rest play, until `all` is set. */
async function breakFirst(page: Page) {
  const state = { all: false };
  let first = '';
  await page.route('**/storage/v1/object/sign/private-media/**', (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const path = new URL(route.request().url()).pathname;
    first ||= path;
    return state.all || path === first ? route.abort() : route.fallback();
  });
  return state;
}

function savedSessions(page: Page) {
  const sent: SaveSessionArgs[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_session_on')) sent.push(r.postDataJSON() as SaveSessionArgs);
  });
  return sent;
}

for (const answered of [14, 1, 0]) {
  test(`the coffee corner saves the ${answered} of 15 phrases that were heard`, async ({
    page,
  }) => {
    const sent = savedSessions(page);
    await signedIn(page, [], [], null, GREETINGS);
    const broken = await breakFirst(page);
    broken.all = answered === 0;
    // Our own phrases are served by the site, not by storage.
    await page.route('**/audio/**', (route) => (broken.all ? route.abort() : route.fallback()));
    await page.goto('/caravanserai');
    await openStation(page, 'Common room', /Coffee corner/);
    await page.getByRole('button', { name: 'Meet the phrases' }).click();
    // The first recording is the first phrase's, met here: skipped when it is asked by ear.
    const next = page.getByRole('button', { name: 'Next' });
    for (let i = 0; i < 14; i++) await next.click();
    await page.getByRole('button', { name: 'Start practice' }).click();
    const choices = page.getByRole('group', { name: 'Choices' }).getByRole('button');
    const skip = page.getByRole('button', { name: 'Skip it' });
    let done = 0;
    for (let i = 0; i < 15; i++) {
      await expect(page.getByText(`Understand · ${i + 1} of 15`)).toBeVisible();
      await expect(choices.first().and(page.locator(':enabled')).or(skip)).toBeVisible();
      if (await skip.isVisible()) await skip.press('Enter');
      else {
        await choices.first().click();
        // Heard and answered: what follows can fail for the rest of the round.
        broken.all = ++done === answered && answered === 1;
        await next.click();
      }
    }
    for (let i = 0; i < 15; i++) {
      await expect(page.getByText(`Say it · ${i + 1} of 15`)).toBeVisible();
      await page.getByRole('button', { name: 'Close enough' }).click();
    }
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]?.p_reviews).toHaveLength(answered);
    expect(sent[0]?.p_results).toHaveLength(answered);
    const short = page.getByText(
      'More than half of this set’s phrases were skipped, so it doesn’t pass this time.',
    );
    await expect(short).toHaveCount(answered === 1 ? 1 : 0);
    await expect(
      page.getByText('Nothing was graded by ear: every question was skipped.'),
    ).toHaveCount(answered === 0 ? 1 : 0);
    // No score where nothing was graded; the phrases said still earn.
    await expect(page.locator('.arabic__pct')).toHaveCount(answered === 0 ? 0 : 1);
    await expect(page.locator('.arabic__xp')).toBeVisible();
  });
}

const SPELT = ROWS.slice(0, 9);
const ALL_MET = { lesson: 8, done: true, met: SLATE_IDS, sessions: 9 };

for (const answered of [7, 1]) {
  test(`Spell it saves the ${answered} of 8 words that were heard`, async ({ page }) => {
    const sent = savedSessions(page);
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls, ALL_MET, SPELT);
    const broken = await breakFirst(page);
    await page.goto('/caravanserai?open=write');
    await page.getByRole('button', { name: 'Spell it' }).click();
    const box = page.getByRole('textbox', { name: 'Your spelling, in Arabic' });
    const glosses = REVIEWS.find((r) => r.lesson === 1)?.words ?? [];
    // Spell it plays on a press only.
    const hearIt = page.getByRole('button', { name: '▶ Hear it' });
    const skip = page.getByRole('button', { name: 'Skip it' });
    await hearIt.click();
    await skip.click();
    let done = 0;
    for (let i = 2; i <= 8; i++) {
      await expect(page.getByText(`Spell it · word ${i} of 8`)).toBeVisible();
      if (done === answered) {
        await hearIt.click();
        await skip.press('Enter');
        continue;
      }
      const title = (await page.getByRole('heading', { level: 2 }).textContent()) ?? '';
      const meaning = title.replace(/^Spell “|”$/g, '');
      const at = glosses.findIndex((w) => w.gloss === meaning);
      await box.fill((SPELT[at]?.data as { arabic: string }).arabic);
      await page.getByRole('button', { name: 'Check' }).click();
      await expect(page.getByText('Right!')).toBeVisible();
      // Heard and answered: what follows can fail for the rest of the round.
      broken.all = ++done === answered && answered === 1;
      await page.getByRole('button', { name: 'Next' }).click();
    }
    await expect(page.getByText('Spell it · done')).toBeVisible();
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]?.p_reviews).toHaveLength(answered);
    expect(sent[0]?.p_results).toHaveLength(answered);
    await expect(
      page.getByText('More than half were skipped, so this round counts only as practice.'),
    ).toHaveCount(answered === 1 ? 1 : 0);
    if (answered === 7) {
      await expect.poll(() => calls.filter((c) => c.rpc === 'save_subject_state').length).toBe(1);
    } else {
      expect(sent[0]?.p_events).toEqual([]);
      expect(calls.filter((c) => c.rpc === 'save_subject_state')).toEqual([]);
    }
  });
}

test('a browser that didn’t start the sound says to press play, and holds the choices', async ({
  page,
}) => {
  await signedIn(page, [], [], { lesson: 2, met: ['alif', 'ba', 'ta', 'tha'] }, ROWS);
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    let refused = false;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (refused) return play.call(this);
      refused = true;
      return Promise.reject(new DOMException('no gesture', 'NotAllowedError'));
    };
  });
  await page.goto('/caravanserai?open=listen');
  await page.getByRole('button', { name: 'Begin' }).click();
  const choices = page.getByRole('group', { name: 'Choices' }).getByRole('button');
  await expect(page.getByRole('alert')).toContainText(
    'Your browser didn’t start the sound by itself. Press play to hear it.',
  );
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await expect(choices.first()).toBeDisabled();
  await page.getByRole('button', { name: 'Play the word again' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(choices.first()).toBeEnabled();
});

test('the notice is whole at 320 px with text at 200%', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signedIn(page, [], [], { lesson: 2, met: ['alif', 'ba', 'ta', 'tha'] }, ROWS);
  await breakRecordings(page, (r) => r.abort('internetdisconnected'));
  await page.goto('/caravanserai?open=listen');
  await page.getByRole('button', { name: 'Begin' }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText(LINE);
  await page.addStyleTag({ content: 'html { font-size: 225% }' });
  for (const part of [
    alert,
    page.getByRole('button', { name: 'Try again' }),
    page.getByRole('button', { name: 'Skip it' }),
  ]) {
    await part.scrollIntoViewIfNeeded();
    await expect(part).toBeInViewport({ ratio: 1 });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('a miss at Spell it stands: no skip once something is shown', async ({ page }) => {
  await signedIn(page, [], [], ALL_MET, SPELT);
  await breakRecordings(page, (r) => r.abort('internetdisconnected'));
  await page.goto('/caravanserai?open=write');
  await page.getByRole('button', { name: 'Spell it' }).click();
  const box = page.getByRole('textbox', { name: 'Your spelling, in Arabic' });
  await box.fill('ككك');
  await page.getByRole('button', { name: 'Check' }).click();
  await page.getByRole('button', { name: '▶ Hear it' }).click();
  await expect(page.getByRole('alert')).toContainText(LINE);
  await expect(page.getByRole('button', { name: 'Skip it' })).toHaveCount(0);
  await box.fill('ككك');
  await expect(page.getByRole('button', { name: 'Check' })).toBeEnabled();
});

test('a listen-only round with more than half skipped says it was only practice', async ({
  page,
}) => {
  await signedIn(page, [], [], { lesson: 2, met: ['alif', 'ba', 'ta', 'tha'] }, ROWS);
  const broken = await breakFirst(page);
  await page.goto('/caravanserai?open=listen');
  await page.getByRole('button', { name: 'Begin' }).click();
  const choices = page.getByRole('group', { name: 'Choices' }).getByRole('button');
  const skip = page.getByRole('button', { name: 'Skip it' });
  const done = page.getByText('Session done');
  let answered = false;
  while (!(await done.isVisible())) {
    await expect(choices.and(page.locator(':enabled')).first().or(skip)).toBeVisible();
    const kicker = await page.getByText(/^Listen · /).textContent();
    if (await skip.isVisible()) await skip.press('Enter');
    else {
      await choices.first().click();
      answered = true;
      broken.all = true;
      await page.getByRole('button', { name: 'Next' }).click();
    }
    await expect(page.getByText(kicker ?? '', { exact: true })).toHaveCount(0);
  }
  expect(answered).toBe(true);
  await expect(
    page.getByText('More than half were skipped, so this round counts only as practice.'),
  ).toBeVisible();
});

test('a skipped word’s recording doesn’t sound later, over the next one', async ({ page }) => {
  await signedIn(page, [], [], ALL_MET, SPELT);
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    const seen = window as unknown as { sounded: string[] };
    seen.sounded = [];
    HTMLMediaElement.prototype.play = async function (this: HTMLMediaElement) {
      await play.call(this);
      seen.sounded.push(new URL(this.src).pathname);
    };
  });
  let arrive = () => {};
  const arrived = new Promise<void>((done) => (arrive = done));
  const asked: string[] = [];
  await page.route('**/storage/v1/object/sign/private-media/**', async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    asked.push(new URL(route.request().url()).pathname);
    await arrived;
    await route.fallback();
  });
  await page.clock.install();
  await page.goto('/caravanserai?open=write');
  await page.getByRole('button', { name: 'Spell it' }).click();
  await page.getByRole('button', { name: '▶ Hear it' }).click();
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  await page.clock.runFor(10_000);
  await page.getByRole('button', { name: 'Skip it' }).click();
  await expect(page.getByText('Spell it · word 2 of 8')).toBeVisible();
  const arrival = page.waitForResponse('**/object/sign/private-media/**').catch(() => null);
  arrive();
  await arrival;
  await page.getByRole('button', { name: '▶ Hear it' }).click();
  const sounded = () => page.evaluate(() => (window as unknown as { sounded: string[] }).sounded);
  // The next word’s own recording is the one and only that sounds.
  await expect.poll(async () => (await sounded()).length).toBeGreaterThan(0);
  expect(await sounded()).not.toContain(asked[0]);
});

for (const [name, state, late] of [
  ['the next letter, after it failed', 'fails', false],
  ['the next letter, pressed before it came', 'slow', true],
] as const) {
  test(`a recording’s notice doesn’t follow to ${name}`, async ({ page }) => {
    // Begun, so the lesson opens on its first letter.
    await signedIn(page, [], [], { lesson: 1, sessions: 1 }, ROWS);
    let arrive = () => {};
    const arrived = new Promise<void>((done) => (arrive = done));
    await page.route('**/storage/v1/object/sign/private-media/**', async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      if (state === 'fails') return route.abort();
      await arrived;
      await route.fallback();
    });
    await page.clock.install();
    await page.goto('/caravanserai?open=lesson');
    await expect(page.getByText(/^Meet a letter · 1 of/)).toBeVisible();
    await page.locator('.arabic__play').first().click();
    if (!late) await expect(page.getByRole('alert')).toContainText(LINE);
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText(/^Meet a letter · 2 of/)).toBeVisible();
    await page.clock.runFor(10_000);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    arrive();
  });
}

test('the roots’ notice is gone on coming back to them', async ({ page }) => {
  const bare = (a: string) => a.replace(/[\u064b-\u0652\u0670\u0640]/g, '');
  const said = mak.words.filter((w) => voiced.ids.includes(w.id) && w.root !== 'NTWS');
  const single = said.filter(
    (a) => said.filter((b) => bare(b.lemma) === bare(a.lemma)).length === 1,
  );
  const one = single.find((a) => single.filter((b) => b.root === a.root).length === 2);
  const both = single.filter((w) => w.root === one?.root);
  const words = (pack.items[0]?.data.words ?? []).slice(0, 8).map((w, i) => ({
    ...deckWord(i + 1, ROWS_AR[i] ?? '', w.gloss),
    item_id: w.deck,
  }));
  await signedIn(
    page,
    [],
    [],
    {
      lesson: 8,
      done: true,
      guest: true,
      ranks: ['guest'],
      words: {
        chapter: 114,
        met: both.map((w) => `mak:${w.id}`),
        sessions: 0,
        cards: grammar.items.map((g) => g.id),
      },
    },
    words,
  );
  await page.route('**/audio/**', (route) => route.abort());
  await page.goto('/caravanserai?open=words');
  const roots = page.getByRole('button', { name: 'Roots · 1' });
  await roots.click();
  await page.locator('.arabic__play').first().click();
  await expect(page.getByRole('alert')).toContainText(LINE);
  await page.getByRole('button', { name: 'Back to the table' }).click();
  await roots.click();
  await expect(page.getByRole('heading', { name: 'Roots', exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('with several recordings out, the line says which are missing', async ({ page }) => {
  const done = { lesson: 8, streak: 0, met: [], done: true, sessions: 20 };
  await signedIn(page, [], [], done, ROWS);
  const mend = await breakRecordings(page, (r) => r.abort('internetdisconnected'));
  await page.goto('/caravanserai?open=trial');
  await page.getByRole('button', { name: 'Read the sign' }).click();
  const recordings = page.getByRole('group', { name: 'Recordings' }).getByRole('button');
  const alert = page.getByRole('alert');
  await recordings.nth(0).click();
  await expect(alert).toContainText('Recording 1 couldn’t play.');
  await recordings.nth(1).click();
  await expect(alert).toContainText('Recordings 1 and 2 couldn’t play.');
  mend();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(alert).toContainText('Recording 1 couldn’t play.');
});

test('a double tap on Skip it leaves out one question', async ({ page }) => {
  await signedIn(page, [], [], { lesson: 2, met: ['alif', 'ba', 'ta', 'tha'] }, ROWS);
  await breakRecordings(page, (r) => r.abort('internetdisconnected'));
  await page.goto('/caravanserai?open=listen');
  await page.getByRole('button', { name: 'Begin' }).click();
  const skip = page.getByRole('button', { name: 'Skip it' });
  await expect(skip).toBeVisible();
  await secondTap(page, skip);
  await expect(page.getByText(/^Listen · 1 of \d+$/)).toBeVisible();
});

test('the choices stay where they are when the notice goes', async ({ page }) => {
  await signedIn(page, [], [], { lesson: 2, met: ['alif', 'ba', 'ta', 'tha'] }, ROWS);
  const mend = await breakRecordings(page, (r) => r.abort('internetdisconnected'));
  await page.goto('/caravanserai?open=listen');
  await page.getByRole('button', { name: 'Begin' }).click();
  await expect(page.getByRole('alert')).toContainText(LINE);
  const first = page.getByRole('group', { name: 'Choices' }).getByRole('button').first();
  // The place in the page, however far it has scrolled.
  const top = () => first.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  const before = await top();
  mend();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(first).toBeEnabled();
  expect(await top()).toBe(before);
});
