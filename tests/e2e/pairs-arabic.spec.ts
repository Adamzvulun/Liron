import type { Locator, Page } from '@playwright/test';
import { coreWordsFrom, WORD_CHAPTERS } from '../../src/subjects/arabic/core/coreWords.ts';
import { LETTERS, LESSON_COUNT } from '../../src/subjects/arabic/letters.ts';
import { latinToHebrew } from '../../src/subjects/arabic/phrases/hebrew.ts';
import { enter, expect, pastDoubleTap, test } from './fixtures.ts';
import {
  lessonWord,
  listenForAudio,
  pathWord,
  played,
  signedIn,
  type ContentRow,
} from './fake-supabase.ts';

/*
 * Pairs in the Caravanserai (#1914): half the cards play a word, half show it in Arabic, or, for a
 * beginner, show its first letter. The cards themselves are the Signal Tower's (pairs.spec.ts).
 */

const ASKS = /go back again to leave/i;
const PAID = '+10 gold for your first game today';
const NOTHING = 'No gold this time. The first game of each day pays 10.';

/** One pair as the game should hand it over: what is heard, what is shown, what is said of it. */
interface Item {
  audio: string;
  latin: string;
  sign: string;
  found: string;
  /** The Arabic in the found card's name. */
  arabic: string[];
}

const row = (r: ContentRow, latin: string) => ({
  ...r,
  data: { ...r.data, pronunciation: latin },
});
const media = (r: ContentRow) => (r.media[0] as { path: string }).path;

// Six everyday words on the word path, no two spelled or said alike.
const SIX = [
  ['باب', 'bāb'],
  ['تين', 'tīn'],
  ['بنت', 'binit'],
  ['قلم', 'ʔalam'],
  ['دار', 'dār'],
  ['شمس', 'šams'],
].map(([arabic, latin], i) => ({
  arabic: arabic ?? '',
  latin: latin ?? '',
  row: row(pathWord(i + 1, arabic ?? '', 'x'), latin ?? ''),
}));
const ROWS = SIX.map((w) => w.row);
const GLOSS = new Map(WORD_CHAPTERS.flatMap((c) => c.words).map((w) => [w.deck, w.gloss]));
const WORDS: Item[] = SIX.map(({ arabic, latin, row }) => ({
  audio: media(row),
  latin,
  sign: arabic,
  found: `${arabic}, ${GLOSS.get(row.item_id)}`,
  arabic: [arabic],
}));
/** Every letter learned, and the words with these ids met. */
const knows = (ids: string[]) => ({
  lesson: LESSON_COUNT,
  done: true,
  guest: true,
  met: LETTERS.map((l) => l.id),
  // Taken already, so no new rank’s card lies over the hall.
  ranks: ['guest'],
  words: { met: ids },
});

const table = (page: Page) => page.getByRole('group', { name: 'Cards' });
const cards = (page: Page) => table(page).getByRole('button');
const card = (page: Page, n: number) =>
  table(page).getByRole('button', { name: new RegExp(`^Card ${n},`) });
/** What is seen on a card, apart from what only a screen reader gets. */
const face = (c: Locator) => c.locator('[aria-hidden="true"]').first();
const closed = (page: Page, n: number) =>
  expect(card(page, n)).toHaveAccessibleName(`Card ${n}, closed`);
const writing = (page: Page) => page.getByRole('switch', { name: 'Show the sounds in writing' });
const title = (page: Page) => page.getByRole('heading', { name: 'Pairs', exact: true });
const deal = (page: Page) => page.getByRole('button', { name: 'Deal the cards' });
const wayBack = (page: Page) => page.getByRole('button', { name: '← Caravanserai' });
const sign = (page: Page) => page.getByRole('button', { name: /^Pairs\b/ });
const rooms = (page: Page) => page.getByRole('tablist', { name: 'Rooms' });
const done = (page: Page) => page.getByRole('heading', { name: 'All pairs found' });

/** The Arabic a screen reader is told is Arabic. A label would say the name in place of it. */
const spoken = (c: Locator) =>
  c.evaluate((b) => ({
    label: b.getAttribute('aria-label'),
    arabic: [...b.querySelectorAll('[lang="ar"]')]
      .filter((e) => !e.closest('[aria-hidden="true"]'))
      .map((e) => e.textContent.trim()),
  }));

/**
 * A found card’s name, by how it starts: a dictionary’s meaning may be cut to its first sense
 * (docs/design/pairs/), so what follows `found` isn’t fixed.
 */
