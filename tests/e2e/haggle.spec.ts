import type { Locator, Page } from '@playwright/test';
import { MORSE_CHARS } from '../../src/subjects/morse/code.ts';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import {
  listenForAudio,
  listenForMorse,
  NUMBER_ROWS,
  NUMBERS,
  played,
  signedIn,
  type Extras,
  type FakeHaggle,
} from './fake-supabase.ts';
import { doublePress } from './second-tap.ts';

// Haggle at the Market (#1962). The calls are answered to the contract in #1961.

/** One to ten and twenty, met on the Arabic word path; no Morse digit. */
const ARABIC = { words: { chapter: 4, met: NUMBER_ROWS.map((r) => r.item_id) } };
/** Every Morse digit learned (the fortieth character is the last of them); no Arabic word. */
const MORSE = { unlocked: 40, met: MORSE_CHARS.slice(0, 40).map((c) => c.char) };
/** No price the merchant says. */
const WRONG = 977;

const wares = (page: Page) => page.getByRole('region', { name: 'Today’s wares' });
const ware = (page: Page, id: string) =>
  wares(page)
    .getByRole('listitem')
    .filter({ has: page.locator(`[data-ware="${id}"]`) });
const haggle = (page: Page, id: string) =>
  ware(page, id).getByRole('button', { name: /^Haggle\b/ });
const ways = (page: Page) => wares(page).getByRole('button', { name: /^Haggle\b/ });
const buy = (page: Page, id: string) => ware(page, id).getByRole('button', { name: /^Buy / });
const purse = (page: Page, gold: number) => wares(page).getByText(`${gold} gold`, { exact: true });

const field = (page: Page) => page.getByRole('textbox').or(page.getByRole('spinbutton'));
/** The field’s own button. */
const submit = (page: Page) =>
  page
    .locator('form')
    .filter({ has: page.locator('input') })
    .locator('button:not([type="button"])');
const hearAgain = (page: Page) => page.getByRole('button', { name: /^Hear (it )?again$/ });
const writing = (page: Page) => {
  const name = 'Show it in writing';
  return page.getByRole('switch', { name }).or(page.getByRole('checkbox', { name }));
};
const next = (page: Page) => page.getByRole('button', { name: /^(Next|See)\b/ });
const askAgain = (page: Page) => page.getByRole('button', { name: /^(Ask|Try) again$/ });
const verdict = (page: Page, right: boolean) =>
  page.getByRole('status').filter({ hasText: right ? /\bRight\b/ : /\b[Nn]ot\b/ });
const caught = (page: Page, n: number) =>
  page.getByText(
    new RegExp(`caught ${n || '(0|none)'}\\b|\\b${n} of 5 caught|caught:? ${n} of 5`, 'i'),
  );

/** Presses a ware’s Haggle, and a start button if the screen has one first. */
async function open(page: Page, id: string) {
  await pastDoubleTap(page);
  await haggle(page, id).click();
  const start = page.getByRole('button', { name: /^(Start|Begin)\b/ });
  await expect(field(page).or(start).first()).toBeVisible();
  if (await start.isVisible()) {
    await pastDoubleTap(page);
    await start.click();
  }
  await expect(field(page)).toBeEditable();
}

/** The price being asked, by what “Hear again” plays. */
async function heard(page: Page) {
  const before = (await played(page)).length;
  await hearAgain(page).click();
  await expect.poll(async () => (await played(page)).length).toBeGreaterThan(before);
  const id = Number(/w(\d+)\.mp3$/.exec((await played(page)).at(-1) ?? '')?.[1]);
  const number = NUMBERS.find((n) => n.id === id);
  if (!number) throw new Error(`not a number’s recording: ${id}`);
  return number;
}

type Tones = { ups: number[]; downs: number[] }[];
const tones = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __keys: Tones }).__keys
      // The city's own cues rise and fade out another way: no key comes up.
      .filter((k) => k.ups.length && k.downs.length >= k.ups.length)
      .flatMap((k) => k.ups.map((up, i) => (k.downs[i] ?? up) - up)),
  );

