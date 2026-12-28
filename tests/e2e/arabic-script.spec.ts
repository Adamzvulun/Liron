import type { Locator, Page } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { openStation } from './inn.ts';
import { lateServer } from './late-server.ts';
import {
  fakeSession,
  GREETINGS,
  lessonWord,
  listenForAudio,
  played,
  signedIn,
  type SubjectCall,
} from './fake-supabase.ts';
import { doublePress, heldEnter, lastTwoTaps, secondTap, watchTaps } from './second-tap.ts';
import { LESSONS } from '../../src/subjects/arabic/letters.ts';
import { marksOfLesson } from '../../src/subjects/arabic/marks.ts';
import { PHRASE_SETS } from '../../src/subjects/arabic/phrases/sets.ts';

// Everyday words made of lesson 1's letters (ا ب ت ن ي), shaped like the deck's rows.
const WORDS = [
  lessonWord(1, 'بيت', 'house'),
  lessonWord(2, 'تين', 'figs'),
  lessonWord(3, 'أنا', 'I'),
  lessonWord(4, 'بنت', 'girl'),
  lessonWord(5, 'نبي', 'prophet'),
  lessonWord(6, 'يابا', 'dad'),
  lessonWord(7, 'بنّ', 'coffee beans'),
  lessonWord(8, 'تبن', 'hay'),
  lessonWord(9, 'باب', 'door'),
  lessonWord(10, 'بابا', 'pope'),
];

/** Answers a Read question with its first choice: a recording (play, then "This one") or a word. */
async function answerFirst(page: Page) {
  const sounds = page.getByRole('group', { name: 'Recordings' });
  const aloud = page.getByRole('button', { name: '▶ Hear it' });
  if (await aloud.isVisible()) {
    await aloud.click();
    await page.getByRole('button', { name: 'I read it right' }).click();
  } else if (await sounds.isVisible()) {
    await sounds.getByRole('button').first().click();
    await page.getByRole('button', { name: /^This one/ }).click();
  } else {
    await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
  }
}

