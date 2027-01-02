import type { Page } from '@playwright/test';
import { expect, test, pastDoubleTap } from './fixtures.ts';
import { GREETINGS, lessonWord, signedIn, type SaveSessionArgs } from './fake-supabase.ts';
import { doubleOntoResult, secondTap } from './second-tap.ts';
import { goesOnIn } from './writing-pad.ts';
import { SLATE_IDS } from '../../src/subjects/arabic/ranks.ts';
import { REVIEWS } from '../../src/subjects/arabic/words.ts';

// Spell it at the slate (#519): words of lesson 1's letters, shaped like the deck's rows.
const WORDS = [
  ['بيت', 'house'],
  ['تين', 'figs'],
  ['أنا', 'I'],
  ['بنت', 'girl'],
  ['نبي', 'prophet'],
  ['يابا', 'dad'],
  ['تبن', 'hay'],
  ['باب', 'door'],
  ['بابا', 'pope'],
] as const;
const ROWS = WORDS.map(([arabic, english], i) => lessonWord(i + 1, arabic, english));
const ALL_MET = { lesson: 8, done: true, met: SLATE_IDS, sessions: 9 };
// A reviewed lesson shows our own gloss, not the row's English.
const GLOSSES = REVIEWS.find((r) => r.lesson === 1)?.words ?? [];
const arabicOf = (meaning: string) => {
  const i = GLOSSES.findIndex((w) => w.gloss === meaning);
  return WORDS[i]?.[0] ?? '';
};

