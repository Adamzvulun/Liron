import type { Locator, Page } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { openStation } from './inn.ts';
import {
  GREETINGS,
  lessonWord,
  listenForAudio,
  played,
  signedIn,
  type SubjectCall,
} from './fake-supabase.ts';
import { doublePress, heldEnter, lastTwoTaps, secondTap, watchTaps } from './second-tap.ts';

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
    // A card at a time: a second press at once turns none (#1412).
    const nextCard = async () => {
      await pastDoubleTap(page);
      await page.getByRole('button', { name: 'Next' }).click();
    };
    for (let i = 0; i < 4; i++) await nextCard();
    await expect(page.getByText('Like י', { exact: true })).toBeVisible();
    // Then lesson 1's vowel marks (#40): fatha, kasra, damma, each with its niqqud twin.
    await nextCard();
    await expect(page.getByText('Meet a vowel mark · 6 of 8')).toBeVisible();
    await expect(page.getByText(/fatḥa/)).toBeVisible();
    await nextCard();
    await nextCard();
    await pastDoubleTap(page);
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

  test('by keyboard: a new player meets and practices, and keeps the focus (#1412)', async ({
    page,
  }) => {
    // Two words, so a short round: each is heard once and read once.
    await signedIn(page, [], [], null, WORDS.slice(0, 2));
    await page.goto('/caravanserai?open=lesson');
    await enterOn(named(page, 'Start from the beginning'));
    await keptOn(page, 'Meet a letter · 1 of 8');
    // A held Enter moves one card on.
    await pastDoubleTap(page);
    await heldEnter(page, named(page, 'Next'));
    for (let i = 2; i <= 8; i++) {
      await keptOn(page, `Meet a ${i <= 5 ? 'letter' : 'vowel mark'} · ${i} of 8`);
      // Also from the last letter to the first mark, where the card is another component.
      await expect(named(page, i < 8 ? 'Next' : 'Start practice')).toBeFocused();
      await enterOn(named(page, i < 8 ? 'Next' : 'Start practice'));
    }
    const choice = page.getByRole('group', { name: 'Choices' }).getByRole('button').first();
    for (const line of ['Listen · 1', 'Listen · 2', 'Read · 3', 'Read · 4']) {
      await keptOn(page, `${line} of 4`);
      if (line === 'Listen · 1') {
        // Held on an answer, it doesn’t also press “Next”.
        await pastDoubleTap(page);
        await expect(choice).toBeEnabled();
        await heldEnter(page, choice);
        await expect(page.getByText('Listen · 1 of 4')).toBeVisible();
      } else await enterOn(choice);
      await enterOn(named(page, 'Next'));
    }
    await endedOnHeading(page);
    await enterOn(named(page, 'Practice again'));
    await keptOn(page, 'Listen · 1 of 4');
  });

  test.describe('on a small phone', () => {
    test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

    test('a quick double press on “Next” turns one letter card, by finger and by Enter (#1412)', async ({
      page,
    }) => {
      await watchTaps(page);
      await signedIn(page, [], [], null, WORDS);
      await page.goto('/caravanserai?open=lesson');
      await named(page, 'Start from the beginning').tap();
      const next = named(page, 'Next');
      const card = page.getByText(/^Meet a letter · \d of 8$/);
      await expect(next).toBeVisible();
      await pastDoubleTap(page);
      await doublePress(page, next, true);
      // Or the test proves nothing: the second tap met the next card’s “Next”.
      expect(await lastTwoTaps(page)).toEqual(['Next', 'Next']);
      await expect(card).toHaveText('Meet a letter · 2 of 8');
      // A second press that is meant, a moment later, goes on.
      await next.tap();
      await expect(card).toHaveText('Meet a letter · 3 of 8');

      await pastDoubleTap(page);
      await next.focus();
      const first = page.keyboard.press('Enter');
      await page.waitForTimeout(120);
      await Promise.all([first, page.keyboard.press('Enter')]);
      // Long enough for what the second press did to show.
      await page.waitForTimeout(600);
      await expect(card).toHaveText('Meet a letter · 4 of 8');
      await next.press('Enter');
      await expect(card).toHaveText('Meet a letter · 5 of 8');

      // From the letters to the marks “Next” is a new button: it has the focus, and a doubled
      // press still turns one card.
      await pastDoubleTap(page);
      const doubled = page.keyboard.press('Enter');
      await page.waitForTimeout(120);
      await Promise.all([doubled, page.keyboard.press('Enter')]);
      await page.waitForTimeout(600);
      await expect(page.getByText('Meet a vowel mark · 6 of 8')).toBeVisible();
      await expect(next).toBeFocused();
      await next.press('Enter');
      await expect(page.getByText('Meet a vowel mark · 7 of 8')).toBeVisible();
    });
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
    await expect(
      page.getByRole('heading', { name: 'The Painted Sign', exact: true }),
    ).toBeFocused();
    await expect.poll(() => calls.some((c) => c.rpc === 'save_subject_state')).toBe(true);
    const saved = calls.find((c) => c.rpc === 'save_subject_state')?.args as {
      p_state: { guest: boolean; sessions: number };
    };
    expect(saved.p_state.sessions).toBe(21);
    expect(typeof saved.p_state.guest).toBe('boolean');
  });

  test('a word known four lessons is read aloud: no choices, hear it, say how it went', async ({
    page,
  }) => {
    const calls: SubjectCall[] = [];
    const state = { lesson: 6, streak: 0, met: [], done: false, sessions: 6 };
    await signedIn(page, [], calls, state, WORDS);
    await page.goto('/caravanserai');
    await openStation(page, 'Common room', /The storyteller/);
    const saves = () => calls.filter((c) => c.rpc === 'save_subject_state').map((c) => c.args);
    // #1001: the box and its words together are at least 24 px to tap.
    const label = page.locator('label', { hasText: 'show Latin letters' });
    expect((await label.boundingBox())?.height).toBeGreaterThanOrEqual(24);
    // Latin instead of recordings, if you choose: it is saved with your progress.
    await page.getByLabel(/show Latin letters instead of recordings/).check();
    await expect.poll(() => saves().at(-1)).toMatchObject({ p_state: { knownChoices: 'latin' } });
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
    // Under 90%, and no letters are promised below, as none are listed.
    await expect(page.getByText(/^Good practice\./)).toHaveText(
      'Good practice. Another session will sharpen it.',
    );
    // The round counts as practice and passes no lesson.
    await expect.poll(() => saves().length).toBe(2);
    expect(saves()[1]).toMatchObject({ p_state: { lesson: 6, only: { read: 1 } } });
  });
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

