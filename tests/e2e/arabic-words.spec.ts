import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import {
  expect,
  leftBeforeTheMiss,
  pastDoubleTap,
  removedByRelease,
  test,
  fadesDone,
} from './fixtures.ts';
import { openStation } from './inn.ts';
import { deckWord, listenForAudio, played, signedIn, type SubjectCall } from './fake-supabase.ts';
import { pressLog, watchPresses } from './press-log.ts';
import { heldEnter } from './second-tap.ts';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };
import mak from '../../content/arabic/maknuune-words.json' with { type: 'json' };
import grammar from '../../content/arabic/grammar.json' with { type: 'json' };
import voiced from '../../content/arabic/maknuune-voiced.json' with { type: 'json' };
import { LONG_CHOICE } from '../../src/subjects/arabic/lesson/questions.ts';
import { fromTheSquare } from './opening.ts';

// The innkeeper's table (#160): the word path's first chapter, with deck-like rows under the
// ids of content/arabic/core-words.json (everyday words, not the deck's own).
const FIRST = (pack.items[0]?.data.words ?? []).slice(0, 8);
const ARABIC = ['نعم', 'لا', 'شكرا', 'عفوا', 'آسف', 'مرحبا', 'صباح', 'أهلا'];
const WORDS = FIRST.map((w, i) => ({
  ...deckWord(i + 1, ARABIC[i] ?? 'كلمة', w.gloss),
  item_id: w.deck,
}));
// A sentence for the first grammar card (content/arabic/grammar.json), also not the deck's own.
const READY = { ...deckWord(9, 'أنا جاهز!', 'I’m ready!'), item_id: 'pcav:4703' };
const ROWS = [...WORDS, READY];
const GUEST = { lesson: 8, done: true, guest: true, ranks: ['guest'] };

