import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import {
  GREETINGS,
  lessonWord,
  signedIn,
  type SaveSessionArgs,
  type SubjectCall,
} from './fake-supabase.ts';
import { openStation } from './inn.ts';
import { SLATE_IDS } from '../../src/subjects/arabic/ranks.ts';
import { REVIEWS } from '../../src/subjects/arabic/words.ts';

// A recording that couldn't play (#1373): said, never graded, and it plays after "Try again".
const ROWS = ['بيت', 'تين', 'أنا', 'بنت', 'نبي', 'يابا', 'بنّ', 'تبن', 'باب', 'بابا'].map((a, i) =>
  lessonWord(i + 1, a, `word ${i + 1}`),
);
const LINE = 'This recording couldn’t play. Check your connection.';

/** Recordings fail this way until `mend` is called. */
async function breakRecordings(page: Page, how: (route: Route) => Promise<void>) {
  let broken = true;
  await page.route('**/storage/v1/object/sign/private-media/**', (route) =>
    broken && route.request().method() === 'GET' ? how(route) : route.fallback(),
  );
  return () => void (broken = false);
}

test('a round by ear after a dropped connection: skip one, hear the next after Try again', async ({
  page,
}) => {
  const calls: SubjectCall[] = [];
  await signedIn(page, [], calls, { lesson: 2, met: ['alif', 'ba', 'ta', 'tha'] }, ROWS);
  const mend = await breakRecordings(page, (r) => r.abort('internetdisconnected'));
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

test('a trial: nothing is graded until the recording plays, and an answer given stands', async ({
  page,
}) => {
  const done = { lesson: 8, streak: 0, met: [], done: true, sessions: 20 };
  await signedIn(page, [], [], done, ROWS);
  let broken = true;
  await page.route('**/storage/v1/object/sign/private-media/**', (route) =>
    broken && route.request().method() === 'GET' ? route.abort() : route.fallback(),
  );
  await page.goto('/caravanserai?open=trial');
  await page.getByRole('button', { name: 'Read the sign' }).click();
  const recordings = page.getByRole('group', { name: 'Recordings' }).getByRole('button');
  await recordings.first().click();
  await expect(page.getByRole('alert')).toContainText(
    'Recording 1 couldn’t play. Check your connection.',
  );
  await expect(page.getByRole('button', { name: 'This one: 1' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Skip it' })).toHaveCount(0);
  broken = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'This one: 1' }).click();
  await expect(page.getByRole('button', { name: 'Next' })).toBeVisible();

  // The next questions: an answer once given stands, when the right recording then can’t play.
  await page.getByRole('button', { name: 'Next' }).click();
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

for (const answered of [1, 0]) {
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

test('Spell it saves only the one word of 8 that was heard, as practice', async ({ page }) => {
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
    if (done) {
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
    broken.all = ++done === 1;
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(page.getByText('Spell it · done')).toBeVisible();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]?.p_reviews).toHaveLength(1);
  expect(sent[0]?.p_results).toHaveLength(1);
  await expect(
    page.getByText('More than half were skipped, so this round counts only as practice.'),
  ).toBeVisible();
  expect(sent[0]?.p_events).toEqual([]);
  // The next step is read once the round is saved: a count of it would be sent by now.
  await expect(page.locator('.road-next__go')).toBeVisible();
  expect(calls.filter((c) => c.rpc === 'save_subject_state')).toEqual([]);
});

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
