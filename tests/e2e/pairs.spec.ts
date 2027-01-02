import type { Locator, Page } from '@playwright/test';
import { MORSE_CHARS } from '../../src/subjects/morse/code.ts';
import { enter, expect, pastDoubleTap, test } from './fixtures.ts';
import { listenForMorse, signedIn, type SubjectCall } from './fake-supabase.ts';

/*
 * Pairs, the card game on the Signal Tower's ground floor (#1913): half the cards play a letter,
 * half show one. With exactly six letters learned, the six pairs are those six.
 */

const SIX = { unlocked: 6, met: [...'KMURES'] };
const ASKS = /go back again to leave/i;
const PAID = '+10 gold for your first game today';
const NOTHING = 'No gold this time. The first game of each day pays 10.';
const LOST = 'We couldn’t check your gold.';
const PLACES = Array.from({ length: 12 }, (_, i) => i + 1);

const table = (page: Page) => page.getByRole('group', { name: 'Cards' });
const cards = (page: Page) => table(page).getByRole('button');
const card = (page: Page, n: number) =>
  table(page).getByRole('button', { name: new RegExp(`^Card ${n},`) });
const closed = (page: Page, n: number) =>
  expect(card(page, n)).toHaveAccessibleName(`Card ${n}, closed`);
const writing = (page: Page) => page.getByRole('switch', { name: 'Show the sounds in writing' });
const deal = (page: Page) => page.getByRole('button', { name: 'Deal the cards' });
const again = (page: Page) => page.getByRole('button', { name: 'Play again' });
const wayBack = (page: Page) => page.getByRole('button', { name: '← Tower hall' });
const sign = (page: Page) => page.getByRole('button', { name: /^Pairs\b/ });
const rooms = (page: Page) => page.getByRole('tablist', { name: 'Rooms' });
const done = (page: Page) => page.getByRole('heading', { name: 'All pairs found' });

/** The key each finished game was sent with. */
const sentKeys = (page: Page) => {
  const keys: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/finish_pairs'))
      keys.push((r.postDataJSON() as { p_key: string }).p_key);
  });
  return keys;
};

/** The Morse sounded so far (`listenForMorse`), one code for each play. */
const heard = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __keys: { ups: number[]; downs: number[] }[] }).__keys
      // The city's own cues rise and fade out another way: no key comes up.
      .filter((k) => k.ups.length && k.downs.length >= k.ups.length)
      // A dit is 0.06 s at these letters’ speed, a dash three of them.
      .map((k) => k.ups.map((up, i) => (k.downs[i] - up > 0.12 ? '-' : '.')).join('')),
  );

const letterFor = (code: string) => MORSE_CHARS.find((c) => c.code === code)?.char ?? code;

type Face = { letter: string; sound: boolean };

/** What the card just pressed turned out to hold, by its name and by what was sounded. */
async function read(
  page: Page,
  n: number,
  before: number,
  inWriting: boolean,
  first?: Face,
): Promise<Face> {
  const opened = new RegExp(`^Card ${n}, (open|found): `);
  await expect(card(page, n)).toHaveAccessibleName(opened);
  const name = /"([^"]*)"/.exec(await card(page, n).ariaSnapshot())?.[1] ?? '';
  const says = name.replace(opened, '');
  // The second card of a pair is “found” at once: it is the other kind than the first.
  const sound = name.includes(', found: ') ? !first?.sound : says.startsWith('a sound');
  if (!sound) {
    await expect(card(page, n)).toContainText(says);
    expect(await heard(page), 'a letter card is silent').toHaveLength(before);
    return { letter: says, sound };
  }
  await expect.poll(() => heard(page), 'a sound card plays').toHaveLength(before + 1);
  const code = (await heard(page))[before];
  // With the writing on: its marks on the card and, until the card is found, in its name.
  await expect(card(page, n).locator('.pairs__code > span')).toHaveClass(
    inWriting ? [...code].map((mark) => (mark === '-' ? 'dash' : 'dot')) : [],
  );
  if (!name.includes(', found: ')) {
    const written = /^a sound, (.+)$/.exec(says)?.[1] ?? '';
    expect(written.replace(/dot/g, '.').replace(/dash/g, '-').replace(/ /g, '')).toBe(
      inWriting ? code : '',
    );
  }
  return { letter: name.includes(', found: ') ? says : letterFor(code), sound };
}