test.describe('Arabic script lessons (#38–#41)', () => {
  test('meet the first letters, practice, and the session is saved', async ({ page }) => {
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls, null, WORDS);
    await page.goto('/caravanserai');
    await openStation(page, 'Courtyard', /The scribe’s table/);

    await page.getByRole('button', { name: 'Start from the beginning' }).click();

    // Meet: each of lesson 1's five letters, with its Hebrew bridge and four shapes.
    await expect(page.getByText('Meet a letter · 1 of 8')).toBeVisible();
    await expect(page.getByText('Like א', { exact: true })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Its shapes' }).getByRole('listitem')).toHaveCount(
      4,
    );
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('Like י', { exact: true })).toBeVisible();
    // Then lesson 1's vowel marks (#40): fatha, kasra, damma, each with its niqqud twin.
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('Meet a vowel mark · 6 of 8')).toBeVisible();
    await expect(page.getByText(/fatḥa/)).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Start practice' }).click();

    // Practice: answer every question (the first choice), then see the result.
    await expect(page.getByText(/^Listen · 1 of /)).toBeVisible();
    for (let i = 0; i < 30; i++) {
      if (await page.getByText('Session done').isVisible()) break;
      await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
      await page.getByRole('button', { name: 'Next' }).click();
    }
    await expect(page.getByText('Session done')).toBeVisible();
    await expect(page.getByText(/^\d+%$/)).toBeVisible();

    // Saved: the lesson's letters met, reviews for letters, ratings for listen and read. Wait
    // for the save itself: XP (and so record_progress) depends on whether the random questions'
    // first choices were right, and a session of only wrong answers earns none.
    await expect.poll(() => calls.some((c) => c.rpc === 'save_subject_state')).toBe(true);
    const saved = calls.find((c) => c.rpc === 'save_subject_state')?.args as {
      p_state: { met: string[]; sessions: number };
    };
    expect(saved.p_state.met).toHaveLength(8);
    expect(saved.p_state.sessions).toBe(1);
    const reviewed = calls.filter((c) => c.rpc === 'record_review');
    expect(reviewed.length).toBeGreaterThan(0);
    const skills = new Set(
      calls
        .filter((c) => c.rpc === 'record_result')
        .map((c) => (c.args as { p_skill: string }).p_skill),
    );
    expect([...skills].sort()).toEqual(['listen', 'read']);
  });

  // ---- By keyboard: the focus goes with the cards (#1412)

  /** Enter on a button, once it is there and the double-press guard is over. */
  async function enterOn(button: Locator) {
    await expect(button).toBeEnabled();
    await pastDoubleTap(button.page());
    await button.press('Enter');
  }
  const named = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
  /** The card with this line is in view, and the focus is on a heading or a control of it. */
  async function keptOn(page: Page, line: string | RegExp) {
    await expect(page.getByText(line)).toBeVisible();
    await expect(page.locator('.lesson__card :is(h1, h2, h3, button, a, input):focus')).toHaveCount(
      1,
    );
  }
  /** The result card says so in a heading, which has the focus. */
  const endedOnHeading = async (page: Page) => {
    await expect(page.getByText('Session done')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Session done' })).toBeFocused();
  };

  test('by keyboard: the focus goes from each letter and mark to the next (#1412)', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, WORDS.slice(0, 2));
    await page.goto('/caravanserai?open=lesson');
    await enterOn(named(page, 'Start from the beginning'));
    for (let i = 1; i <= 8; i++) {
      await keptOn(page, `Meet a ${i <= 5 ? 'letter' : 'vowel mark'} · ${i} of 8`);
      await enterOn(named(page, i < 8 ? 'Next' : 'Start practice'));
    }
    await keptOn(page, /^Listen · 1 of /);
  });

  test('by keyboard: a practice keeps the focus, to its result and again (#1412)', async ({
    page,
  }) => {
    const met = [...(LESSONS[0]?.letters ?? []), ...marksOfLesson(1)].map((c) => c.id);
    // Two words, so a short round: each is heard once and read once.
    await signedIn(page, [], [], { lesson: 1, met }, WORDS.slice(0, 2));
    await page.goto('/caravanserai?open=lesson');
    await enterOn(named(page, 'Practice'));
    for (const line of ['Listen · 1', 'Listen · 2', 'Read · 3', 'Read · 4']) {
      await keptOn(page, `${line} of 4`);
      await enterOn(page.getByRole('group', { name: 'Choices' }).getByRole('button').first());
      await enterOn(named(page, 'Next'));
    }
    await endedOnHeading(page);
    await enterOn(named(page, 'Practice again'));
    await keptOn(page, 'Listen · 1 of 4');
  });

  test('by keyboard: “Nothing was graded” at the fountain has the focus on its heading (#1412)', async ({
    page,
  }) => {
    // One word, asked by ear, and no recording gets through: it can be skipped.
    await signedIn(page, [], [], { lesson: 3 }, WORDS.slice(0, 1));
    await page.route('**/*.mp3*', (route) => route.abort());
    await page.goto('/caravanserai?open=listen');
    await enterOn(named(page, 'Begin'));
    await enterOn(named(page, 'Skip it'));
    await expect(page.getByText(/^Nothing was graded/)).toBeVisible();
    await endedOnHeading(page);
  });

  test('a held Enter moves one letter on, and doesn’t press “Next” after an answer (#1412)', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, WORDS.slice(0, 2));
    await page.goto('/caravanserai?open=lesson');
    await enterOn(named(page, 'Start from the beginning'));
    await pastDoubleTap(page);
    await heldEnter(page, named(page, 'Next'));
    await expect(page.getByText('Meet a letter · 2 of 8')).toBeVisible();
    for (let i = 2; i <= 8; i++) await enterOn(named(page, i < 8 ? 'Next' : 'Start practice'));
    await pastDoubleTap(page);
    const choice = page.getByRole('group', { name: 'Choices' }).getByRole('button').first();
    await expect(choice).toBeEnabled();
    await heldEnter(page, choice);
    await expect(page.getByText('Listen · 1 of 4')).toBeVisible();
    // A press of its own goes on.
    await page.keyboard.press('Enter');
    await expect(page.getByText('Listen · 2 of 4')).toBeVisible();
  });

  test('says so when the deck isn’t loaded', async ({ page }) => {
    await signedIn(page, [], [], null, []);
    await page.goto('/caravanserai?open=lesson');
    await expect(
      page.getByText('The deck’s words haven’t been loaded into Waymark yet.'),
    ).toBeVisible();
  });
});

