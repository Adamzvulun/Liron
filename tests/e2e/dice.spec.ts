import type { Locator, Page } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import {
  listenForAudio,
  listenForMorse,
  NUMBER_ROWS,
  played,
  signedIn,
  type Extras,
  type FakeDice,
} from './fake-supabase.ts';
import { doublePress } from './second-tap.ts';

// The dice table across from Abu Sami (#1964). The calls are answered to the contract in #1963.

const LINE = /Played with Waymark gold only/;
const NEVER = /Never real money/;
const AVERAGE = 'On average, 83 of every 100 gold come back.';
const FIVE_THREE = ['lingualism-pcav/w3975.mp3', 'lingualism-pcav/w3973.mp3'];

const theWayIn = (page: Page) => page.getByRole('button', { name: /Dice with Abu Sami/ });
const room = (page: Page) => page.getByRole('tab', { name: /^Common room/ });
const coffee = (page: Page) => page.getByRole('button', { name: /^Coffee corner/ });

/** The way in. Where the table’s sign stands is still being drawn: point this at it. */
async function openTable(page: Page) {
  await page.goto('/caravanserai');
  await room(page).click();
  await pastDoubleTap(page);
  await theWayIn(page).click();
}

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true });
const bet = (page: Page, name: 'Under 7' | 'Exactly 7' | 'Over 7') =>
  button(page, new RegExp(`^${name}`));
const stake = (page: Page, gold: number) => button(page, new RegExp(`^${gold}( gold)?$`));
const throwDice = (page: Page) => button(page, 'Throw');
const again = (page: Page) => button(page, 'Throw again');
const lift = (page: Page) => button(page, 'Lift the cup');
const askAgain = (page: Page) => button(page, /^(Ask|Try) again$/);
const howItWorks = (page: Page) => button(page, /How it works/i);
const purse = (page: Page, gold: number) => page.getByText(new RegExp(`^\\s*${gold}\\s*gold$`));
const rounds = (page: Page, n: number) =>
  page.getByText(new RegExp(`\\b${n} of 10 rounds left today`));
/** What a screen reader is told as the cup is lifted. */
const result = (page: Page, words: string) => page.getByRole('status').filter({ hasText: words });
const closed = (page: Page, title: 'The dice table is closed' | 'Closed for today') =>
  page.getByRole('heading', { name: title });

async function choose(page: Page, name: Parameters<typeof bet>[1], gold: number) {
  await bet(page, name).click();
  await stake(page, gold).click();
  await expect(bet(page, name)).toContainText('Your bet');
  await pastDoubleTap(page);
}

/**
 * Called, not yet lifted: no total, no win or loss, no meaning of the call and not the purse to
 * come, anywhere in the page, its names or the accessibility tree.
 */
async function nothingGivenAway(page: Page, purseAfter: number) {
  const all = await page.evaluate(() => {
    const names = ['aria-label', 'aria-valuetext', 'aria-description', 'alt', 'title'];
    return [
      document.body.textContent,
      ...[...document.querySelectorAll('*')].flatMap((el) =>
        names.map((n) => el.getAttribute(n) ?? ''),
      ),
    ].join(' | ');
  });
  const heard = await page.locator('body').ariaSnapshot();
  expect(`${all} ${heard}`).not.toMatch(
    new RegExp(
      `you get \\d|you lose \\d|\\beight\\b|\\bsix\\.|five and three|two and four|` +
        `\\b${purseAfter}\\s*gold|gold: ${purseAfter}`,
      'i',
    ),
  );
}

type Tones = { ups: number[]; downs: number[] }[];
const tones = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __keys: Tones }).__keys
      // The city's own cues rise and fade out another way: no key comes up.
      .filter((k) => k.ups.length && k.downs.length >= k.ups.length)
      .flatMap((k) => k.ups.map((up, i) => (k.downs[i] ?? up) - up)),
  );

/** What “Hear again” taps, as dots and dashes. */
async function tapped(page: Page) {
  const before = (await tones(page)).length;
  await button(page, 'Hear again').click();
  // Two digits of five marks each.
  await expect.poll(async () => (await tones(page)).length).toBeGreaterThanOrEqual(before + 10);
  const marks = (await tones(page)).slice(before);
  const dit = Math.min(...marks);
  return marks.map((m) => (m > 2 * dit ? '-' : '.')).join('');
}