/** A press on a closed card, by pointer or by keyboard. */
type Press = (card: Locator) => Promise<void>;
const click: Press = (c) => c.click();

interface Hooks {
  press?: Press;
  /** Whether “Show the sounds in writing” is on; it is unless said. */
  inWriting?: boolean;
  beforeSecond?: () => Promise<void>;
  /** Both cards of a turn are up; `match` says whether they belong together. */
  turned?: (a: number, b: number, match: boolean) => Promise<void>;
  /** After each card opens. */
  opened?: (n: number) => Promise<void>;
}

/** Plays to the end as a player with a good memory does, and says how many turns it took. */
async function play(
  page: Page,
  { press = click, inWriting = true, beforeSecond, turned, opened }: Hooks = {},
) {
  const seen = new Map<number, Face>();
  const found = new Set<number>();
  const partner = (n: number) => {
    const a = seen.get(n);
    return PLACES.find((m) => {
      const b = seen.get(m);
      return m !== n && !found.has(m) && a && b?.letter === a.letter && b.sound !== a.sound;
    });
  };
  const unseen = () => PLACES.filter((n) => !seen.has(n));
  const flip = async (n: number, first?: Face) => {
    const before = (await heard(page)).length;
    await press(card(page, n));
    const face = await read(page, n, before, inWriting, first);
    seen.set(n, face);
    await opened?.(n);
    return face;
  };
  let turns = 0;
  for (;;) {
    const a = PLACES.find((n) => !found.has(n) && partner(n) !== undefined) ?? unseen()[0];
    const one = await flip(a);
    // Only its partner is left: the result may take the table’s place at once.
    if (found.size === PLACES.length - 2) {
      const last = PLACES.find((n) => n !== a && !found.has(n)) ?? 0;
      await press(card(page, last));
      await expect(done(page)).toBeVisible();
      return turns + 1;
    }
    await beforeSecond?.();
    const b = partner(a) ?? unseen()[0];
    const two = await flip(b, one);
    const match = one.letter === two.letter && one.sound !== two.sound;
    turns++;
    await turned?.(a, b, match);
    if (match) {
      for (const n of [a, b]) {
        await expect(card(page, n)).toHaveAccessibleName(`Card ${n}, found: ${one.letter}`);
        found.add(n);
      }
    } else {
      // By themselves, after a moment.
      await closed(page, a);
      await closed(page, b);
    }
    await pastDoubleTap(page);
  }
}

/** With the numbers blanked, every closed card is the same HTML: nothing tells one apart. */
async function giveNothingAway(page: Page) {
  await expect(async () => {
    const faces = await table(page).evaluate((group) =>
      [...group.querySelectorAll('button')]
        .filter((b) => (b.getAttribute('aria-label') ?? b.textContent).includes('closed'))
        .map((b) => {
          let own: Element = b;
          while (
            own.parentElement &&
            own.parentElement !== group &&
            own.parentElement.querySelectorAll('button').length === 1
          )
            own = own.parentElement;
          return own.outerHTML.replace(/\d+/g, '#').replace(/ tabindex="-?#"/g, '');
        }),
    );
    expect([...new Set(faces)]).toHaveLength(1);
  }).toPass({ timeout: 5000 });
}