test.describe('the Caravanserai courtyard (#42, #43)', () => {
  test('the road’s milestones show your lessons, and the Painted Sign makes you a guest', async ({
    page,
  }) => {
    const calls: SubjectCall[] = [];
    const done = { lesson: 8, streak: 0, met: [], done: true, sessions: 20 };
    await signedIn(page, [], calls, done, WORDS);
    await page.goto('/caravanserai');
    await expect(page.getByText(/\b8 of 8 milestones\b/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /^Your rank:\s*Stranger$/ })).toBeVisible();

    await openStation(page, 'Courtyard', /^(Read )?The Painted Sign/);
    await page.getByRole('button', { name: 'Read the sign' }).click();
    await expect(page.getByText(/^Read · 1 of /)).toBeVisible();
    for (let i = 0; i < 40; i++) {
      if (await page.getByText(/^\d+%$/).isVisible()) break;
      await answerFirst(page);
      await page.getByRole('button', { name: 'Next' }).click();
    }
    await expect(page.getByText(/^\d+%$/)).toBeVisible();
    await expect.poll(() => calls.some((c) => c.rpc === 'save_subject_state')).toBe(true);
    const saved = calls.find((c) => c.rpc === 'save_subject_state')?.args as {
      p_state: { guest: boolean; sessions: number };
    };
    expect(saved.p_state.sessions).toBe(21);
    expect(typeof saved.p_state.guest).toBe('boolean');
  });

  // #1672: a milestone they were put past can still be played (#1543), and isn’t counted as done.
  test('a placed player’s courtyard counts only the milestones they passed (#1672)', async ({
    page,
  }) => {
    // Six page loads, and each wrong count waits out its own five seconds before the next.
    test.setTimeout(60_000);
    const server = lateServer();
    await signedIn(page, [], [], { lesson: 5, placed: 4 }, WORDS);
    await server.use(page);
    const count = page.getByText(/of \d+ milestones/i);
    const stand = async (state: object) => {
      server.setState(fakeSession().user.id, 'arabic', state);
      await page.goto('/caravanserai');
      await page.getByRole('tab', { name: /^Courtyard/ }).click();
      await expect(count).toBeVisible();
    };

    await stand({ lesson: 5, placed: 4 });
    await expect.soft(count, 'placed, none passed').toHaveText(/^0 of [48] milestones$/);
    await stand({ lesson: 7, placed: 4 });
    await expect.soft(count, 'two passed since').toHaveText(/^2 of [48] milestones$/);
    // Every letter known: the Painted Sign’s trial was skipped too.
    await stand({ lesson: 8, done: true, placed: 8 });
    await expect.soft(count, 'every letter known').toHaveText(/^0 of 8 milestones$/);
    // Never placed: every lesson behind them is one they passed.
    await stand({ lesson: 5 });
    await expect(count).toHaveText('4 of 8 milestones');

    // Lessons 5 to 8 passed since: four of their own, and the Painted Sign is theirs to read.
    await stand({ lesson: 8, done: true, placed: 4 });
    await expect.soft(count, 'the rest passed since').toHaveText(/^4 of [48] milestones$/);
    await page.goto('/caravanserai?open=trial');
    await expect(page.getByRole('button', { name: 'Read the sign' })).toBeVisible();

    await stand({ lesson: 5, placed: 4 });
    await page.goto('/caravanserai?open=journey');
    const journey = page.getByRole('region', { name: 'Your journey' });
    for (const n of [1, 2, 3, 4])
      await expect(
        journey.getByRole('button', { name: `Play: Milestone ${n}`, exact: true }),
      ).toBeVisible();
  });

  test('words you know well are read by picking their recording, or Latin if you choose', async ({
    page,
  }) => {
    const calls: SubjectCall[] = [];
    const state = { lesson: 4, streak: 0, met: [], done: false, sessions: 4 };
    await signedIn(page, [], calls, state, WORDS);
    await page.goto('/caravanserai');
    await openStation(page, 'Common room', /The storyteller/);
    const latin = page.getByLabel(/show Latin letters instead of recordings/);
    await expect(latin).not.toBeChecked();
    // #1001: the box and its words together are at least 24 px to tap.
    const label = page.locator('label', { hasText: 'show Latin letters' });
    expect((await label.boundingBox())?.height).toBeGreaterThanOrEqual(24);
    await page.getByRole('button', { name: 'Begin' }).click();

    // Every word here uses lesson 1's letters, taught two lessons ago: all by recording.
    await expect(page.getByRole('heading', { name: 'Which recording says it?' })).toBeVisible();
    const sounds = page.getByRole('group', { name: 'Recordings' });
    await expect(sounds.getByRole('button')).toHaveCount(4);
    const confirm = page.getByRole('button', { name: /^(Play the recordings|This one)/ });
    await expect(confirm).toBeDisabled();
    await sounds.getByRole('button', { name: '▶ 2' }).click();
    await expect(sounds.getByRole('button', { name: '▶ 2' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByRole('button', { name: 'This one: 2' }).click();
    await expect(page.getByText(/^(Right!|Not quite: it was .+\.)$/)).toBeVisible();
    await expect(sounds.getByRole('button', { name: /✓/ })).toHaveCount(1);

    // Back at the start, choose Latin: it's saved with your progress.
    await page.goto('/caravanserai');
    await openStation(page, 'Common room', /The storyteller/);
    await page.getByLabel(/show Latin letters instead of recordings/).check();
    await expect
      .poll(() =>
        calls.some(
          (c) =>
            c.rpc === 'save_subject_state' &&
            (c.args as { p_state: { knownChoices?: string } }).p_state.knownChoices === 'latin',
        ),
      )
      .toBe(true);
  });

  test('a word known four lessons is read aloud: no choices, hear it, say how it went', async ({
    page,
  }) => {
    const calls: SubjectCall[] = [];
    const state = { lesson: 6, streak: 0, met: [], done: false, sessions: 6 };
    await signedIn(page, [], calls, state, WORDS);
    await page.goto('/caravanserai');
    await openStation(page, 'Common room', /The storyteller/);
    await page.getByRole('button', { name: 'Begin' }).click();

    // Lesson 1's letters were taught four lessons ago: every other word has no choices.
    await expect(page.getByRole('heading', { name: 'Read it aloud' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Choices' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'I read it right' })).toHaveCount(0);
    await page.getByRole('button', { name: '▶ Hear it' }).click();
    await expect(page.getByRole('button', { name: '▶ Hear it again' })).toBeVisible();
    // A double tap's second half says nothing here (#1217).
    await secondTap(page, page.getByRole('button', { name: 'Not yet' }));
    await expect(page.getByRole('button', { name: 'Not yet' })).toBeVisible();
    await page.getByRole('button', { name: 'Not yet' }).click();
    await expect(page.getByText('It comes back soon. Read it again as you hear it.')).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();

    // The rest of the session, then it's saved.
    for (let i = 0; i < 20; i++) {
      if (await page.getByText('Session done').isVisible()) break;
      await answerFirst(page);
      await page.getByRole('button', { name: 'Next' }).click();
    }
    await expect(page.getByText('Session done')).toBeVisible();
    await expect.poll(() => calls.some((c) => c.rpc === 'save_subject_state')).toBe(true);
  });

  test('the fountain is listening practice that doesn’t pass a lesson', async ({ page }) => {
    const calls: SubjectCall[] = [];
    const met = ['letter:alef', 'letter:beh', 'letter:teh', 'letter:noon', 'letter:yeh'];
    await signedIn(page, [], calls, { lesson: 1, streak: 1, met, done: false, sessions: 1 }, WORDS);
    await page.goto('/caravanserai');
    await openStation(page, 'Courtyard', /The fountain/);
    await page.getByRole('button', { name: 'Begin' }).click();
    for (let i = 0; i < 20; i++) {
      if (await page.getByText('Session done').isVisible()) break;
      await expect(page.getByText(/^Listen · \d+ of /)).toBeVisible();
      await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
      await page.getByRole('button', { name: 'Next' }).click();
    }
    await expect(page.getByText('Session done')).toBeVisible();
    await expect.poll(() => calls.some((c) => c.rpc === 'save_subject_state')).toBe(true);
    const saved = calls.find((c) => c.rpc === 'save_subject_state')?.args as {
      p_state: { lesson: number; streak: number };
    };
    // The round is counted, so a first visit to the fountain can be a step on the road.
    expect(saved.p_state).toMatchObject({ lesson: 1, streak: 1, only: { listen: 1, read: 0 } });
  });

  test('a storyteller round under 90% promises no letters below, as it lists none (#1412)', async ({
    page,
  }) => {
    await signedIn(
      page,
      [],
      [],
      { lesson: 4, streak: 0, met: [], done: false, sessions: 4 },
      WORDS,
    );
    await page.goto('/caravanserai');
    await openStation(page, 'Common room', /The storyteller/);
    await page.getByRole('button', { name: 'Begin' }).click();
    for (let i = 0; i < 20; i++) {
      if (await page.getByText('Session done').isVisible()) break;
      // Say it was missed where the word is read aloud, else take the first choice.
      const hear = page.getByRole('button', { name: '▶ Hear it' });
      const choices = page.getByRole('group', { name: /^(Choices|Recordings)$/ });
      await expect(hear.or(choices)).toBeVisible();
      if (await hear.isVisible()) {
        await hear.click();
        await page.getByRole('button', { name: 'Not yet' }).click();
      } else await answerFirst(page);
      await page.getByRole('button', { name: 'Next' }).click();
    }
    await expect(page.getByText('Session done')).toBeVisible();
    const pct = Number((await page.locator('.arabic__pct').innerText()).replace('%', ''));
    expect(pct).toBeLessThan(90);
    await expect(page.getByText(/^Good practice\./)).toHaveText(
      'Good practice. Another session will sharpen it.',
    );
  });

  test('a new learner is sent to meet letters before the fountain or the storyteller (review, 2026-11-15)', async ({
    page,
  }) => {
    const calls: SubjectCall[] = [];
    await signedIn(
      page,
      [],
      calls,
      { lesson: 1, streak: 0, met: [], done: false, sessions: 0 },
      WORDS,
    );
    for (const station of ['The fountain', 'The storyteller']) {
      await page.goto('/caravanserai');
      const room = station === 'The fountain' ? 'Courtyard' : 'Common room';
      await openStation(page, room, new RegExp(station));
      await expect(page.getByText(`${station} waits for letters you’ve met.`)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Begin' })).toHaveCount(0);
    }
    expect(calls.some((c) => c.rpc === 'record_review')).toBe(false);
  });

  test('with no readable words, practice says so instead of crashing', async ({ page }) => {
    const met = ['letter:alef', 'letter:beh', 'letter:teh', 'letter:noon', 'letter:yeh'];
    const state = { lesson: 1, streak: 1, met, done: false, sessions: 1 };
    // A lesson-4 word (ش), under a reviewed lesson-4 id: in the deck, but not readable yet.
    await signedIn(page, [], [], state, [lessonWord(1, 'شمس', 'sun', 4)]);
    await page.goto('/caravanserai');
    await openStation(page, 'Courtyard', /The fountain/);
    await page.getByRole('button', { name: 'Begin' }).click();
    await expect(page.getByText(/No words are ready for this yet/)).toBeVisible();
  });
});

test.describe('the slate (#41)', () => {
  test('trace and write the letters you’ve met, and the writing is rated', async ({ page }) => {
    const calls: SubjectCall[] = [];
    const met = ['letter:alef', 'letter:beh', 'letter:teh', 'letter:noon', 'letter:yeh'];
    await signedIn(page, [], calls, { lesson: 1, streak: 0, met, done: false, sessions: 1 }, WORDS);
    await page.goto('/caravanserai');
    await openStation(page, 'Courtyard', /The slate/);
    for (let i = 0; i < 10; i++) {
      // Traced over the letter, then written from memory: without the letter to copy.
      const heading = i % 2 ? 'Now write it without the guide' : 'Trace the letter';
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
      await expect(page.locator('.arabic__slate-model')).toHaveCount(i % 2 ? 0 : 1);
      const pad = page.getByLabel(/(Trace|Write) the letter here/);
      const box = await pad.boundingBox();
      if (!box) throw new Error('no pad');
      // A stroke down the middle (an alif would pass; others are a near miss).
      await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.25);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.66, { steps: 8 });
      await page.mouse.up();
      await page.getByRole('button', { name: 'Check' }).click();
      await expect(page.getByText(/Good shape!|missing|outside|dots/)).toBeVisible();
      await page.getByRole('button', { name: 'Next' }).click();
    }
    await expect(page.getByText('The slate · done')).toBeVisible();
    await expect.poll(() => calls.some((c) => c.rpc === 'record_progress')).toBe(true);
    const rated = calls.filter((c) => c.rpc === 'record_result');
    expect(rated).toHaveLength(5);
    expect(rated.every((c) => (c.args as { p_skill: string }).p_skill === 'write')).toBe(true);
  });

  /** Ink is solid; the guide under it is faint. Counts it right of `from` (0 to 1) on the pad. */
  const solid = (pad: Locator, from = 0) =>
    pad.evaluate((c: HTMLCanvasElement, from) => {
      const d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data ?? [];
      let n = 0;
      for (let i = 3; i < d.length; i += 4)
        if (d[i] === 255 && ((i - 3) / 4) % c.width >= from * c.width) n++;
      return n;
    }, from);
  const openTracing = async (page: Page) => {
    const state = {
      lesson: 1,
      streak: 0,
      met: ['letter:beh', 'letter:teh'],
      done: false,
      sessions: 1,
    };
    await signedIn(page, [], [], state, WORDS);
    await page.goto('/caravanserai');
    await openStation(page, 'Courtyard', /The slate/);
    const pad = page.getByLabel('Trace the letter here');
    await pad.scrollIntoViewIfNeeded();
    return pad;
  };

  test('a second finger or a resting palm draws nothing (#1329)', async ({ page }) => {
    const pad = await openTracing(page);
    const box = await pad.boundingBox();
    if (!box) throw new Error('no pad');
    const cdp = await page.context().newCDPSession(page);
    const at = (id: number, x: number, y: number) => ({
      id,
      x: box.x + x * box.width,
      y: box.y + y * box.height,
    });
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
      ...touchPoints: ReturnType<typeof at>[]
    ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    // The first finger writes down the left side; a palm lands on the right and slides.
    await touch('touchStart', at(1, 0.2, 0.2));
    await touch('touchMove', at(1, 0.2, 0.4));
    await touch('touchStart', at(1, 0.2, 0.4), at(2, 0.8, 0.4));
    await touch('touchMove', at(1, 0.2, 0.6), at(2, 0.8, 0.6));
    await touch('touchMove', at(1, 0.2, 0.8), at(2, 0.8, 0.8));
    await expect.poll(() => solid(pad)).toBeGreaterThan(0);
    expect(await solid(pad, 0.5)).toBe(0);
    // The first lifts while the palm stays: the palm still draws nothing, a new finger does.
    await touch('touchEnd', at(1, 0.2, 0.8));
    await touch('touchMove', at(2, 0.8, 0.7));
    expect(await solid(pad, 0.5)).toBe(0);
    await touch('touchStart', at(2, 0.8, 0.7), at(3, 0.6, 0.2));
    await touch('touchMove', at(2, 0.8, 0.7), at(3, 0.6, 0.5));
    await expect.poll(() => solid(pad, 0.5)).toBeGreaterThan(0);
    // A stroke the system takes away (pointercancel) leaves the pad free for the next one.
    await touch('touchCancel');
    const before = await solid(pad, 0.5);
    await touch('touchStart', at(4, 0.7, 0.3));
    await touch('touchMove', at(4, 0.7, 0.7));
    await touch('touchEnd');
    await expect.poll(() => solid(pad, 0.5)).toBeGreaterThan(before);
  });

  test('a pen takes over from a resting palm, whose ink goes (#1329)', async ({ page }) => {
    const pad = await openTracing(page);
    const box = await pad.boundingBox();
    if (!box) throw new Error('no pad');
    const cdp = await page.context().newCDPSession(page);
    const at = (x: number, y: number) => ({
      x: box.x + x * box.width,
      y: box.y + y * box.height,
    });
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ id: 1, ...at(x, y) }] });
    const pen = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', x: number, y: number) =>
      cdp.send('Input.dispatchMouseEvent', {
        type,
        ...at(x, y),
        pointerType: 'pen',
        button: 'left',
        buttons: type === 'mouseReleased' ? 0 : 1,
        clickCount: 1,
      });
    // Ink from before the palm came stays.
    await touch('touchStart', 0.2, 0.2);
    await touch('touchMove', 0.2, 0.4);
    await touch('touchEnd', 0.2, 0.4);
    await expect.poll(() => solid(pad)).toBeGreaterThan(0);
    const earlier = await solid(pad);
    // The palm lands first, then the pen writes while the palm slides.
    await touch('touchStart', 0.8, 0.3);
    await touch('touchMove', 0.8, 0.5);
    await expect.poll(() => solid(pad, 0.6)).toBeGreaterThan(0);
    await pen('mousePressed', 0.4, 0.2);
    await pen('mouseMoved', 0.4, 0.5);
    await touch('touchMove', 0.8, 0.8);
    await pen('mouseMoved', 0.4, 0.7);
    await expect.poll(() => solid(pad, 0.6)).toBe(0);
    expect((await solid(pad)) - (await solid(pad, 0.3))).toBe(earlier);
    // The pen lifts; the palm, still there, leaves nothing.
    await pen('mouseReleased', 0.4, 0.7);
    await touch('touchMove', 0.8, 0.6);
    expect(await solid(pad, 0.6)).toBe(0);
    await touch('touchEnd', 0.8, 0.6);
    // A finger never takes over from a pen.
    await pen('mousePressed', 0.3, 0.8);
    await touch('touchStart', 0.8, 0.3);
    await touch('touchMove', 0.8, 0.5);
    expect(await solid(pad, 0.6)).toBe(0);
  });

  /** A palm that stays down at the pad’s right, and a pen. */
  const palmAndPen = async (page: Page, pad: Locator) => {
    const box = await pad.boundingBox();
    if (!box) throw new Error('no pad');
    const cdp = await page.context().newCDPSession(page);
    const at = (x: number, y: number) => ({ x: box.x + x * box.width, y: box.y + y * box.height });
    return {
      touch: (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ id: 1, ...at(x, y) }] }),
      pen: (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', x: number, y: number) =>
        cdp.send('Input.dispatchMouseEvent', {
          type,
          ...at(x, y),
          pointerType: 'pen',
          button: 'left',
          buttons: type === 'mouseReleased' ? 0 : 1,
          clickCount: 1,
        }),
    };
  };

  test('after Clear, a pen brings back nothing from before a palm (#1329)', async ({ page }) => {
    const pad = await openTracing(page);
    const { touch, pen } = await palmAndPen(page, pad);
    await touch('touchStart', 0.2, 0.2);
    await touch('touchMove', 0.2, 0.4);
    await touch('touchEnd', 0.2, 0.4);
    await touch('touchStart', 0.8, 0.3);
    await touch('touchMove', 0.8, 0.5);
    await expect.poll(() => solid(pad, 0.6)).toBeGreaterThan(0);
    // By keyboard: a second finger can't click while the palm is down.
    await page.getByRole('button', { name: 'Clear' }).press('Enter');
    await expect.poll(() => solid(pad)).toBe(0);
    await pen('mousePressed', 0.4, 0.2);
    await pen('mouseMoved', 0.4, 0.5);
    await expect.poll(() => solid(pad)).toBeGreaterThan(0);
    expect((await solid(pad)) - (await solid(pad, 0.3))).toBe(0);
  });

  test('a touch whose lift never arrived keeps its ink when a pen writes (#1329)', async ({
    page,
  }) => {
    const pad = await openTracing(page);
    const { touch, pen } = await palmAndPen(page, pad);
    // The page never hears this touch end.
    await page.evaluate(() => {
      for (const type of ['pointerup', 'lostpointercapture'])
        window.addEventListener(type, (e) => e.stopPropagation(), { capture: true, once: true });
    });
    await touch('touchStart', 0.8, 0.3);
    await touch('touchMove', 0.8, 0.5);
    await touch('touchEnd', 0.8, 0.5);
    await expect.poll(() => solid(pad, 0.6)).toBeGreaterThan(0);
    const finished = await solid(pad, 0.6);
    await pen('mousePressed', 0.4, 0.2);
    await pen('mouseMoved', 0.4, 0.5);
    await expect.poll(() => solid(pad)).toBeGreaterThan(finished);
    expect(await solid(pad, 0.6)).toBe(finished);
  });

  test('a double-click on Next leaves the new pad clean (#1329)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 520 });
    let pad = await openTracing(page);
    /** A stroke downward from a point of the window. */
    const drag = async (x: number, y: number) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + 40, { steps: 4 });
      await page.mouse.up();
    };
    const checked = async () => {
      await pad.scrollIntoViewIfNeeded();
      const box = await pad.boundingBox();
      if (!box) throw new Error('no pad');
      await drag(box.x + box.width / 2, box.y + box.height / 4);
      await page.getByRole('button', { name: 'Check' }).click();
      const next = page.getByRole('button', { name: 'Next' });
      await next.scrollIntoViewIfNeeded();
      const b = await next.boundingBox();
      if (!b) throw new Error('no Next');
      return [b.x + b.width / 2, b.y + b.height / 2] as const;
    };
    let spot = await checked();
    await page.mouse.dblclick(...spot);
    pad = page.getByLabel('Write the letter here');
    await expect(pad).toBeVisible();
    // The second click did land on the new pad.
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, spot)).toBe(
      'CANVAS',
    );
    expect(await solid(pad)).toBe(0);
    await expect(page.getByRole('button', { name: 'Check' })).toBeDisabled();
    // A stroke begun at once, on that very spot, draws.
    await drag(...spot);
    await expect(page.getByRole('button', { name: 'Check' })).toBeEnabled();
    // And with one click on Next: a press there at once is held, then drawn because it moves.
    await page.getByRole('button', { name: 'Clear' }).click();
    spot = await checked();
    await page.mouse.click(...spot);
    await expect(page.getByRole('heading', { name: 'Trace the letter' })).toBeVisible();
    await drag(...spot);
    await expect(page.getByRole('button', { name: 'Check' })).toBeEnabled();
  });

  test('a letter written without its dots isn’t passed (review concern 4)', async ({ page }) => {
    await signedIn(
      page,
      [],
      [],
      { lesson: 1, streak: 0, met: ['letter:beh'], done: false, sessions: 1 },
      WORDS,
    );
    await page.goto('/caravanserai');
    await openStation(page, 'Courtyard', /The slate/);
    const pad = page.getByLabel('Trace the letter here');
    await expect(pad).toBeVisible();
    // The guide is painted once the font has loaded: wait for its ink, not for a guessed time.
    await expect
      .poll(() =>
        pad.evaluate((c: HTMLCanvasElement) => {
          const d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data ?? [];
          let ink = 0;
          for (let i = 3; i < d.length; i += 4) if ((d[i] ?? 0) > 0) ink++;
          return ink;
        }),
      )
      .toBeGreaterThan(0);
    // Read the faint guide off the pad: its cells on a 32-cell grid, split into the body (the
    // largest part) and the rest (the dot).
    const shape = await pad.evaluate((c: HTMLCanvasElement) => {
      const n = 32;
      const d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data ?? [];
      const on = new Set<number>();
      for (let y = 0; y < c.height; y++)
        for (let x = 0; x < c.width; x++)
          if ((d[(y * c.width + x) * 4 + 3] ?? 0) > 0)
            on.add(Math.floor((y * n) / c.height) * n + Math.floor((x * n) / c.width));
      const groups: number[][] = [];
      const seen = new Set<number>();
      for (const start of on) {
        if (seen.has(start)) continue;
        const group: number[] = [];
        const stack = [start];
        seen.add(start);
        while (stack.length) {
          const j = stack.pop() as number;
          group.push(j);
          for (const k of [j - 1, j + 1, j - n, j + n, j - n - 1, j - n + 1, j + n - 1, j + n + 1])
            if (on.has(k) && !seen.has(k)) {
              seen.add(k);
              stack.push(k);
            }
        }
        groups.push(group);
      }
      groups.sort((a, b) => b.length - a.length);
      const xy = (g: number[]) =>
        g.map((j) => [((j % n) + 0.5) / n, (Math.floor(j / n) + 0.5) / n]);
      return { body: xy(groups[0] ?? []), dots: groups.slice(1).map(xy) };
    });
    expect(shape.dots.length).toBe(1);
    const ink = async (cells: number[][]) => {
      const box = await page.getByLabel(/(Trace|Write) the letter here/).boundingBox();
      if (!box) throw new Error('no pad');
      for (const [x, y] of cells) {
        const px = box.x + (x ?? 0) * box.width;
        const py = box.y + (y ?? 0) * box.height;
        await page.mouse.move(px, py);
        await page.mouse.down();
        await page.mouse.move(px + 1, py);
        await page.mouse.up();
      }
    };
    // Tracing: the body only.
    await ink(shape.body);
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByText('Don’t forget the dots.')).toBeVisible();
    // A dot is a tap: one press that never moves draws it (#1323).
    await page.getByRole('button', { name: 'Clear' }).click();
    await ink(shape.body);
    const box = await pad.boundingBox();
    if (!box) throw new Error('no pad');
    const [x = 0, y = 0] = [0, 1].map(
      (k) => shape.dots.flat().reduce((sum, c) => sum + (c[k] ?? 0), 0) / shape.dots.flat().length,
    );
    await page.mouse.click(box.x + x * box.width, box.y + y * box.height);
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByText('Good shape!')).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
    // From memory: the body and the dot.
    const memory = page.getByLabel('Write the letter here');
    await expect(memory).toBeVisible();
    await expect(page.getByText('Don’t forget the dots.')).toBeHidden();
    // Only the main button writes: a right or middle click leaves nothing.
    const inked = () =>
      memory.evaluate(
        (c: HTMLCanvasElement) =>
          c.getContext('2d')?.getImageData(c.width * 0.1, c.height * 0.1, 1, 1).data[3],
      );
    await memory.scrollIntoViewIfNeeded();
    const corner = await memory.boundingBox();
    if (!corner) throw new Error('no pad');
    const tap = (button: 'left' | 'middle' | 'right') =>
      page.mouse.click(corner.x + corner.width * 0.1, corner.y + corner.height * 0.1, { button });
    for (const button of ['right', 'middle'] as const) await tap(button);
    expect(await inked()).toBe(0);
    await expect(page.getByRole('button', { name: 'Check' })).toBeDisabled();
    await ink([...shape.body, ...shape.dots.flat()]);
    // A stray tap in a corner is taken lightly: a few cells outside among hundreds inside.
    await tap('left');
    expect(await inked()).toBe(255);
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByText('Good shape!')).toBeVisible();
  });
});