/** The price “Hear again” taps: five marks a digit, and every price has a dit. */
async function tapped(page: Page, press = () => hearAgain(page).click()) {
  const before = (await tones(page)).length;
  await press();
  await expect.poll(async () => (await tones(page)).length).toBeGreaterThanOrEqual(before + 5);
  const marks = (await tones(page)).slice(before);
  const dit = Math.min(...marks);
  const code = marks.map((m) => (m > 2 * dit ? '-' : '.')).join('');
  return Number(
    (code.match(/.{5}/g) ?? []).map((c) => MORSE_CHARS.find((m) => m.code === c)?.char).join(''),
  );
}

/** Answers the price on the screen, and waits to be told whether it was caught. */
async function answer(page: Page, value: number, right: boolean) {
  await field(page).fill(String(value));
  await field(page).press('Enter');
  await expect(verdict(page, right)).toBeVisible();
}

/** On to the next price, or to the end, where the screen waits to be told. */
async function goOn(page: Page) {
  await pastDoubleTap(page);
  if (await next(page).isVisible()) {
    await next(page).click();
    await pastDoubleTap(page);
  }
}

/** Five prices by ear in Arabic, catching those marked true. */
async function five(page: Page, catches: boolean[]) {
  for (const right of catches) {
    await expect(field(page)).toHaveValue('');
    const price = await heard(page);
    await answer(page, right ? price.value : WRONG, right);
    await goOn(page);
  }
}

/**
 * Before an answer: the price is not written, in Arabic nowhere in the page, and in figures not
 * on the haggle’s own card. The figures the card says anyway (of 5, 3 to win, 20%) prove nothing.
 */
async function notWritten(page: Page, price: (typeof NUMBERS)[number]) {
  await expect(page.locator('body')).not.toContainText(price.arabic);
  if ([1, 2, 3, 4, 5, 20].includes(price.value)) return;
  const card = await field(page).evaluate((input) => {
    let el: Element = input;
    while (el.parentElement && !/Hear (it )?again/.test(el.textContent)) el = el.parentElement;
    const names = [...el.querySelectorAll('[aria-label], [alt], [title]')].map((e) =>
      ['aria-label', 'alt', 'title'].map((n) => e.getAttribute(n) ?? '').join(' '),
    );
    return [el.textContent, ...names].join(' | ');
  });
  expect(card).not.toMatch(new RegExp(`(?<!\\d)${price.value}(?![\\d%])`));
}

const focusOn = (page: Page, id: string) =>
  expect
    .poll(() => ware(page, id).evaluate((li) => li.contains(document.activeElement)))
    .toBe(true);

async function market(page: Page, state: object, extras: Extras) {
  await signedIn(page, [], [], state, NUMBER_ROWS, extras);
  await listenForAudio(page);
  await listenForMorse(page);
  await page.goto('/market');
  await expect(wares(page).getByRole('listitem')).toHaveCount(5);
}