test.describe('Pairs in the Signal Tower (#1913)', () => {
  test('a game to the end pays 10 gold, the next pays nothing; leaving in the middle asks', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls, SIX);
    const keys = sentKeys(page);
    const saves: string[] = [];
    page.on('request', (r) => {
      const rpc = /\/rpc\/((save|record)_\w+)/.exec(r.url())?.[1];
      if (rpc) saves.push(rpc);
    });
    await page.clock.install();
    await listenForMorse(page);
    await page.goto('/');
    await enter(page, 'Signal Tower');
    await sign(page).click();

    await expect(page.getByRole('heading', { name: 'Pairs', exact: true })).toBeVisible();
    await expect(
      page.getByText(
        'Half the cards play a letter, half show one. Turn over two. If they belong together, they stay open.',
      ),
    ).toBeVisible();
    await expect(writing(page)).not.toBeChecked();
    // The sample shows its waves, still.
    await expect(page.locator('.pairs__sample .wave').first()).toHaveCSS('opacity', '1');
    await expect(page.locator('.pairs__sample .wave').first()).toHaveCSS('animation-name', 'none');
    await pastDoubleTap(page);
    await deal(page).click();
    await expect(cards(page)).toHaveCount(12);

    // Nothing turned yet: leaving asks nothing.
    await pastDoubleTap(page);
    await wayBack(page).click();
    await expect(rooms(page)).toBeVisible();
    await expect(page.getByText(ASKS)).toHaveCount(0);

    await pastDoubleTap(page);
    await sign(page).click();
    await writing(page).click();
    await expect(writing(page)).toBeChecked();
    await pastDoubleTap(page);
    await deal(page).click();
    for (const n of PLACES) await closed(page, n);
    await giveNothingAway(page);
    expect(await heard(page), 'nothing sounds before a card is turned').toEqual([]);

    // A card is up: the way back asks first, and the game is still there.
    await pastDoubleTap(page);
    await card(page, 1).click();
    await expect(card(page, 1)).toHaveAccessibleName(/^Card 1, open: /);
    await pastDoubleTap(page);
    await wayBack(page).click();
    await expect(page.getByText(ASKS)).toBeVisible();
    await expect(card(page, 1)).toHaveAccessibleName(/^Card 1, open: /);
    // Playing on takes the question back. A card in the middle: the question lies over an edge.
    await card(page, 8).click();
    await expect(page.getByText(ASKS)).toHaveCount(0);
    // Meant this time, with the phone’s own Back: once to be asked, again to leave.
    await pastDoubleTap(page);
    await page.goBack();
    await expect(page.getByText(ASKS)).toBeVisible();
    await pastDoubleTap(page);
    await page.goBack();
    await expect(rooms(page)).toBeVisible();
    expect(keys, 'a game left is not a game finished').toEqual([]);

    await pastDoubleTap(page);
    await sign(page).click();
    await expect(writing(page)).toBeChecked();
    await pastDoubleTap(page);
    await deal(page).click();
    for (const n of PLACES) await closed(page, n);
    saves.length = 0;
    await pastDoubleTap(page);

    // The first two cards that don’t belong: a third press while they are up does nothing.
    let pressed = false;
    const third: Hooks = {
      // The page’s clock is held, so the two can’t turn back before the third press.
      beforeSecond: async () => {
        if (!pressed) await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
      },
      turned: async (a, b, match) => {
        if (pressed) return;
        if (!match) {
          pressed = true;
          let c = 0;
          for (const n of PLACES) {
            if (n === a || n === b) continue;
            if (/closed/.test(await card(page, n).ariaSnapshot())) {
              c = n;
              break;
            }
          }
          const sounded = (await heard(page)).length;
          // Forced: a card that says it is off is pressed all the same, as a finger would.
          await card(page, c).click({ force: true });
          await closed(page, c);
          await expect(card(page, a)).toHaveAccessibleName(/, open: /);
          await expect(card(page, b)).toHaveAccessibleName(/, open: /);
          expect(await heard(page)).toHaveLength(sounded);
          // A sound that never ends would keep them up: say so here.
          await expect(page.locator('.pairs__speaker.is-playing')).toHaveCount(0);
          // Time runs again: however the two wait (a timer, the sound’s end), they turn back.
          await page.clock.resume();
          await closed(page, a);
          await closed(page, b);
          await closed(page, c);
          // Turned back, they are like the rest again.
          await giveNothingAway(page);
        } else await page.clock.resume();
      },
    };
    const turns = await play(page, third);

    await expect(done(page)).toBeVisible();
    await expect(page.getByText(`${turns} turns`)).toBeVisible();
    await expect(page.getByText(PAID)).toBeVisible();
    expect(keys).toHaveLength(1);

    // The way back to another game, which pays nothing.
    await pastDoubleTap(page);
    await again(page).click();
    await expect(done(page)).toHaveCount(0);
    for (const n of PLACES) await closed(page, n);
    await pastDoubleTap(page);
    // One game in ten thousand has no wrong turn: the third press gets its second chance here.
    const more = await play(page, third);
    expect(pressed, 'a third card was pressed').toBe(true);
    await expect(done(page)).toBeVisible();
    await expect(page.getByText(`${more} turns`)).toBeVisible();
    await expect(page.getByText(NOTHING)).toBeVisible();
    await expect(page.getByText(PAID)).toHaveCount(0);
    expect(keys).toHaveLength(2);
    expect(keys[1], 'a new game, a new key').not.toBe(keys[0]);

    // Finished: leaving asks nothing, and the square’s top bar has the gold.
    await pastDoubleTap(page);
    await wayBack(page).click();
    await expect(rooms(page)).toBeVisible();
    await expect(page.getByText(ASKS)).toHaveCount(0);
    await pastDoubleTap(page);
    await page.getByRole('link', { name: '← Square' }).click();
    await expect(page.getByRole('img', { name: 'Gold: 41' })).toBeVisible();
    // Gold only: no XP, minutes, reviews or progress.
    expect(saves).toEqual([]);
    expect(calls.filter((c) => c.rpc !== 'save_subject_state')).toEqual([]);
  });

  test('the answer about the gold is lost: asking again says what was paid, once', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await signedIn(page, [], [], SIX, [], { lose: ['finish_pairs'] });
    const keys = sentKeys(page);
    await listenForMorse(page);
    await page.goto('/signal-tower?open=pairs');
    await writing(page).click();
    await pastDoubleTap(page);
    await deal(page).click();
    await pastDoubleTap(page);
    const turns = await play(page);

    await expect(done(page)).toBeVisible();
    await expect(page.getByText(`${turns} turns`)).toBeVisible();
    await expect(page.getByText(LOST)).toBeVisible();
    // Not known, so neither is claimed.
    await expect(page.getByText(PAID)).toHaveCount(0);
    await expect(page.getByText(NOTHING)).toHaveCount(0);

    await pastDoubleTap(page);
    await page.getByRole('button', { name: 'Ask again' }).click();
    // The database had paid it: the same key is told so again.
    await expect(page.getByText(PAID)).toBeVisible();
    await expect(page.getByText(LOST)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Ask again' })).toHaveCount(0);
    expect(keys).toHaveLength(2);
    expect(keys[1], 'the same game keeps its key').toBe(keys[0]);

    await pastDoubleTap(page);
    await wayBack(page).click();
    await pastDoubleTap(page);
    await page.getByRole('link', { name: '← Square' }).click();
    // 31 gold, and 10 once.
    await expect(page.getByRole('img', { name: 'Gold: 41' })).toBeVisible();
  });

  test('by keyboard: each card’s place and state is its name, and the focus stays on it', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await signedIn(page, [], [], SIX);
    await listenForMorse(page);
    // Reduced motion: no card turns round.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      const animate = Element.prototype.animate;
      (window as unknown as { __turned: number }).__turned = 0;
      Element.prototype.animate = function (...args) {
        if (this.matches('.pairs__face')) (window as unknown as { __turned: number }).__turned++;
        return animate.apply(this, args);
      };
    });
    await page.goto('/signal-tower?open=pairs');
    await expect(page.getByRole('heading', { name: 'Pairs', exact: true })).toBeVisible();
    const tabTo = async (to: Locator) => {
      for (let i = 0; i < 40; i++) {
        if (await to.evaluate((el) => el === document.activeElement)) return;
        await page.keyboard.press('Tab');
      }
      await expect(to, 'reached with Tab').toBeFocused();
    };

    await tabTo(writing(page));
    await page.keyboard.press(' ');
    await expect(writing(page)).toBeChecked();
    await pastDoubleTap(page);
    await page.keyboard.press(' ');
    await expect(writing(page)).not.toBeChecked();
    await tabTo(deal(page));
    await page.keyboard.press('Enter');
    for (const n of PLACES) await closed(page, n);
    await pastDoubleTap(page);

    // Without the writing: a sound card is named “a sound” and no more, and is known by ear.
    let key = 'Enter';
    const press: Press = async (c) => {
      await tabTo(c);
      await page.keyboard.press(key);
      key = key === 'Enter' ? ' ' : 'Enter';
    };
    await play(page, {
      press,
      inWriting: false,
      opened: async (n) => {
        await expect(card(page, n)).toBeFocused();
        await expect(card(page, n)).toHaveAccessibleName(
          new RegExp(`^Card ${n}, (open: (a sound|[KMURES])|found: [KMURES])$`),
        );
      },
      // Found or turned back, the focus is still on the card last pressed.
      turned: async (a, b, match) => {
        if (match) await expect(card(page, a)).toHaveAccessibleName(/, found: /);
        else await closed(page, b);
        await expect(card(page, b)).toBeFocused();
      },
    });

    await expect(done(page)).toBeVisible();
    await expect(page.getByText(PAID)).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __turned: number }).__turned)).toBe(0);
    await pastDoubleTap(page);
    await tabTo(again(page));
    await page.keyboard.press('Enter');
    for (const n of PLACES) await closed(page, n);
  });

  test(
    'on a phone held sideways, the table and the result stand at the top of the page',
    { tag: '@phone' },
    async ({ page }) => {
      test.skip(test.info().project.name !== 'phone', 'sets its own phone size; one run is enough');
      test.setTimeout(90_000);
      await page.setViewportSize({ width: 568, height: 320 });
      await signedIn(page, [], [], SIX);
      await page.clock.install();
      await listenForMorse(page);
      await page.goto('/signal-tower?open=pairs');
      await pastDoubleTap(page);
      // The start card is taller than the screen: the way to deal is a scroll down.
      await deal(page).scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
      await deal(page).click();
      await expect(cards(page)).toHaveCount(12);
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
      await expect(wayBack(page)).toBeInViewport({ ratio: 1 });
      await pastDoubleTap(page);
      await play(page, { inWriting: false });
      await expect(done(page)).toBeVisible();
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    },
  );

  test(
    'on a 320 px phone, and at 200% text, twelve cards fit',
    { tag: '@phone' },
    async ({ page }) => {
      test.skip(test.info().project.name !== 'phone', 'sets its own phone size; one run is enough');
      test.setTimeout(60_000);
      await page.setViewportSize({ width: 320, height: 640 });
      await signedIn(page, [], [], SIX);
      await listenForMorse(page);
      await page.goto('/signal-tower?open=pairs');
      await writing(page).click();
      await pastDoubleTap(page);
      await deal(page).click();
      await expect(cards(page)).toHaveCount(12);

      const noSidewaysScroll = async () =>
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          320,
        );
      const fits = () =>
        expect(async () => {
          for (const c of await cards(page).all()) {
            const box = await c.boundingBox();
            expect(box?.width).toBeGreaterThanOrEqual(44);
            expect(box?.height).toBeGreaterThanOrEqual(44);
          }
          const cut = await table(page).evaluate((group) =>
            [...group.querySelectorAll<HTMLElement>('*')]
              .filter((el) => {
                const { left, right, width } = el.getBoundingClientRect();
                // A pixel-wide box is words for a screen reader alone.
                const spills = el.clientWidth > 1 && el.scrollWidth > el.clientWidth;
                return width > 1 && (left < 0 || right > innerWidth || spills);
              })
              .map((el) => `${el.className}: ${el.textContent}`),
          );
          expect(cut).toEqual([]);
          await noSidewaysScroll();
        }).toPass({ timeout: 5000 });
      await fits();

      // The root is 112.5% of the browser's size, so twice that is 225%.
      await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
      await page.evaluate(() => document.fonts.ready);
      await fits();
      await pastDoubleTap(page);
      // Every face on its card: letters, dots and dashes, found ones.
      await play(page, { opened: fits });
      await expect(done(page)).toBeVisible();
      await expect(page.getByText(PAID)).toBeVisible();
      await noSidewaysScroll();
    },
  );
});