test.describe('the coffee corner (#45)', () => {
  test.describe('on a phone, with text at 200%', () => {
    test.use({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });

    test('a double tap on “Meet the phrases” leaves the first card there (#1412)', async ({
      page,
    }) => {
      await watchTaps(page);
      await signedIn(page, [], [], null, GREETINGS);
      await page.goto('/caravanserai?open=phrases');
      const meet = page.getByRole('button', { name: 'Meet the phrases' });
      await expect(meet).toBeVisible();
      await page.addStyleTag({ content: ':root { font-size: 200% !important; }' });
      const { x, y } = await doublePress(page, meet, true);
      // Or the test proves nothing: the second tap met the card’s “Next”.
      expect(await lastTwoTaps(page)).toEqual(['Meet the phrases', 'Next']);
      await expect(page.getByText('Meet a phrase · 1 of 15')).toBeVisible();

      // A tap meant for it goes on.
      await pastDoubleTap(page);
      await page.touchscreen.tap(x, y);
      await expect(page.getByText('Meet a phrase · 2 of 15')).toBeVisible();
    });
  });

  test('a held Enter on an answer doesn’t also press “Next” (#1412)', async ({ page }) => {
    // Every phrase of the first set met before: straight to practice.
    const phrasesMet = PHRASE_SETS[0]?.items;
    await signedIn(page, [], [], { phrasesMet }, GREETINGS);
    await page.goto('/caravanserai?open=phrases');
    await page.getByRole('button', { name: 'Practice' }).click();
    const first = page.getByRole('group', { name: 'Choices' }).getByRole('button').first();
    await expect(first).toBeEnabled();
    await heldEnter(page, first, { after: 0 });
    // Still on the first question; a press of its own goes on at once.
    await expect(page.getByText('Understand · 1 of 15')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Understand · 2 of 15')).toBeVisible();
  });

  test('meet a set, understand it by ear, say it, and it is saved', async ({ page }) => {
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls, null, GREETINGS);
    await page.goto('/caravanserai');
    await openStation(page, 'Common room', /Coffee corner/);
    await expect(page.getByRole('heading', { name: 'At the door' })).toBeVisible();
    await page.getByRole('button', { name: 'Meet the phrases' }).click();
    await expect(page.getByText('Meet a phrase · 1 of 15')).toBeVisible();
    await expect(page.getByText('מַרחַבַּא'.normalize('NFC'))).toBeVisible();
    for (let i = 0; i < 14; i++) await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Start practice' }).click();

    for (let i = 0; i < 15; i++) {
      await expect(page.getByText(`Understand · ${i + 1} of 15`)).toBeVisible();
      await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
      await page.getByRole('button', { name: 'Next' }).click();
    }
    await expect(page.getByText('Say it · 1 of 15')).toBeVisible();
    await secondTap(page, page.getByRole('button', { name: 'Close enough' })); // #1217
    for (let i = 0; i < 15; i++) {
      await expect(page.getByText(`Say it · ${i + 1} of 15`)).toBeVisible();
      await page.getByRole('button', { name: 'Close enough' }).click();
    }
    await expect(page.getByText('Coffee corner · done')).toBeVisible();
    await expect.poll(() => calls.some((c) => c.rpc === 'record_progress')).toBe(true);
    const saved = calls.find((c) => c.rpc === 'save_subject_state')?.args as {
      p_state: { phrasesMet: string[] };
    };
    expect(saved.p_state.phrasesMet).toHaveLength(15);
    expect(calls.filter((c) => c.rpc === 'record_review')).toHaveLength(15);
  });

  test('a form to a woman sits after the masculine one and plays from /audio/ (#783)', async ({
    page,
  }) => {
    await listenForAudio(page);
    await signedIn(page, [], [], null, GREETINGS);
    await page.goto('/caravanserai');
    await openStation(page, 'Common room', /Coffee corner/);
    await page.getByRole('button', { name: 'Meet the phrases' }).click();
    for (let i = 0; i < 7; i++) await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('How are you? (to a woman)')).toBeVisible();
    await page.getByRole('button', { name: 'Play the phrase' }).click();
    await expect.poll(() => played(page)).toContain('/audio/phrases/kif-halik.mp3');
  });

  test('our own phrase plays from /audio/, with no signed link asked for (#566)', async ({
    page,
  }) => {
    await listenForAudio(page);
    const signs: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/object/sign/') && r.url().includes('salam')) signs.push(r.url());
    });
    await signedIn(page, [], [], null, GREETINGS);
    await page.goto('/caravanserai');
    await openStation(page, 'Common room', /Coffee corner/);
    await page.getByRole('button', { name: 'Meet the phrases' }).click();
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('Peace be upon you (the greeting, at any hour)')).toBeVisible();
    await page.getByRole('button', { name: 'Play the phrase' }).click();
    await expect.poll(() => played(page)).toContain('/audio/phrases/salam.mp3');
    expect(signs).toEqual([]);
  });
});