test.describe('the dice table (#1964)', () => {
  test('from the common room: bet, hear the call, lift the cup; in Morse too, and out again', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const dice: FakeDice = {
      rounds_left: 3,
      rolls: [
        [5, 3],
        [2, 4],
        [5, 3],
      ],
    };
    await signedIn(page, [], [], null, NUMBER_ROWS, { gold: 140, dice });
    await listenForAudio(page);
    await listenForMorse(page);
    await openTable(page);

    await expect(page.getByText(LINE)).toBeVisible();
    await expect(page.getByText(NEVER)).toBeVisible();
    await expect(page.getByText(AVERAGE)).toBeVisible();
    await expect(bet(page, 'Under 7')).toContainText(/Pays double.*15 in 36/);
    await expect(bet(page, 'Exactly 7')).toContainText(/Pays 5 times.*6 in 36/);
    await expect(bet(page, 'Over 7')).toContainText(/Pays double.*15 in 36/);

    // The info screen, and back to the table.
    await howItWorks(page).click();
    const info = page.getByRole('dialog');
    for (const words of [
      /36 ways/i,
      /15 in 36/,
      /6 in 36/,
      /\b83\b/,
      /\b(ten|10) rounds/i,
      /60 gold/,
      /gold only/i,
    ])
      await expect(info).toContainText(words);
    await page.keyboard.press('Escape');
    await expect(info).toHaveCount(0);
    await pastDoubleTap(page);

    await choose(page, 'Over 7', 10);
    await throwDice(page).click();
    await expect(lift(page)).toBeEnabled();
    // Five, then three, in the deck’s recordings.
    await expect.poll(async () => (await played(page)).slice(-2)).toEqual(FIVE_THREE);
    // The stake is gone; what it may have won isn’t shown.
    await expect(purse(page, 130)).toBeVisible();
    await expect(rounds(page, 3)).toBeVisible();
    await nothingGivenAway(page, 150);
    // In writing only when asked: what is heard, and no meaning.
    await expect(page.locator('body')).not.toContainText('خمسة');
    await button(page, 'Show words').click();
    await expect(page.locator('body')).toContainText('خمسة');
    await expect(page.locator('body')).toContainText('تلاتة');
    await nothingGivenAway(page, 150);

    await pastDoubleTap(page);
    await lift(page).click();
    await expect(result(page, 'Eight. Over 7.')).toContainText('You get 20 gold.');
    await expect(page.getByText('five and three')).toBeVisible();
    await expect(purse(page, 150)).toBeVisible();
    await expect(rounds(page, 2)).toBeVisible();

    // The same table in Morse: two digits, tapped.
    await button(page, 'In Morse').click();
    await expect(button(page, 'In Arabic')).toBeVisible();
    await pastDoubleTap(page);
    await again(page).click();
    await expect(lift(page)).toBeEnabled();
    await expect.poll(() => tapped(page)).toBe('..---....-');
    await nothingGivenAway(page, 150);
    await pastDoubleTap(page);
    await lift(page).click();
    await expect(result(page, 'Six. Under 7.')).toContainText('You lose 10 gold.');
    await expect(purse(page, 140)).toBeVisible();

    // The way back, and in again: Morse and the words are remembered.
    await pastDoubleTap(page);
    await button(page, /^\W*Back$/).click();
    await expect(coffee(page)).toBeVisible();
    await openTable(page);
    await choose(page, 'Over 7', 10);
    await throwDice(page).click();
    await expect(lift(page)).toBeEnabled();
    await expect(button(page, 'In Arabic')).toBeVisible();
    await expect(button(page, 'Hide words')).toBeVisible();
    await pastDoubleTap(page);
    await lift(page).click();
    await expect(result(page, 'Eight. Over 7.')).toBeVisible();

    // That was the last round.
    await openTable(page);
    await expect(closed(page, 'Closed for today')).toBeVisible();
    await expect(page.getByText(/You played your ten rounds/)).toBeVisible();
    await expect(purse(page, 150)).toBeVisible();
    await expect(throwDice(page)).toHaveCount(0);
    await pastDoubleTap(page);
    await button(page, 'Back to the common room').click();
    await expect(coffee(page)).toBeVisible();
    expect(dice.sent).toHaveLength(3);
  });

  test('a double tap throws once, a lost answer asks with the same key, a round left stands', async ({
    page,
    isMobile,
  }) => {
    test.setTimeout(60_000);
    const dice: FakeDice = {
      rolls: [
        [5, 3],
        [2, 4],
        [5, 3],
      ],
    };
    const made = () => Object.keys(dice.thrown ?? {}).length;
    await signedIn(page, [], [], null, NUMBER_ROWS, { gold: 140, dice });
    await openTable(page);
    await choose(page, 'Over 7', 10);

    await doublePress(page, throwDice(page), isMobile);
    await expect(lift(page)).toBeEnabled();
    expect(dice.sent).toHaveLength(1);
    // The second tap falls where “Throw again” comes up.
    await pastDoubleTap(page);
    await doublePress(page, lift(page), isMobile);
    await expect(result(page, 'Eight. Over 7.')).toContainText('You get 20 gold.');
    await expect(again(page)).toBeEnabled();
    expect(dice.sent).toHaveLength(1);

    // The connection goes as the stake is taken.
    dice.offline = true;
    await pastDoubleTap(page);
    await again(page).click();
    await expect(askAgain(page)).toBeVisible();
    await expect(page.getByText(/You (get|lose) \d/)).toHaveCount(0);
    dice.offline = false;
    await pastDoubleTap(page);
    await askAgain(page).click();
    await expect(lift(page)).toBeEnabled();
    expect(new Set(dice.sent?.slice(1)).size, 'the same key').toBe(1);
    expect(made(), 'no second throw').toBe(2);
    await expect(purse(page, 140)).toBeVisible();
    await pastDoubleTap(page);
    await lift(page).click();
    await expect(result(page, 'Six. Under 7.')).toContainText('You lose 10 gold.');
    await expect(purse(page, 140)).toBeVisible();

    // Gone before the cup is lifted: the round stands, and is paid.
    await pastDoubleTap(page);
    await again(page).click();
    await expect(lift(page)).toBeEnabled();
    await expect(purse(page, 130)).toBeVisible();
    await openTable(page);
    await expect(rounds(page, 7)).toBeVisible();
    await expect(purse(page, 150)).toBeVisible();
    expect(made()).toBe(3);
  });

  test('a refusal says why and reads the table again; a call that can’t play is written', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const dice: FakeDice = {};
    const extras: Extras = { gold: 140, dice };
    await signedIn(page, [], [], null, NUMBER_ROWS, extras);
    // No recording arrives.
    await page.route('**/storage/v1/object/sign/private-media/lingualism-pcav/**', (r) =>
      r.abort('internetdisconnected'),
    );
    const said = () =>
      page.getByRole('status').or(page.getByRole('alert')).filter({ hasText: /\w/ });

    // Another tab spent the gold.
    await openTable(page);
    await choose(page, 'Over 7', 10);
    extras.gold = 3;
    await throwDice(page).click();
    await expect(said().filter({ hasText: /gold/i })).not.toHaveCount(0);
    await expect(purse(page, 3)).toBeVisible();

    // Another tab lost 50 today: 20 could pass 60.
    extras.gold = 140;
    await openTable(page);
    await choose(page, 'Over 7', 20);
    dice.down = 50;
    await throwDice(page).click();
    await expect(said()).not.toHaveCount(0);
    await expect(purse(page, 140)).toBeVisible();
    await expect(lift(page)).toHaveCount(0);
    expect(dice.thrown, 'a refusal takes nothing').toEqual({});

    // The words are hidden until asked for, and shown when the call can’t be heard.
    dice.down = 0;
    await openTable(page);
    await choose(page, 'Over 7', 10);
    await throwDice(page).click();
    await expect(page.locator('body')).toContainText('خمسة');
    await expect(page.locator('body')).toContainText('تلاتة');
    await expect(lift(page)).toBeEnabled();
    await pastDoubleTap(page);
    await lift(page).click();
    await expect(result(page, 'Eight. Over 7.')).toContainText('You get 20 gold.');

    // Another tab played the last rounds.
    dice.rounds_left = 0;
    await pastDoubleTap(page);
    await again(page).click();
    await expect(closed(page, 'Closed for today')).toBeVisible();
    await expect(purse(page, 150)).toBeVisible();
    expect(Object.keys(dice.thrown ?? {})).toHaveLength(1);
  });

  test('no table the database doesn’t know; closed before the goal, and at 60 gold down', async ({
    page,
  }) => {
    const extras: Extras = { gold: 140, today: { minutes: 9 } };
    await signedIn(page, [], [], null, NUMBER_ROWS, extras);
    await page.goto('/caravanserai');
    await room(page).click();
    await expect(coffee(page)).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(theWayIn(page)).toHaveCount(0);

    extras.dice = { closed: 'goal' };
    await openTable(page);
    await expect(closed(page, 'The dice table is closed')).toBeVisible();
    await expect(
      page.getByText('It opens once you reach today’s goal. Abu Sami is keeping a place for you.'),
    ).toBeVisible();
    await expect(page.getByText(/9 of 15 minutes/)).toBeVisible();
    await expect(purse(page, 140)).toBeVisible();
    await expect(page.getByText(LINE)).toBeVisible();
    await expect(throwDice(page)).toHaveCount(0);
    await pastDoubleTap(page);
    await button(page, 'Go to a lesson').click();
    await expect(page.locator('.lesson').first()).toBeVisible();
    await expect(closed(page, 'The dice table is closed')).toHaveCount(0);

    extras.dice = { down: 60 };
    await openTable(page);
    await expect(closed(page, 'Closed for today')).toBeVisible();
    await expect(page.getByText(/60 gold/)).toBeVisible();
    await expect(page.getByText(/You played your ten rounds/)).toHaveCount(0);
    await expect(throwDice(page)).toHaveCount(0);
    await pastDoubleTap(page);
    await button(page, 'Back to the common room').click();
    await expect(coffee(page)).toBeVisible();
  });

  test('by keyboard: the focus is never lost, and the result is told only once lifted', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, NUMBER_ROWS, { gold: 140, dice: {} });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/caravanserai');
    const tabTo = async (to: Locator) => {
      await expect(to).toBeEnabled();
      for (let i = 0; i < 60; i++) {
        if (await to.evaluate((el) => el === document.activeElement)) return;
        await page.keyboard.press('Tab');
      }
      await expect(to, 'reached with Tab').toBeFocused();
    };
    const press = async (to: Locator, key = 'Enter') => {
      await tabTo(to);
      await page.keyboard.press(key);
      await pastDoubleTap(page);
    };
    const focusKept = () =>
      expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');

    await room(page).focus();
    await page.keyboard.press('Enter');
    await press(theWayIn(page));
    await expect(throwDice(page)).toBeVisible();

    await press(howItWorks(page));
    await expect(page.getByRole('dialog')).toContainText(/36 ways/i);
    await page.keyboard.press('Escape');
    await expect(howItWorks(page)).toBeFocused();

    await press(bet(page, 'Over 7'));
    await press(stake(page, 10), ' ');
    await press(throwDice(page));
    await expect(lift(page)).toBeEnabled();
    await focusKept();
    await nothingGivenAway(page, 150);
    await press(lift(page));
    await expect(result(page, 'Eight. Over 7.')).toContainText('You get 20 gold.');
    await focusKept();
    await press(again(page));
    await expect(lift(page)).toBeEnabled();
    await focusKept();
  });

  test(
    'at 320 px the gold-only line is in sight before a bet; at 200% text nothing is cut',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
      test.skip(!isMobile, 'sets its own phone size; one run is enough');
      await page.setViewportSize({ width: 320, height: 640 });
      const dice: FakeDice = {};
      await signedIn(page, [], [], null, NUMBER_ROWS, { gold: 140, dice });
      await openTable(page);
      await expect(throwDice(page)).toBeVisible();
      await expect(page.getByText(LINE)).toBeInViewport({ ratio: 1 });
      await expect(page.getByText(NEVER)).toBeInViewport({ ratio: 1 });

      const size = () =>
        stake(page, 10).evaluate((el) => {
          const words = [...el.querySelectorAll('*')].find((e) => e.textContent.includes('10'));
          return parseFloat(getComputedStyle(words ?? el).fontSize);
        });
      // The root is 112.5% of the browser's size, so twice that is 225%.
      const large = async () => {
        await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
        await page.evaluate(() => document.fonts.ready);
      };
      const nothingCut = () =>
        expect(async () => {
          const cut = await page.evaluate(() =>
            [...document.body.querySelectorAll<HTMLElement>('*')]
              // Words and buttons: the room's picture reaches past the screen by design.
              .filter(
                (el) =>
                  !el.closest('svg') &&
                  (el.tagName === 'BUTTON' ||
                    [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())),
              )
              .filter((el) => {
                const { left, right, width } = el.getBoundingClientRect();
                // A pixel-wide box is words for a screen reader alone.
                const spills = el.clientWidth > 1 && el.scrollWidth > el.clientWidth;
                return width > 1 && (left < 0 || right > innerWidth || spills);
              })
              .map((el) => `${el.className}: ${el.textContent}`),
          );
          expect(cut).toEqual([]);
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
          ).toBeLessThanOrEqual(320);
          for (const b of await page.getByRole('button').filter({ visible: true }).all()) {
            const box = await b.boundingBox();
            const name = await b.textContent();
            expect(box?.width, name ?? '').toBeGreaterThanOrEqual(44);
            expect(box?.height, name ?? '').toBeGreaterThanOrEqual(44);
          }
        }).toPass({ timeout: 5000 });

      const before = await size();
      await large();
      expect(await size(), 'the stakes grow with the text').toBeGreaterThan(before * 1.8);
      await nothingCut();

      dice.rounds_left = 0;
      await openTable(page);
      await large();
      await expect(button(page, 'Back to the common room')).toBeVisible();
      await nothingCut();
    },
  );
});