test.describe('Haggle at the Market (#1962)', () => {
  test('three of five caught, and the ware is bought at the lower price', async ({
    page,
    isMobile,
  }) => {
    test.setTimeout(60_000);
    const state: FakeHaggle = {};
    await market(page, ARABIC, { gold: 300, haggle: state });
    // Every ware can be haggled over.
    await expect(ways(page)).toHaveCount(5);
    await open(page, 'robe');

    // A double tap answers one price, and what it was stays to be read.
    const first = await heard(page);
    await notWritten(page, first);
    await field(page).fill(String(first.value));
    await doublePress(page, submit(page), isMobile);
    await expect(verdict(page, true)).toContainText(String(first.value));
    await expect(verdict(page, true)).toContainText(first.arabic);
    await goOn(page);

    // A miss says the price and how it is written, and costs only that one.
    const second = await heard(page);
    await notWritten(page, second);
    await answer(page, WRONG, false);
    await expect(verdict(page, false)).toContainText(String(second.value));
    await expect(verdict(page, false)).toContainText(second.arabic);
    await goOn(page);

    await five(page, [true, false, true]);

    await expect(caught(page, 3)).toBeVisible();
    await expect(page.getByText(/\b144\b/).first()).toBeVisible();
    await expect(page.getByText(/\b180\b/).first()).toBeVisible();
    expect(state.sent).toHaveLength(1);
    expect(state.sent?.[0]).toMatchObject({ p_item: 'robe', p_caught: 3 });

    // Back at the Market, on that ware, and today’s haggle is used.
    await pastDoubleTap(page);
    await page.goBack();
    await focusOn(page, 'robe');
    await expect(ways(page)).toHaveCount(0);
    await expect(buy(page, 'robe')).toHaveAccessibleName(/for 144 gold/);
    await pastDoubleTap(page);
    await buy(page, 'robe').click();
    await expect(ware(page, 'robe')).toContainText(/\bis yours\b|\bYours\b/);
    await expect(purse(page, 156)).toBeVisible();
  });

  test('left in the middle, it asks and keeps the day’s haggle; all missed, the price stays', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const state: FakeHaggle = {};
    await market(page, ARABIC, { gold: 300, haggle: state });
    await open(page, 'robe');
    await answer(page, (await heard(page)).value, true);
    await goOn(page);
    await page.goBack();
    await expect(page.getByText(/go back again to leave/i)).toBeVisible();
    await expect(field(page)).toBeVisible();
    await pastDoubleTap(page);
    await page.goBack();
    await expect(field(page)).toHaveCount(0);
    await expect(ways(page)).toHaveCount(5);
    expect(state.sent ?? []).toEqual([]);
    // What was left no longer sounds.
    const sounded = (await played(page)).length;
    await page.waitForTimeout(1000);
    expect((await played(page)).length).toBe(sounded);

    await open(page, 'robe');
    await five(page, [false, false, false, false, false]);
    await expect(caught(page, 0)).toBeVisible();
    await expect(page.getByText(/so close|only today|almost/i)).toHaveCount(0);
    expect(state.sent).toHaveLength(1);
    expect(state.sent?.[0]).toMatchObject({ p_caught: 0 });

    await page.goto('/market');
    await expect(buy(page, 'robe')).toHaveAccessibleName(/for 180 gold/);
    await expect(ways(page)).toHaveCount(0);
  });

  test('no recording, a lost answer, another tab, and a database that doesn’t know Haggle', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const extras: Extras = { gold: 300 };
    await market(page, ARABIC, extras);
    await expect(buy(page, 'robe')).toHaveAccessibleName(/for 180 gold/);
    await expect(ways(page)).toHaveCount(0);

    const state: FakeHaggle = {};
    extras.haggle = state;
    // No recording arrives: the word is shown, and can still be answered.
    const recordings = '**/storage/v1/object/sign/private-media/lingualism-pcav/**';
    await page.route(recordings, (r) => r.abort('internetdisconnected'));
    await page.goto('/market');
    await open(page, 'robe');
    /** The word shown in place of the sound. */
    const shown = async () => {
      let found: (typeof NUMBERS)[number] | undefined;
      await expect
        .poll(async () => {
          const text = (await page.locator('body').textContent()) ?? '';
          // The longest first: “twenty” holds “ten”’s letters.
          found = [...NUMBERS]
            .sort((a, b) => b.arabic.length - a.arabic.length)
            .find((n) => text.includes(n.arabic));
          return !!found;
        })
        .toBe(true);
      return found?.value ?? WRONG;
    };
    for (let i = 0; i < 4; i++) {
      await answer(page, await shown(), true);
      await goOn(page);
    }

    // The connection goes as the haggle is recorded.
    state.offline = true;
    await answer(page, await shown(), true);
    await goOn(page);
    await expect(askAgain(page)).toBeVisible();
    state.offline = false;
    await pastDoubleTap(page);
    await askAgain(page).click();
    await expect(caught(page, 5)).toBeVisible();
    await expect(page.getByText(/\b144\b/).first()).toBeVisible();
    expect(new Set(state.sent?.map((s) => s.p_key)).size, 'the same key').toBe(1);

    // A new day, and this time another tab haggles first.
    Object.assign(state, { done: null, key: undefined, sent: [] });
    await page.unroute(recordings);
    await page.goto('/market');
    await open(page, 'robe');
    await five(page, [true, true, true, true]);
    state.done = { item: 'tarboosh', won: false };
    await answer(page, (await heard(page)).value, true);
    await goOn(page);
    await expect(page.getByText(/already haggled|haggled.*today/i).first()).toBeVisible();
    if (await field(page).isVisible()) await page.goBack();
    await expect(ways(page)).toHaveCount(0);
    await expect(buy(page, 'robe')).toHaveAccessibleName(/for 180 gold/);
  });

  test('by keyboard, in Morse, with the writing asked for and remembered', async ({ page }) => {
    test.setTimeout(60_000);
    const state: FakeHaggle = {};
    await market(page, MORSE, { gold: 300, haggle: state });
    const tabTo = async (to: Locator) => {
      await expect(to).toBeEnabled();
      for (let i = 0; i < 60; i++) {
        if (await to.evaluate((el) => el === document.activeElement)) return;
        await page.keyboard.press('Tab');
      }
      await expect(to, 'reached with Tab').toBeFocused();
    };
    /** “dot” and “dash” as a screen reader has them. */
    const written = async () => /\b(dot|dash)\b/i.test(await page.locator('body').ariaSnapshot());

    await tabTo(haggle(page, 'robe'));
    await pastDoubleTap(page);
    await page.keyboard.press('Enter');
    await expect(field(page)).toBeEditable();
    await expect(writing(page)).not.toBeChecked();
    await pastDoubleTap(page);
    const price = await tapped(page, async () => {
      await tabTo(hearAgain(page));
      await page.keyboard.press('Enter');
    });
    expect(await written(), 'nothing written unasked').toBe(false);
    await tabTo(writing(page));
    await page.keyboard.press(' ');
    await expect.poll(written).toBe(true);

    for (let i = 0; i < 5; i++) {
      const said = i ? await tapped(page) : price;
      await tabTo(field(page));
      await page.keyboard.type(String(said));
      await page.keyboard.press('Enter');
      await expect(verdict(page, true)).toContainText(String(said));
      await pastDoubleTap(page);
      if (await next(page).isVisible()) {
        await tabTo(next(page));
        await page.keyboard.press('Enter');
        await pastDoubleTap(page);
      }
      // The focus is never dropped on the way.
      await expect
        .poll(() => page.evaluate(() => document.activeElement?.tagName))
        .not.toBe('BODY');
    }
    await expect(caught(page, 5)).toBeVisible();
    await page.goBack();
    await focusOn(page, 'robe');

    // The next day: the writing is still asked for.
    Object.assign(state, { done: null, key: undefined });
    await page.goto('/market');
    await open(page, 'robe');
    await expect(writing(page)).toBeChecked();
  });

  test(
    'on a 320 px phone at 200% text nothing is cut, and the keys leave the field and button',
    { tag: '@phone' },
    async ({ page, isMobile }) => {
      test.skip(!isMobile, 'sets its own phone size; one run is enough');
      test.setTimeout(60_000);
      await page.setViewportSize({ width: 320, height: 640 });
      await market(page, MORSE, { gold: 300, haggle: {} });
      // The root is 112.5% of the browser's size, so twice that is 225%.
      await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
      await page.evaluate(() => document.fonts.ready);
      await expect(ways(page)).toHaveCount(5);

      const nothingCut = () =>
        expect(async () => {
          const cut = await page.evaluate(() =>
            [...document.body.querySelectorAll<HTMLElement>('*')]
              // Words, fields and buttons: pictures reach past their frames by design.
              .filter(
                (el) =>
                  !el.closest('svg') &&
                  (['BUTTON', 'INPUT'].includes(el.tagName) ||
                    [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())),
              )
              .filter((el) => {
                const { left, right, width } = el.getBoundingClientRect();
                // A pixel-wide box is words for a screen reader alone.
                const spills =
                  el.tagName !== 'INPUT' && el.clientWidth > 1 && el.scrollWidth > el.clientWidth;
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
            const name = (await b.textContent()) ?? '';
            expect(box?.width, name).toBeGreaterThanOrEqual(44);
            expect(box?.height, name).toBeGreaterThanOrEqual(44);
          }
        }).toPass({ timeout: 5000 });

      await nothingCut();
      await open(page, 'robe');
      await writing(page).click();
      await nothingCut();

      // The number keys take the lower half.
      await expect(field(page)).toHaveAttribute('inputmode', 'numeric');
      await page.setViewportSize({ width: 320, height: 320 });
      await field(page).blur();
      await field(page).focus();
      await expect(field(page)).toBeInViewport({ ratio: 1 });
      await expect(submit(page)).toBeInViewport({ ratio: 1 });

      // After the answer: the price and its writing.
      await page.setViewportSize({ width: 320, height: 640 });
      await answer(page, WRONG, false);
      await nothingCut();
    },
  );
});