const foundAs = (n: number, item: Item) =>
  new RegExp(`^Card ${n}, found: ${item.found.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);

type Face = { item: Item; sound: boolean };

interface Game {
  items: readonly Item[];
  written: boolean;
  /** The recording that can't play. */
  mute?: string;
}

/** What the card just pressed turned out to hold, by its name and by what was played. */
async function read(page: Page, game: Game, n: number, before: number, first?: Face) {
  const c = card(page, n);
  await expect(c).toHaveAccessibleName(new RegExp(`^Card ${n}, (open|found): `));
  const name = /"([^"]*)"/.exec(await c.ariaSnapshot())?.[1] ?? '';
  // The second card of a pair is “found” at once: it is the other kind than the first.
  const together = game.items.find((i) => foundAs(n, i).test(name));
  if (together) return { item: together, sound: !first?.sound };
  const shown = game.items.find((i) => name === `Card ${n}, open: ${i.sign}`);
  if (shown) {
    await expect(face(c)).toContainText(shown.sign);
    // Arabic runs from the right.
    await expect(face(c).locator('[lang="ar"]').first()).toHaveCSS('direction', 'rtl');
    expect(await played(page), 'this card is silent').toHaveLength(before);
    return { item: shown, sound: false };
  }
  expect(name).toMatch(new RegExp(`^Card ${n}, open: a sound`));
  await expect
    .poll(async () => (await played(page)).length, 'a sound card plays')
    .toBeGreaterThan(before);
  const path = (await played(page)).at(-1);
  const item = game.items.find((i) => i.audio === path);
  if (!item) throw new Error(`a recording that isn't in this game: ${path}`);
  const inWriting = `, ${item.latin}, ${latinToHebrew(item.latin)}`;
  if (path === game.mute) {
    // It says so, and shows its writing though the switch is off.
    await expect(c).toHaveAccessibleName(`Card ${n}, open: a sound that couldn’t play${inWriting}`);
    await expect(face(c)).toContainText(item.latin);
  } else {
    await expect(c).toHaveAccessibleName(
      `Card ${n}, open: a sound${game.written ? inWriting : ''}`,
    );
    if (game.written) await expect(face(c)).toContainText(item.latin);
    else await expect(face(c)).not.toContainText(item.latin);
  }
  return { item, sound: true };
}

interface Hooks {
  /** Two that belong together were just found, and the table is still there. */
  matched?: (a: number, b: number, item: Item) => Promise<void>;
  /** The last card of the game is about to be pressed, and then has been. */
  beforeLast?: () => Promise<void>;
  last?: (a: number, b: number, item: Item) => Promise<void>;
}

/** Plays to the end as a player with a good memory does, and says how many turns it took. */
async function play(page: Page, game: Game, { matched, beforeLast, last }: Hooks = {}) {
  const places = game.items.flatMap((_, i) => [2 * i + 1, 2 * i + 2]);
  const seen = new Map<number, Face>();
  const found = new Set<number>();
  const partner = (n: number) => {
    const a = seen.get(n);
    return places.find((m) => {
      const b = seen.get(m);
      return m !== n && !found.has(m) && a && b?.item === a.item && b.sound !== a.sound;
    });
  };
  const unseen = () => places.filter((n) => !seen.has(n));
  const flip = async (n: number, first?: Face) => {
    const before = (await played(page)).length;
    await card(page, n).click();
    const got = await read(page, game, n, before, first);
    seen.set(n, got);
    return got;
  };
  let turns = 0;
  for (;;) {
    const a = places.find((n) => !found.has(n) && partner(n) !== undefined) ?? unseen()[0] ?? 0;
    const one = await flip(a);
    // Only its partner is left: the result soon takes the table’s place.
    if (found.size === places.length - 2) {
      const b = places.find((n) => n !== a && !found.has(n)) ?? 0;
      await beforeLast?.();
      await card(page, b).click();
      await last?.(a, b, one.item);
      await expect(done(page)).toBeVisible();
      return turns + 1;
    }
    const b = partner(a) ?? unseen()[0] ?? 0;
    const two = await flip(b, one);
    turns++;
    if (one.item === two.item && one.sound !== two.sound) {
      for (const n of [a, b]) {
        await expect(card(page, n)).toHaveAccessibleName(foundAs(n, one.item));
        found.add(n);
      }
      await matched?.(a, b, one.item);
    } else {
      await closed(page, a);
      await closed(page, b);
    }
    await pastDoubleTap(page);
  }
}