test.describe('Spell it (#519)', () => {
  test('a round: marks dropped, a wrong try shows the letters, a second the whole word', async ({
    page,
  }, testInfo) => {
    const sent: SaveSessionArgs[] = [];
    const stateWrites: string[] = [];
    page.on('request', (r) => {
      if (r.url().endsWith('/rpc/save_session_on')) sent.push(r.postDataJSON() as SaveSessionArgs);
      if (r.url().endsWith('/rpc/save_state_on')) stateWrites.push(r.url());
    });
    // The tightest phone.
    await page.setViewportSize({ width: 320, height: 640 });
    await signedIn(page, [], [], ALL_MET, ROWS);
    await page.goto('/caravanserai?open=write');
    await page.getByRole('button', { name: 'Spell it' }).click();
    const box = page.getByRole('textbox', { name: 'Your spelling, in Arabic' });
    const meaning = async () =>
      ((await page.getByRole('heading', { level: 2 }).textContent()) ?? '').replace(
        /^Spell “|”$/g,
        '',
      );

    // Word 1: a wrong letter, on the on-screen keyboard; the right spelling appears, marked.
    const first = arabicOf(await meaning());
    const wrong = first.replace(/^./, first.startsWith('ب') ? 'ت' : 'ب');
    const keys = page.getByRole('group', { name: 'Arabic keyboard' });
    // A double tap's second half, as after “Next”, types nothing (#1217).
    await secondTap(page, keys.getByRole('button', { name: 'ب', exact: true }));
    await expect(box).toHaveValue('');
    for (const c of wrong) await keys.getByRole('button', { name: c, exact: true }).click();
    await expect(box).toHaveValue(wrong);
    // A double tap on “Check” spends one try, not two (#1412).
    await page.getByRole('button', { name: 'Check' }).dblclick();
    await expect(
      page.getByText('Not quite. Here is the spelling, letter by letter.'),
    ).toBeVisible();
    await expect(page.getByLabel('The right spelling')).toBeVisible();
    await expect(page.locator('.arabic__spell-wrong')).not.toHaveCount(0);
    await page.screenshot({
      fullPage: true,
      path: process.env.SPELL_SHOTS
        ? `${process.env.SPELL_SHOTS}/wrong.png`
        : testInfo.outputPath('wrong.png'),
    });
    // The page fits the phone.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    // Second try, right: Hard.
    await box.fill(first);
    await pastDoubleTap(page);
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByText('Right this time.')).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).press('Enter');
    // The keyboard goes on from the new word, not the box: a phone’s keyboard stays away (#1412).
    await expect(page.getByRole('heading', { level: 2 })).toBeFocused();

    // Word 2: wrong twice shows it in full.
    const second = arabicOf(await meaning());
    // Enter, held: it repeats with no release between (#1412).
    const holdEnter = async () => {
      for (let i = 0; i < 4; i++) await page.keyboard.down('Enter');
      await page.keyboard.up('Enter');
    };
    await box.fill('ككك');
    await box.focus();
    await holdEnter();
    // One try is spent, not two, and what it says stays to be read.
    await expect(
      page.getByText('Not quite. Here is the spelling, letter by letter.'),
    ).toBeVisible();
    await expect(page.getByText('Spell it · word 2 of 8')).toBeVisible();
    // A press of its own, past a double press, is the second try.
    await pastDoubleTap(page);
    await page.keyboard.press('Enter');
    await expect(page.getByText('Not this time. Here it is.')).toBeVisible();
    await expect(page.locator('.arabic__spell-full')).toHaveText(second);
    await page.screenshot({
      fullPage: true,
      path: process.env.SPELL_SHOTS
        ? `${process.env.SPELL_SHOTS}/full.png`
        : testInfo.outputPath('full.png'),
    });
    await page.getByRole('button', { name: 'Next' }).click();

    // Word 3, right, by a held Enter: “Next” is not pressed too, until a press of its own.
    await expect(page.getByText('Spell it · word 3 of 8')).toBeVisible();
    await box.fill(arabicOf(await meaning()));
    await box.focus();
    await holdEnter();
    await expect(page.getByText('Right!')).toBeVisible();
    await expect(page.getByText('Spell it · word 3 of 8')).toBeVisible();
    await pastDoubleTap(page);
    await page.keyboard.press('Enter');

    // The other five, right first time, on a keyboard of their own: a vowel mark doesn't matter.
    for (let i = 1; i < 6; i++) {
      await expect(page.getByText(`Spell it · word ${i + 3} of 8`)).toBeVisible();
      await box.fill(`${arabicOf(await meaning())}ٌ`);
      await page.getByRole('button', { name: 'Check' }).click();
      await expect(page.getByText('Right!')).toBeVisible();
      await page.getByRole('button', { name: 'Next' }).click();
    }
    await expect(page.getByText('Spell it · done')).toBeVisible();
    await expect(page.getByText('7 / 8')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Spell it' })).toBeFocused();

    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]?.p_events).toEqual([{ kind: 'spell-round', count: 1 }]);
    // 7 of 8 passes at 80%: it counts toward the inn's Arabic keyboard, in the round's own save.
    expect(sent[0]?.p_state).toMatchObject({ spelled: 1 });
    const reviews = sent[0]?.p_reviews ?? [];
    expect(reviews.map((r) => r.rating).sort()).toEqual([1, 2, 3, 3, 3, 3, 3, 3]);
    expect(reviews.every((r) => /^spell:pcav:/.test(String(r.item)))).toBe(true);
    const results = sent[0]?.p_results ?? [];
    expect(results.every((r) => r.skill === 'write')).toBe(true);
    expect(results.map((r) => r.score).sort()).toEqual([0, 0.5, 1, 1, 1, 1, 1, 1]);

    // A second round counts on the first.
    await page.goto('/caravanserai?open=write');
    await page.getByRole('button', { name: 'Spell it' }).click();
    const over = page.getByText('Spell it · done');
    while (!(await over.isVisible())) {
      await box.fill(arabicOf(await meaning()));
      await page.getByRole('button', { name: 'Check' }).click();
      await page.getByRole('button', { name: 'Next' }).click();
      await expect(box.or(over)).toBeVisible();
    }
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1]?.p_state).toMatchObject({ spelled: 2 });
    expect(stateWrites).toEqual([]);
  });
});