test.describe('Arabic word lessons (#160)', () => {
  test('are locked until the Painted Sign is passed', async ({ page }) => {
    await signedIn(page, [], [], { lesson: 3 }, WORDS);
    await page.goto('/caravanserai');
    // Its sign says what opens it, and a press says the same instead of opening it.
    await openStation(page, 'Common room', /The innkeeper’s table/);
    const panel = page.getByRole('dialog', { name: 'The innkeeper’s table' });
    await expect(panel).toContainText('Opens at step 25 · The Innkeeper’s Table');
    await pastDoubleTap(page);
    await panel.getByRole('button', { name: 'Close' }).click();
    await expect(panel).toHaveCount(0);
    // Asked for by address, the shut table says so on a wooden board, not bare on the wall.
    await page.goto('/caravanserai?open=words');
    const shut = page.getByText(/opens once you’re a guest of the house/);
    await expect(shut).toBeVisible();
    await expect(shut).toHaveCSS('border-top-style', 'solid');
    await expect(shut).not.toHaveCSS('border-image-source', 'none');
    // Centered like every other card, not against the back button's edge.
    const card = await shut.boundingBox();
    const width = page.viewportSize()?.width ?? 0;
    expect(Math.abs((card?.x ?? 0) * 2 + (card?.width ?? 0) - width)).toBeLessThan(4);
  });

  test('5 right in a row shows a quiet combo mark, and no sooner (#787)', async ({ page }) => {
    await listenForAudio(page);
    const state = {
      ...GUEST,
      words: { chapter: 1, met: FIRST.map((w) => w.deck), cards: ['grammar:no-is'] },
    };
    await signedIn(page, [], [], state, WORDS);
    await page.goto('/caravanserai?open=words');
    await page.getByRole('button', { name: 'Start a session' }).click();
    const done = new Set<number>();
    const kicker = page.getByText(/^(Listen|Read|Recall) · \d+ of \d+$/);
    for (let i = 1; i <= 5; i++) {
      await expect(kicker).toContainText(`· ${i} of`);
      const kind = (await kicker.textContent())?.split(' ')[0];
      const lastWord = async () =>
        Number(/w(\d+)\.mp3$/.exec((await played(page)).at(-1) ?? '')?.[1]);
      let gloss = '';
      if (kind === 'Listen') {
        // Each word comes once, so the newest recording not yet answered is this question's.
        await expect
          .poll(async () => !done.has(await lastWord()) && (await lastWord()) > 0)
          .toBe(true);
        gloss = FIRST[(await lastWord()) - 1]?.gloss ?? '';
      } else if (kind === 'Read') {
        const arabic = (await page.locator('.arabic__word').textContent()) ?? '';
        gloss = FIRST[ARABIC.indexOf(arabic)]?.gloss ?? '';
      } else {
        gloss = (await page.locator('.arabic__word--meaning').textContent()) ?? '';
      }
      done.add(FIRST.findIndex((w) => w.gloss === gloss) + 1);
      const choices = page.getByRole('group', { name: 'Choices' });
      const pick = kind === 'Recall' ? ARABIC[FIRST.findIndex((w) => w.gloss === gloss)] : gloss;
      await choices.getByRole('button', { name: pick, exact: true }).click();
      await expect(page.getByText('Right!', { exact: true })).toBeVisible();
      // The mark shows on the fifth right answer only, inside the polite live region.
      if (i < 5) await expect(page.getByText('Combo ×1')).toHaveCount(0);
      else await expect(page.locator('[aria-live="polite"]').getByText('Combo ×1')).toBeVisible();
      if (i < 5) await page.getByRole('button', { name: 'Next', exact: true }).click();
    }
  });

  test('one new word: Enter on “Practice” hands the focus to the first question (#1621)', async ({
    page,
  }) => {
    await listenForAudio(page);
    const met = FIRST.slice(1).map((w) => w.deck);
    const state = { ...GUEST, words: { chapter: 1, met, cards: ['grammar:no-is'] } };
    await signedIn(page, [], [], state, WORDS);
    await page.goto('/caravanserai?open=words');
    await page.getByRole('button', { name: 'Start a session' }).press('Enter');
    await pastDoubleTap(page);
    await page.getByRole('button', { name: 'Practice' }).press('Enter');
    await expect(page.getByText(/^(Listen|Read|Recall) · 1 of /)).toBeVisible();
    await expect(page.locator('.lesson__card h2')).toBeFocused();
  });

  test('a regular whose trial you passed tells you a tale (#491)', async ({ page }) => {
    await signedIn(
      page,
      [],
      [],
      {
        ...GUEST,
        words: { chapter: 2, met: [], sessions: 2, cards: ['grammar:no-is'], trials: [2] },
      },
      ROWS,
    );
    await page.goto('/caravanserai?open=words');
    await page.getByRole('button', { name: 'Tales · 1' }).click();
    await expect(page.getByRole('heading', { name: 'Tales at the table' })).toBeFocused(); // #803
    await page.getByRole('button', { name: /Salim at the gate/ }).click();
    await expect(page.getByText('أنا بْخيْر، شُكْراً.')).toBeVisible();
    await expect(page.getByText('I’m fine, thanks.')).toBeHidden();
    await page.getByRole('button', { name: 'Show the English' }).click();
    await expect(page.getByText('I’m fine, thanks.')).toBeVisible();
    await page.getByRole('button', { name: 'Back to the tales' }).click();
    await page.getByRole('button', { name: 'Back to the table' }).click();
    await expect(page.getByRole('button', { name: 'Tales · 1' })).toBeFocused();
  });

  test('a verb shaped like a binyan says so, and opens to how (ADR 0002)', async ({ page }) => {
    // pcav:0220 is chapter 1's "to be called" (it- and a doubled middle: hitpaʿel).
    const CALLED = { ...deckWord(20, 'اِتْسمّى', 'to be called'), item_id: 'pcav:0220' };
    await signedIn(page, [], [], GUEST, [CALLED, READY]);
    await page.goto('/caravanserai?open=words&run=short');
    await page.getByRole('button', { name: 'Start a session' }).click();
    await page.getByRole('button', { name: 'Got it' }).click();
    await expect(page.getByText('New word · 1 of 1')).toBeVisible();
    const badge = page.getByRole('button', { name: /^Shaped like hitpaʿel/ });
    await expect(badge).toHaveAttribute('aria-expanded', 'false');
    await badge.click();
    await expect(badge).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText(/^it- in front and a doubled middle letter/)).toBeVisible();
  });

  test('meet new words, practice them, and the session is saved', async ({ page }) => {
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls, GUEST, ROWS);
    await page.goto('/caravanserai');
    await openStation(page, 'Common room', /The innkeeper’s table/);
    await expect(page.getByRole('heading', { name: 'Hello, me and you' })).toBeVisible();
    await page.goto('/caravanserai?open=words&run=short');
    await page.getByRole('button', { name: 'Start a session' }).click();

    // The chapter's grammar card comes first (#162), with its deck sentence.
    await expect(page.getByRole('heading', { name: 'No word for “is”' })).toBeVisible();
    await expect(page.getByText('I’m ready!')).toBeVisible();
    await page.getByRole('button', { name: 'Got it' }).click();

    // Meet: the chapter's first 3 words, in teaching order, with our glosses.
    await expect(page.getByText('New word · 1 of 3')).toBeVisible();
    await expect(page.getByText(FIRST[0]?.gloss ?? '', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Next word' }).click();
    await page.getByRole('button', { name: 'Next word' }).click();
    await page.getByRole('button', { name: 'Practice' }).click();

    // Practice: one question a word, answered with the first choice.
    for (let i = 0; i < 3; i++) {
      await expect(
        page.getByText(new RegExp(`^(Listen|Read|Recall) · ${i + 1} of 3$`)),
      ).toBeVisible();
      await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
      await page.getByRole('button', { name: 'Next' }).click();
    }
    await expect(page.getByText('The innkeeper’s table · done')).toBeVisible();

    // The session finished a step of the road: its story line leaves the way on its full height
    // (#1034), and only the way on is gold.
    await expect(page.locator('.road-next__done')).toBeVisible();
    const next = page.locator('.road-next__go');
    expect(
      await next.evaluate((el: HTMLElement) => el.scrollHeight - el.clientHeight),
    ).toBeLessThanOrEqual(0);
    const paint = (el: Element) => getComputedStyle(el).borderImageSource;
    expect(await next.evaluate(paint)).not.toBe(
      await page.getByRole('button', { name: 'Another session' }).evaluate(paint),
    );

    await expect.poll(() => calls.some((c) => c.rpc === 'save_subject_state')).toBe(true);
    const saved = calls.find((c) => c.rpc === 'save_subject_state')?.args as {
      p_state: { words: { met: string[]; sessions: number; cards: string[] } };
    };
    expect(saved.p_state.words.cards).toEqual(['grammar:no-is']);
    expect(saved.p_state.words.met.sort()).toEqual(
      FIRST.slice(0, 3)
        .map((w) => w.deck)
        .sort(),
    );
    expect(saved.p_state.words.sessions).toBe(1);
    const reviewed = calls
      .filter((c) => c.rpc === 'record_review')
      .map((c) => (c.args as { p_item: string }).p_item);
    expect(reviewed.sort()).toEqual(
      FIRST.slice(0, 3)
        .map((w) => `word:${w.deck}`)
        .sort(),
    );
  });

  test('a held Enter on “Next word” moves one word on and never presses “Practice” (#1412)', async ({
    page,
  }) => {
    await signedIn(page, [], [], GUEST, ROWS);
    await page.goto('/caravanserai?open=words&run=short');
    await page.getByRole('button', { name: 'Start a session' }).click();
    await page.getByRole('button', { name: 'Got it' }).click();
    await expect(page.getByText('New word · 1 of 3')).toBeVisible();
    await pastDoubleTap(page);
    await heldEnter(page, page.getByRole('button', { name: 'Next word' }), { after: 0 });
    // A press of its own counts at once, on to the last word: one word for the hold, one for it.
    await page.keyboard.press('Enter');
    await expect(page.getByText('New word · 3 of 3')).toBeVisible();
    await pastDoubleTap(page);
    await page.keyboard.press('Enter');
    await expect(page.getByText(/^(Listen|Read|Recall) · 1 of 3$/)).toBeVisible();
  });

  test('a held Enter on an answer doesn’t also press “Next” (#1412)', async ({ page }) => {
    await signedIn(page, [], [], GUEST, ROWS);
    await page.goto('/caravanserai?open=words&run=short');
    for (const name of ['Start a session', 'Got it', 'Next word', 'Next word', 'Practice'])
      await page.getByRole('button', { name, exact: true }).click();
    const first = page.getByRole('group', { name: 'Choices' }).getByRole('button').first();
    await expect(first).toBeEnabled();
    await heldEnter(page, first, { after: 0 });
    // Still on the first question; a press of its own goes on at once.
    await expect(page.getByText(/^(Listen|Read|Recall) · 1 of 3$/)).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByText(/^(Listen|Read|Recall) · 2 of 3$/)).toBeVisible();
  });

  // ---- By keyboard: the focus goes with the cards (#1749, #1412)

  /** Enter on a button, once it is there and the double-press guard is over. */
  async function enterOn(button: Locator) {
    await expect(button).toBeEnabled();
    await pastDoubleTap(button.page());
    await button.press('Enter');
  }
  const named = (page: Page, name: string | RegExp) =>
    page.getByRole('button', { name, exact: true });
  /** The focus is on a heading or a control of the card in view. */
  const placeKept = (page: Page) =>
    expect(page.locator('.lesson__card :is(h1, h2, h3, button, a, input):focus')).toHaveCount(1);
  const DONE = 'The innkeeper’s table · done';

  test('by keyboard: a session ends on the result’s heading (#1749)', async ({ page }) => {
    await signedIn(page, [], [], GUEST, ROWS);
    await page.goto('/caravanserai?open=words&run=short');
    for (const name of ['Start a session', 'Got it', 'Next word', 'Next word', 'Practice'])
      await enterOn(named(page, name));
    for (let i = 1; i <= 3; i++) {
      await expect(page.getByText(new RegExp(`· ${i} of 3$`))).toBeVisible();
      await enterOn(page.getByRole('group', { name: 'Choices' }).getByRole('button').first());
      await enterOn(named(page, 'Next'));
    }
    await expect(page.getByText(DONE)).toBeVisible();
    await expect(page.getByRole('heading', { name: DONE })).toBeFocused();
    // And on to another one.
    await enterOn(named(page, 'Another session'));
    await expect(page.getByRole('heading', { name: 'Hello, me and you' })).toBeFocused();
  });

  test('by keyboard: “Nothing was graded” has the focus on its heading too (#1749)', async ({
    page,
  }) => {
    const state = { ...GUEST, words: { chapter: 1, cards: ['grammar:no-is'] } };
    // One word, so one question, asked by ear, and no recording gets through: it can be skipped.
    await signedIn(page, [], [], state, WORDS.slice(0, 1));
    await page.route('**/*.mp3*', (route) => route.abort());
    await page.goto('/caravanserai?open=words');
    for (const name of ['Start a session', 'Practice', 'Skip it']) await enterOn(named(page, name));
    await expect(page.getByText(/^Nothing was graded/)).toBeVisible();
    await expect(page.getByRole('heading', { name: DONE })).toBeFocused();
  });

  test('by keyboard: a grammar card and a tale opened keep the focus, there and back (#1412)', async ({
    page,
  }) => {
    const words = { chapter: 2, met: [], sessions: 2, cards: ['grammar:no-is'], trials: [2] };
    await signedIn(page, [], [], { ...GUEST, words }, ROWS);
    await page.goto('/caravanserai?open=words');
    for (const [list, card, shown, back] of [
      ['Grammar book · 1', /No word for “is”/, 'No word for “is”', 'Back to the book'],
      ['Tales · 1', /Salim at the gate/, 'Salim at the gate', 'Back to the tales'],
    ] as const) {
      await enterOn(named(page, list));
      await enterOn(page.getByRole('button', { name: card }));
      await expect(page.getByRole('heading', { name: shown })).toBeVisible();
      await placeKept(page);
      await enterOn(named(page, back));
      await expect(named(page, back)).toHaveCount(0);
      await placeKept(page);
      await enterOn(named(page, 'Back to the table'));
      await expect(named(page, list)).toBeFocused();
    }
  });

  test('a held Enter on “Start a session” doesn’t also press “Got it” (#1412)', async ({
    page,
  }) => {
    await signedIn(page, [], [], GUEST, ROWS);
    await page.goto('/caravanserai?open=words&run=short');
    await heldEnter(page, named(page, 'Start a session'));
    // Still on the grammar card; a press of its own goes on.
    await expect(named(page, 'Got it')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.getByText('New word · 1 of 3')).toBeVisible();
  });

  test('a script missing in the middle of a lesson doesn’t reload the page (#990)', async ({
    page,
  }) => {
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls, GUEST, ROWS);
    let missed = 0;
    await page.route('**/assets/scheduler-*.js', (route) => {
      missed++;
      return route.fulfill({ status: 404, body: 'Not found' });
    });
    let loads = 0;
    page.on('request', (r) => {
      if (r.isNavigationRequest()) loads++;
    });
    await page.goto('/caravanserai?open=words&run=short');
    await page.getByRole('button', { name: 'Start a session' }).click();
    await page.getByRole('button', { name: 'Got it' }).click();
    for (const name of ['Next word', 'Next word', 'Practice']) {
      await page.getByRole('button', { name }).click();
    }
    for (let i = 0; i < 3; i++) {
      await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
      await page.getByRole('button', { name: 'Next', exact: true }).click();
    }
    await expect(page.getByText('The innkeeper’s table · done')).toBeVisible();
    await expect.poll(() => calls.some((c) => c.rpc === 'save_subject_state')).toBe(true);
    expect(missed).toBeGreaterThan(0);
    expect(loads).toBe(1);
  });

  test('a table whose words a release moved opens after one reload (#990)', async ({ page }) => {
    await signedIn(page, [], [], GUEST, ROWS);
    const seen = await removedByRelease(page, '**/assets/ownSentences-*.js');
    await page.goto('/caravanserai?open=words');
    await expect(page.getByRole('button', { name: 'Start a session' })).toBeVisible();
    expect(seen).toEqual({ loads: 2, missed: 1 });
  });

  test('a table left before its words went missing doesn’t reload the next screen (#990)', async ({
    page,
  }) => {
    await signedIn(page, [], [], GUEST, ROWS);
    await leftBeforeTheMiss(page, '**/assets/ownSentences-*.js', {
      open: () => fromTheSquare(page, '/caravanserai?open=words'),
      leave: () => page.getByRole('button', { name: '← Caravanserai' }).click(),
    });
  });

  test('keep the grammar cards you have read in a book', async ({ page }) => {
    const state = { ...GUEST, words: { chapter: 1, cards: ['grammar:no-is'] } };
    await signedIn(page, [], [], state, ROWS);
    await page.goto('/caravanserai?open=words');
    // The word lessons sit at the innkeeper's table, seen up close (#1043).
    await expect(page.locator('.hall-backdrop[data-hall="inn"] picture img')).toHaveClass(
      /place-picture--in/,
    );
    await page.getByRole('button', { name: 'Grammar book · 1' }).click();
    // Focus follows the view (#803): its heading on open, its button on the way back.
    await expect(page.getByRole('heading', { name: 'Grammar book' })).toBeFocused();
    await page.getByRole('button', { name: /No word for “is”/ }).click();
    await expect(page.getByText('I’m ready!')).toBeVisible();
    await page.getByRole('button', { name: 'Back to the book' }).click();
    await page.getByRole('button', { name: 'Back to the table' }).click();
    await expect(page.getByRole('button', { name: 'Grammar book · 1' })).toBeFocused();
    // Read already: a session goes straight to the new words.
    await page.getByRole('button', { name: 'Start a session' }).click();
    await expect(page.getByText(/^New word · 1 of/)).toBeVisible();
  });

  test('a word with no deck sentence shows our own, text only (#164)', async ({ page }) => {
    const state = { ...GUEST, words: { chapter: 1, cards: ['grammar:no-is'] } };
    await signedIn(page, [], [], state, ROWS);
    await page.goto('/caravanserai?open=words');
    await page.getByRole('button', { name: 'Start a session' }).click();
    // The first three words have deck sentences; the fourth (“you’re welcome”) doesn’t.
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next word' }).click();
    await expect(page.getByText(/^New word · 4 of/)).toBeVisible();
    await expect(page.getByText('Our own sentence · no recording')).toBeVisible();
    await expect(page.getByText('Thank you! — You’re welcome.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play the sentence' })).toHaveCount(0);
  });

  test('a passed chapter opens its regular’s trial, and the attempt is saved (#161)', async ({
    page,
  }) => {
    const calls: SubjectCall[] = [];
    // Chapter 1 passed: Salim the carter's trial is ready. The fake deck has 8 of its words.
    // Chapter 1 walked to its trial:2, so the road, and the bar with it, stands in chapter 2.
    const walked = arabicSeed(ARABIC_ROAD.findIndex((step) => step.id === 'trial:2')) as object;
    const state = { ...walked, words: { chapter: 2, cards: ['grammar:no-is'] } };
    await signedIn(page, [], calls, state, ROWS);
    await page.goto('/caravanserai');
    await expect(
      page.getByRole('button', { name: 'Chapter 2: The Carter’s Greeting' }),
    ).toBeVisible();
    await openStation(page, 'Common room', /^The Carter’s Roll Call/);
    await page.getByRole('button', { name: 'Begin the trial' }).click();

    // The trial asks one question a chapter word (8 in the fake deck), answered with the first
    // choice: the pass itself is covered by regulars.test.ts, this checks the screens and the save.
    for (let i = 0; i < FIRST.length; i++) {
      await expect(
        page.getByText(new RegExp(`^(Listen|Read|Recall) · ${i + 1} of ${FIRST.length}$`)),
      ).toBeVisible();
      await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
      await page.getByRole('button', { name: 'Next' }).click();
    }
    await expect(page.getByText(/The Carter’s Roll Call/).first()).toBeVisible();
    await expect.poll(() => calls.some((c) => c.rpc === 'save_subject_state')).toBe(true);
    const saved = calls.find((c) => c.rpc === 'save_subject_state')?.args as {
      p_state: { words: { chapter: number; trials?: number[] } };
    };
    // A trial never moves the word chapter; a pass adds road 2 to the trials.
    expect(saved.p_state.words.chapter).toBe(2);
    expect([[], [2]]).toContainEqual(saved.p_state.words.trials ?? []);
  });

  test('sentence-long choices stack on a phone, and a miss quotes the sentence (review, 2026-11-15)', async ({
    page,
  }) => {
    // Chapter 111 teaches whole sentences ("I’m going to the dentist’s for a check-up…").
    const ch = pack.items.find((c) => c.data.chapter === 111)?.data;
    // Only the sentences: a round drawn from the chapter's short words had no long choice.
    const sentences = (ch?.words ?? []).filter((w) => w.gloss.length > LONG_CHOICE);
    const rows = sentences.map((w, i) => ({
      ...deckWord(i + 1, `ما بسمع شو بحكوا، ممكن تعلّي الصوت شوي ${i + 1}`, w.gloss),
      item_id: w.deck,
    }));
    const state = { ...GUEST, words: { chapter: 111, cards: [] } };
    await signedIn(page, [], [], state, rows);
    await page.goto('/caravanserai?open=words&run=short');
    await page.getByRole('button', { name: 'Start a session' }).click();
    // Chapter 111's grammar card comes first, then the meet card sets a sentence-long word
    // smaller.
    await page.getByRole('button', { name: 'Got it' }).click();
    await expect(page.locator('.arabic__phrase-ar.is-long').first()).toHaveCSS('font-size', '26px');
    for (const name of ['Next word', 'Next word', 'Practice']) {
      await page.getByRole('button', { name, exact: true }).click();
    }
    for (let i = 0; i < 3; i++) {
      const choices = page.getByRole('group', { name: 'Choices' });
      await expect(choices).toBeVisible();
      await expect(choices).toHaveClass(/is-long/);
      {
        const columns = await choices.evaluate(
          (el) => getComputedStyle(el).gridTemplateColumns.split(' ').length,
        );
        expect(columns).toBe(test.info().project.name === 'phone' ? 1 : 2);
      }
      await choices.getByRole('button').first().click();
      // A sentence is quoted whole, with no second period after its own.
      await expect(page.locator('.arabic__feedback--word > p').first()).toHaveText(
        /^(Right!|Not quite: it was (“.+[.?!؟]”|[^“].*[^.?!]\.))$/,
      );
      await page.getByRole('button', { name: 'Next', exact: true }).click();
    }
  });

  test('chapter 114 teaches a Maknuune word, its recording from /audio/ (#779)', async ({
    page,
  }) => {
    // The first voiced word in Maknuune's ranked order is the chapter's first new word.
    const first = mak.words.find((w) => voiced.ids.includes(w.id));
    expect(first).toBeDefined();
    const asked = page.waitForRequest(`**/audio/words/${first?.id}.mp3`);
    await signedIn(
      page,
      [],
      [],
      {
        ...GUEST,
        words: {
          chapter: 114,
          met: FIRST.map((w) => w.deck), // the deck words met: the session's new words are Maknuune's
          sessions: 0,
          cards: grammar.items.map((g) => g.id), // every grammar card seen: the first screen is the word
        },
      },
      WORDS, // every account reads the deck (ADR 0050); without it the table says so
    );
    await page.goto('/caravanserai?open=words&run=short');
    // The first Maknuune chapter's intro credits the dictionary (#780).
    await expect(page.getByRole('link', { name: 'Maknuune' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'CC BY-SA 4.0' })).toBeVisible();
    await page.getByRole('button', { name: 'Start a session' }).click();
    await expect(page.getByText('New word · 1 of 3')).toBeVisible();
    await expect(page.getByText(first?.lemma ?? '', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Play the word' }).click();
    await asked;
  });

  test('the root explorer lists the met words that share a root, each playable (#782)', async ({
    page,
  }) => {
    // Two voiced Maknuune words with one root, and no other voiced word spelled like either.
    const bare = (a: string) => a.replace(/[\u064b-\u0652\u0670\u0640]/g, '');
    const voicedWords = mak.words.filter((w) => voiced.ids.includes(w.id) && w.root !== 'NTWS');
    const pair = voicedWords
      .filter((a) => voicedWords.filter((b) => bare(b.lemma) === bare(a.lemma)).length === 1)
      .filter(
        (a, _, all) =>
          all.filter((b) => b.root === a.root).length === 2 && !ARABIC.includes(a.lemma),
      );
    const [one, two] = pair.filter((w) => w.root === pair[0]?.root);
    expect(one && two).toBeTruthy();
    const asked = page.waitForRequest(`**/audio/words/${one?.id}.mp3`);
    await signedIn(
      page,
      [],
      [],
      {
        ...GUEST,
        words: {
          chapter: 114,
          met: [`mak:${one?.id}`, `mak:${two?.id}`],
          sessions: 0,
          cards: grammar.items.map((g) => g.id),
        },
      },
      WORDS,
    );
    await page.goto('/caravanserai?open=words');
    await page.getByRole('button', { name: 'Roots · 1' }).click();
    await expect(page.getByRole('heading', { name: 'Roots', exact: true })).toBeFocused(); // #803
    const root = page.getByRole('heading', { level: 3 });
    await expect(root).toHaveText(one?.root.split('.').join(' ') ?? '');
    await expect(root).toHaveAttribute('lang', 'ar');
    const shown = (gloss = '') => gloss.replace(/;\s*/g, '; '); // as the path shows Maknuune's glosses
    await expect(page.getByText(shown(one?.gloss), { exact: true })).toBeVisible();
    await expect(page.getByText(shown(two?.gloss), { exact: true })).toBeVisible();
    await fadesDone(page);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
    await page.getByRole('button', { name: `Play ${one?.lemma}` }).click();
    await asked;
    await page.getByRole('button', { name: 'Back to the table' }).click();
    await expect(page.getByRole('button', { name: 'Roots · 1' })).toBeFocused();
  });

  test('a lone met word has no Roots button (#782)', async ({ page }) => {
    const one = mak.words.find((w) => voiced.ids.includes(w.id) && w.root !== 'NTWS');
    await signedIn(
      page,
      [],
      [],
      {
        ...GUEST,
        words: {
          chapter: 114,
          met: [`mak:${one?.id}`],
          sessions: 0,
          cards: grammar.items.map((g) => g.id),
        },
      },
      WORDS,
    );
    await page.goto('/caravanserai?open=words');
    await expect(page.getByRole('button', { name: 'Start a session' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Roots/ })).toHaveCount(0);
  });
  test.describe('a held save, with its presses noted', () => {
    test.afterEach(async ({ page }, testInfo) => {
      if (testInfo.status !== testInfo.expectedStatus) await pressLog(page, testInfo);
    });

    test('words whose review waits to be saved are not due until it is (#1335)', async ({
      page,
    }) => {
      await watchPresses(page);
      const calls: SubjectCall[] = [];
      const [due, fresh] = [FIRST.slice(0, 3), FIRST.slice(3, 6)];
      const state = {
        ...GUEST,
        words: { chapter: 1, met: due.map((w) => w.deck), cards: ['grammar:no-is'] },
      };
      await signedIn(page, [], calls, state, WORDS);
      // The database, which never got the review, still calls the three words due.
      await page.route('**/rest/v1/review_cards*', (route) => {
        const q = new URL(route.request().url()).searchParams;
        if (q.get('select') !== 'item_id,due' || q.get('subject_id') !== 'eq.arabic')
          return route.fallback();
        return route.fulfill({
          json: due.map((w) => ({ item_id: `word:${w.deck}`, due: '2026-01-01T00:00:00Z' })),
        });
      });
      let down = true;
      await page.route('**/rest/v1/rpc/save_session_on', (route) =>
        down ? route.fulfill({ status: 500, json: { message: 'down' } }) : route.fallback(),
      );
      const go = (to: string) =>
        page.evaluate((path) => {
          history.pushState(null, '', path);
          dispatchEvent(new PopStateEvent('popstate'));
        }, to);
      const answerThree = async () => {
        for (let i = 0; i < 3; i++) {
          await expect(page.getByText(new RegExp(` · ${i + 1} of 3$`))).toBeVisible();
          await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
          await page.getByRole('button', { name: 'Next', exact: true }).click();
        }
      };

      await page.goto('/caravanserai?open=words&run=short');
      await page.getByRole('button', { name: 'Start a session' }).click();
      await answerThree();
      await expect(page.getByText('Not saved yet.')).toBeVisible();

      // Elsewhere in the app, no reload: the ledger doesn't count them, and the table, opened
      // again, brings new words instead of them.
      await go('/house#ledger');
      const inn = page.getByRole('region', { name: 'Ledger' });
      await expect(inn.getByRole('region', { name: 'Caravanserai' })).toContainText('Reviews due0');
      await go('/caravanserai?open=words&run=short');
      await page.getByRole('button', { name: 'Start a session' }).click();
      await expect(page.getByText('New word · 1 of 3')).toBeVisible();

      down = false;
      await page.getByRole('button', { name: 'Next word' }).click();
      await page.getByRole('button', { name: 'Next word' }).click();
      await page.getByRole('button', { name: 'Practice' }).click();
      await answerThree();
      // The held save goes first: each word of both rounds is counted once.
      const reviewed = () =>
        calls
          .filter((c) => c.rpc === 'record_review')
          .map((c) => (c.args as { p_item: string }).p_item)
          .sort();
      await expect.poll(reviewed).toEqual([...due, ...fresh].map((w) => `word:${w.deck}`).sort());
    });
  });
});