test.describe('Pairs in the Caravanserai (#1914)', () => {
  test('a game of words to the end, on a day whose gold a Morse game already paid', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await signedIn(page, [], [], knows(ROWS.map((r) => r.item_id)), ROWS, { pairsPaid: true });
    const sent: string[] = [];
    page.on('request', (r) => {
      const rpc = /\/rpc\/(finish_pairs|save_session\w*|record_\w+)/.exec(r.url())?.[1];
      if (rpc) sent.push(rpc);
    });
    await listenForAudio(page);
    await page.goto('/');
    await enter(page, 'Caravanserai');
    // A guest comes in at the common room; Pairs is out in the courtyard, by the well.
    await page.getByRole('tab', { name: 'Courtyard' }).click();
    await pastDoubleTap(page);
    await sign(page).click();

    await expect(title(page)).toBeVisible();
    await expect(
      page.getByText(
        'Half the cards play a word, half show one. Turn over two. If they belong together, they stay open.',
      ),
    ).toBeVisible();
    await expect(writing(page)).not.toBeChecked();
    await writing(page).click();
    await pastDoubleTap(page);
    await deal(page).click();
    await expect(cards(page)).toHaveCount(12);
    for (let n = 1; n <= 12; n++) await closed(page, n);
    expect(await played(page), 'nothing sounds before a card is turned').toEqual([]);

    // A card is up: the way back asks first, and again means it.
    await pastDoubleTap(page);
    await card(page, 1).click();
    await expect(card(page, 1)).toHaveAccessibleName(/^Card 1, open: /);
    await pastDoubleTap(page);
    await wayBack(page).click();
    await expect(page.getByText(ASKS)).toBeVisible();
    await expect(table(page)).toBeVisible();
    await pastDoubleTap(page);
    await wayBack(page).click();
    await expect(rooms(page)).toBeVisible();
    await pastDoubleTap(page);
    await sign(page).click();
    await expect(writing(page)).toBeChecked();
    await pastDoubleTap(page);
    await deal(page).click();
    for (let n = 1; n <= 12; n++) await closed(page, n);
    await pastDoubleTap(page);

    const turns = await play(
      page,
      { items: WORDS, written: true },
      {
        matched: async (a, b, item) => {
          for (const n of [a, b])
            expect(await spoken(card(page, n))).toEqual({ label: null, arabic: item.arabic });
        },
      },
    );

    await expect(page.getByText(`${turns} turns`)).toBeVisible();
    await expect(page.getByText(NOTHING)).toBeVisible();
    await expect(page.getByText(PAID)).toHaveCount(0);
    // Gold only, asked once: no reviews, results or session.
    expect(sent).toEqual(['finish_pairs']);

    await pastDoubleTap(page);
    await wayBack(page).click();
    await expect(rooms(page)).toBeVisible();
    await expect(page.getByText(ASKS)).toHaveCount(0);
    await pastDoubleTap(page);
    await page.getByRole('link', { name: '← Square' }).click();
    await expect(page.getByRole('img', { name: 'Gold: 31' })).toBeVisible();
  });

  test('a beginner’s game of letters: a recording that can’t play shows its writing', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    // After lesson 1: four letters can start a word, and here each has one.
    const beginner = [
      ['letter:yeh', 4, 'يابا', 'yāba', 'dad'],
      ['letter:beh', 6, 'بين', 'bēn', 'between'],
      ['letter:noon', 7, 'نت', 'net', 'internet; a net'],
      ['letter:teh', 9, 'تين', 'tīn', 'figs'],
    ] as const;
    const rows = beginner.map(([, n, arabic, latin]) => row(lessonWord(n, arabic, 'x'), latin));
    const items: Item[] = beginner.map(([id, , arabic, latin, gloss], i) => {
      const letter = LETTERS.find((l) => l.id === id);
      return {
        audio: media(rows[i] as ContentRow),
        latin,
        sign: letter?.letter ?? '',
        found: `${letter?.letter}, ${letter?.nameLatin}, as in ${arabic} (${gloss.split(';')[0]}`,
        arabic: [letter?.letter ?? '', arabic],
      };
    });
    const state = {
      lesson: 2,
      met: ['alef', 'beh', 'teh', 'noon', 'yeh'].map((l) => `letter:${l}`),
    };
    await signedIn(page, [], [], state, rows);
    // The courtyard’s sign: open when the deck’s request fails, else it names the beginner’s game.
    const signSays = async (note: string) => {
      await page.goto('/caravanserai');
      await page.getByRole('tab', { name: 'Courtyard' }).click();
      await expect(sign(page)).toContainText(note);
    };
    await page.route('**/rest/v1/content_items*', (route) => route.fulfill({ status: 500 }));
    const refused = page.waitForResponse((r) => r.url().includes('/content_items'));
    await signSays('Match words to their sounds');
    await refused;
    await expect(sign(page)).toBeEnabled();
    await page.unroute('**/rest/v1/content_items*');
    await signSays('Match words to their first letters');
    const mute = (items[1] as Item).audio;
    await page.route(`**/storage/v1/object/sign/private-media/${mute}**`, (route) =>
      route.request().method() === 'GET' ? route.abort() : route.fallback(),
    );
    await listenForAudio(page);
    await page.goto('/caravanserai?open=pairs');

    await expect(
      page.getByText(
        'Half the cards play a word, half show a letter. Turn over two. If the word starts with the letter, they stay open.',
      ),
    ).toBeVisible();
    await expect(writing(page)).not.toBeChecked();
    await pastDoubleTap(page);
    await deal(page).click();
    await expect(cards(page)).toHaveCount(8);
    await pastDoubleTap(page);

    const turns = await play(
      page,
      { items, written: false, mute },
      {
        matched: async (a, _, item) => {
          const said = await spoken(card(page, a));
          expect(said.label).toBeNull();
          expect(said.arabic).toEqual(item.arabic);
        },
      },
    );

    await expect(page.getByText(`${turns} turns`)).toBeVisible();
    await expect(page.getByText(PAID)).toBeVisible();

    // A new player: the same sign is locked, and says what it takes.
    await signedIn(page, [], [], null, rows);
    await signSays('Pairs needs 4 letters. Learn 4 more first.');
    await expect(sign(page)).toHaveAccessibleName(/not open yet$/);
  });

  test(
    'on a 320 px phone, and at 200% text, the longest words and meanings stay in their cards',
    { tag: '@phone' },
    async ({ page }) => {
      test.skip(test.info().project.name !== 'phone', 'sets its own phone size; one run is enough');
      test.setTimeout(90_000);
      // The longest spellings on the word path, and the longest meanings (one is 140 characters).
      const ids = ['24621', '25125', '16539', '18162', '27348', '23202'].map((id) => `mak:${id}`);
      const items: Item[] = coreWordsFrom([])
        .flat()
        .filter((w) => ids.includes(w.deck))
        .map((w) => ({
          audio: w.audio,
          latin: w.latin,
          sign: w.arabic,
          found: `${w.arabic}, ${w.meaning.split(';')[0]}`,
          arabic: [w.arabic],
        }));
      expect(items).toHaveLength(6);
      await page.setViewportSize({ width: 320, height: 640 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.clock.install();
      // The deck is there; the words met are our own, with their public recordings.
      await signedIn(page, [], [], knows(ids), ROWS);
      await listenForAudio(page);
      await page.goto('/caravanserai?open=pairs');
      await writing(page).click();
      await pastDoubleTap(page);
      await deal(page).click();
      await expect(cards(page)).toHaveCount(12);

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
                // A pixel-wide box, and what it holds, is words for a screen reader alone.
                for (let e: Element | null = el; e && e !== group; e = e.parentElement)
                  if (e.clientWidth === 1) return false;
                const { left, right, width } = el.getBoundingClientRect();
                const wide = el.clientWidth > 1 && el.scrollWidth > el.clientWidth;
                const tall = el.matches('button') && el.scrollHeight > el.clientHeight + 1;
                return width > 1 && (left < 0 || right > innerWidth || wide || tall);
              })
              .map((el) => `${el.getAttribute('class')}: ${el.textContent}`),
          );
          expect(cut).toEqual([]);
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
          ).toBeLessThanOrEqual(320);
        }).toPass({ timeout: 5000 });

      // The root is 112.5% of the browser's size, so twice that is 225%.
      for (const size of ['112.5%', '225%']) {
        await page.addStyleTag({ content: `:root { font-size: ${size} !important }` });
        await page.evaluate(() => document.fonts.ready);
        await fits();
      }
      await pastDoubleTap(page);
      // With each found pair, its meanings; the last while the clock holds the table there.
      await play(
        page,
        { items, written: true },
        {
          matched: fits,
          beforeLast: async () => page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000)),
          last: async (_, b, item) => {
            await expect(card(page, b)).toHaveAccessibleName(foundAs(b, item));
            await fits();
            // All six on the table, at the usual text size too.
            await page.addStyleTag({ content: ':root { font-size: 112.5% !important }' });
            await fits();
            await page.clock.resume();
          },
        },
      );
      await expect(page.getByText(PAID)).toBeVisible();
    },
  );
});