// #1921 mended the held key only: two presses of a hurried hand still spent both tries (#1945).
test.describe('Spell it, a key pressed twice on “Check” (#1945)', () => {
  /** A round’s first word. */
  async function open(page: Page) {
    await signedIn(page, [], [], ALL_MET, ROWS);
    await page.goto('/caravanserai?open=write');
    await page.getByRole('button', { name: 'Spell it' }).click();
    await expect(page.getByText('Spell it · word 1 of 8')).toBeVisible();
    return {
      box: page.getByRole('textbox', { name: 'Your spelling, in Arabic' }),
      check: page.getByRole('button', { name: 'Check' }),
      /** The word asked for now. */
      word: async () => {
        const heading = (await page.getByRole('heading', { level: 2 }).textContent()) ?? '';
        return arabicOf(heading.replace(/^Spell “|”$/g, ''));
      },
    };
  }

  /** One try is spent, what it says stays, and a later press of its own is the second. */
  async function oneTrySpent(page: Page, key: 'Enter' | 'Space') {
    const help = page.getByText('Not quite. Here is the spelling, letter by letter.');
    await expect(help, `${key} twice: the help stays`).toBeVisible();
    await expect(page.getByLabel('The right spelling')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Check' })).toBeVisible();
    await pastDoubleTap(page);
    await page.keyboard.press(key);
    await expect(page.getByText('Not this time. Here it is.')).toBeVisible();
  }

  test('Enter in the box: a quick fix is taken, and Enter twice spends one try', async ({
    page,
  }) => {
    const { box, word } = await open(page);
    // A quick player: a letter too many, Enter, rubbed out, Enter again at once.
    await box.fill(`${await word()}ك`);
    await box.press('Enter');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Right this time.')).toBeVisible();
    await pastDoubleTap(page);
    await page.getByRole('button', { name: 'Next' }).click();

    await expect(page.getByText('Spell it · word 2 of 8')).toBeVisible();
    await box.fill('ككك');
    await box.press('Enter');
    await page.waitForTimeout(120);
    await page.keyboard.press('Enter');
    await oneTrySpent(page, 'Enter');
  });

  test('Enter twice on a right answer presses no “Next”', async ({ page }) => {
    const { box, word } = await open(page);
    await box.fill(await word());
    await box.press('Enter');
    await page.waitForTimeout(120);
    await page.keyboard.press('Enter');
    await expect(page.getByText('Right!')).toBeVisible();
    await expect(page.getByText('Spell it · word 1 of 8')).toBeVisible();
    // A press of its own goes on.
    await pastDoubleTap(page);
    await page.keyboard.press('Enter');
    await expect(page.getByText('Spell it · word 2 of 8')).toBeVisible();
  });

  test('Space twice on “Check” spends one try', async ({ page }) => {
    const { box, check } = await open(page);
    await box.fill('ككك');
    await check.press('Space');
    await page.waitForTimeout(120);
    await page.keyboard.press('Space');
    await oneTrySpent(page, 'Space');
  });
});

// From the choice by keyboard, the place fell to the page itself (#1945, from #1412).
test('the slate’s choice, taken by Enter, leaves the keyboard in what it opens', async ({
  page,
}) => {
  await signedIn(page, [], [], ALL_MET, ROWS);
  for (const [choice, lesson, shows] of [
    ['Spell it', 'Spell it', 'Spell it · word 1 of 8'],
    ['Trace the letters', 'The slate', 'trace it'],
  ] as const) {
    await page.goto('/caravanserai?open=write');
    await page.getByRole('button', { name: choice }).press('Enter');
    await expect(page.getByText(shows)).toBeVisible();
    await goesOnIn(page, page.getByRole('region', { name: lesson }), `“${choice}”`);
  }
});

// A double press on the last “Next” also took the road’s button that comes up under it (#1412).
test.describe('Spell it’s last “Next”, pressed twice (#1412)', () => {
  // A phone’s width on both: there the upper half of “Next” is where the result’s button comes.
  test.use({ hasTouch: true, viewport: { width: 412, height: 839 } });

  /** A round with every word right, up to its last “Next”. Returns what counts its saves. */
  async function toLastNext(page: Page) {
    const sent: string[] = [];
    page.on('request', (r) => {
      if (r.url().endsWith('/rpc/save_session_on')) sent.push(r.url());
    });
    // With the greetings, so the road’s next step has its first set to show.
    await signedIn(page, [], [], ALL_MET, [...ROWS, ...GREETINGS]);
    await page.goto('/caravanserai?open=write');
    await page.getByRole('button', { name: 'Spell it' }).click();
    const box = page.getByRole('textbox', { name: 'Your spelling, in Arabic' });
    const next = page.getByRole('button', { name: 'Next', exact: true });
    for (let i = 1; i <= 8; i++) {
      await expect(page.getByText(`Spell it · word ${i} of 8`)).toBeVisible();
      const heading = (await page.getByRole('heading', { level: 2 }).textContent()) ?? '';
      await box.fill(arabicOf(heading.replace(/^Spell “|”$/g, '')));
      await page.getByRole('button', { name: 'Check' }).click();
      await expect(page.getByText('Right!')).toBeVisible();
      if (i < 8) await next.click();
    }
    return { next, saves: () => sent.length };
  }

  /** The road’s next step, the coffee corner, is open. */
  const wentOn = (page: Page) =>
    expect(page.getByRole('heading', { name: 'At the door' })).toBeVisible();

  test('by finger: saved once, the result stays to be read, and a later press goes on', async ({
    page,
  }) => {
    const { next, saves } = await toLastNext(page);
    await doubleOntoResult(page, next, page.getByText('Spell it · done'), true, 0.25);
    await wentOn(page);
    expect(saves()).toBe(1);
  });
});