test.describe('the slate (#41)', () => {
  test(
    'trace and write the letters you’ve met, and the writing is rated',
    { tag: '@phone' },
    async ({ page, browserName }) => {
      const calls: SubjectCall[] = [];
      const met = ['letter:alef', 'letter:beh', 'letter:teh', 'letter:noon', 'letter:yeh'];
      await signedIn(
        page,
        [],
        calls,
        { lesson: 1, streak: 0, met, done: false, sessions: 1 },
        WORDS,
      );
      await page.goto('/caravanserai');
      await openStation(page, 'Courtyard', /The slate/);
      const first = page.getByLabel('Trace the letter here');
      await first.scrollIntoViewIfNeeded();
      const clear = page.getByRole('button', { name: 'Clear' });
      const at = await first.boundingBox();
      if (!at) throw new Error('no pad');
      // A dot is a tap: one press that never moves draws it (#1323).
      await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
      await expect.poll(() => solid(first)).toBeGreaterThan(0);
      await clear.click();
      await expect.poll(() => solid(first)).toBe(0);
      // Only Chromium can send two fingers at once.
      if (browserName === 'chromium') {
        // A second finger or a resting palm draws nothing (#1329): one writes down the left side,
        // another lands on the right and slides.
        const cdp = await page.context().newCDPSession(page);
        const finger = (id: number, x: number, y: number) => ({
          id,
          x: at.x + x * at.width,
          y: at.y + y * at.height,
        });
        const touch = (
          type: 'touchStart' | 'touchMove' | 'touchEnd',
          ...touchPoints: ReturnType<typeof finger>[]
        ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
        await touch('touchStart', finger(1, 0.2, 0.2));
        await touch('touchMove', finger(1, 0.2, 0.4));
        await touch('touchStart', finger(1, 0.2, 0.4), finger(2, 0.8, 0.4));
        await touch('touchMove', finger(1, 0.2, 0.6), finger(2, 0.8, 0.6));
        await touch('touchMove', finger(1, 0.2, 0.8), finger(2, 0.8, 0.8));
        await touch('touchEnd');
        await expect.poll(() => solid(first)).toBeGreaterThan(0);
        expect(await solid(first, 0.5)).toBe(0);
        await clear.click();
      }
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
        await expect(
          page.getByText(
            /Good shape!|Not quite the shape|outside|dots|could be read as another|dot too many|too small/,
          ),
        ).toBeVisible();
        await page.getByRole('button', { name: 'Next' }).click();
      }
      await expect(page.getByText('The slate · done')).toBeVisible();
      await expect.poll(() => calls.some((c) => c.rpc === 'record_progress')).toBe(true);
      const rated = calls.filter((c) => c.rpc === 'record_result');
      expect(rated).toHaveLength(5);
      expect(rated.every((c) => (c.args as { p_skill: string }).p_skill === 'write')).toBe(true);
    },
  );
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

  test('meet a set, hear our own recordings, understand, say it, and it is saved', async ({
    page,
  }) => {
    const calls: SubjectCall[] = [];
    await listenForAudio(page);
    const signs: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/object/sign/') && r.url().includes('salam')) signs.push(r.url());
    });
    await signedIn(page, [], calls, null, GREETINGS);
    await page.goto('/caravanserai');
    await openStation(page, 'Common room', /Coffee corner/);
    await expect(page.getByRole('heading', { name: 'At the door' })).toBeVisible();
    await page.getByRole('button', { name: 'Meet the phrases' }).click();
    await expect(page.getByText('Meet a phrase · 1 of 15')).toBeVisible();
    await expect(page.getByText('מַרחַבַּא'.normalize('NFC'))).toBeVisible();
    // Our own phrases play from /audio/ (#783), with no signed link asked for (#566).
    for (let i = 1; i <= 14; i++) {
      await page.getByRole('button', { name: 'Next' }).click();
      if (i === 3) {
        await expect(page.getByText('Peace be upon you (the greeting, at any hour)')).toBeVisible();
        await page.getByRole('button', { name: 'Play the phrase' }).click();
        await expect.poll(() => played(page)).toContain('/audio/phrases/salam.mp3');
        expect(signs).toEqual([]);
      }
      if (i === 7) {
        await expect(page.getByText('How are you? (to a woman)')).toBeVisible();
        await page.getByRole('button', { name: 'Play the phrase' }).click();
        await expect.poll(() => played(page)).toContain('/audio/phrases/kif-halik.mp3');
      }
    }
    await page.getByRole('button', { name: 'Start practice' }).click();

    for (let i = 0; i < 15; i++) {
      await expect(page.getByText(`Understand · ${i + 1} of 15`)).toBeVisible();
      const choice = page.getByRole('group', { name: 'Choices' }).getByRole('button').first();
      if (i === 0) {
        // A held Enter on an answer doesn’t also press “Next” (#1412).
        await expect(choice).toBeEnabled();
        await heldEnter(page, choice);
        await expect(page.getByText('Understand · 1 of 15')).toBeVisible();
      } else await choice.click();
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
});
