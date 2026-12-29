import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, pastDoubleTap, test, fadesDone } from './fixtures.ts';
import { openStation } from './inn.ts';
import { deckWord, signedIn, type SubjectCall } from './fake-supabase.ts';
import { pressLog, watchPresses } from './press-log.ts';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };
import mak from '../../content/arabic/maknuune-words.json' with { type: 'json' };
import grammar from '../../content/arabic/grammar.json' with { type: 'json' };
import voiced from '../../content/arabic/maknuune-voiced.json' with { type: 'json' };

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
  // Also on the phone: the way on was squashed there (#1034).
  test(
    'meet new words, practice them, and the session is saved',
    { tag: '@phone' },
    async ({ page }) => {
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
        // A session under way asks before it is left (#1416).
        if (i === 0) {
          await page.getByRole('button', { name: '← Caravanserai' }).click();
          await expect(page.getByText(/go back again to leave/i)).toBeVisible();
        }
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
    },
  );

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

  test('by keyboard: a grammar card and a tale opened keep the focus, there and back (#1412)', async ({
    page,
  }) => {
    const words = { chapter: 2, met: [], sessions: 2, cards: ['grammar:no-is'], trials: [2] };
    await signedIn(page, [], [], { ...GUEST, words }, ROWS);
    await page.goto('/caravanserai?open=words');
    for (const [list, card, shown, inside, back] of [
      [
        'Grammar book · 1',
        /No word for “is”/,
        'No word for “is”',
        'I’m ready!',
        'Back to the book',
      ],
      [
        'Tales · 1',
        /Salim at the gate/,
        'Salim at the gate',
        'أنا بْخيْر، شُكْراً.',
        'Back to the tales',
      ],
    ] as const) {
      await enterOn(named(page, list));
      await enterOn(page.getByRole('button', { name: card }));
      await expect(page.getByRole('heading', { name: shown })).toBeVisible();
      await expect(page.getByText(inside)).toBeVisible();
      await placeKept(page);
      // A tale’s English is one press away (#491).
      if (list === 'Tales · 1') {
        const english = page.locator('.arabic__sentence-en');
        await expect(english).toHaveCount(0);
        await enterOn(named(page, 'Show the English'));
        await expect(english.first()).toBeVisible();
      }
      await enterOn(named(page, back));
      await expect(named(page, back)).toHaveCount(0);
      await placeKept(page);
      await enterOn(named(page, 'Back to the table'));
      await expect(named(page, list)).toBeFocused();
    }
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
