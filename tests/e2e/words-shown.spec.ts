import type { Page } from '@playwright/test';
import { safari } from './engine.ts';
import { expect, test, pastDoubleTap } from './fixtures.ts';
import { openStation } from './inn.ts';
import { GREETINGS, signedIn, type Extras } from './fake-supabase.ts';
import {
  fakeMic,
  hush,
  marks,
  notQuite,
  record,
  toSayIt,
  understood,
  voice,
  wrote,
} from './say-it.ts';

// Which words were heard (#1793): after a check, each word of the phrase is marked "heard" or "not
// caught", when a phrase is met and when it is said, and a Say it set ends with a count. One
// journey for each way through and each real loss (#1804); the rest are unit tests. The question
// before the first send is ask-once.spec.ts's.
test.use(fakeMic);

const SILENT = 'I couldn’t hear you. Try again, a little closer to the microphone.';
/** Feedback is about what was understood: none of it grades a voice, or says right or wrong. */
const GRADE = /\b(right|wrong|correct|grade[ds]?|score[ds]?|accent|pronunciation|pronounced?)\b/i;

/** The corner's first set, its first phrase written `first`. */
const deck = (first: string) =>
  GREETINGS.map((r) =>
    r.item_id === 'pcav:4761' ? { ...r, data: { ...r.data, arabic: first } } : r,
  );

/** Our function, faked: it hears the phrase on the card, or `says`. */
async function fakeCheck(page: Page) {
  const check = { count: 0, says: null as string | null };
  await page.route('**/api/understood', async (route) => {
    check.count++;
    const phrase = (await page.locator('.arabic__phrase-ar').textContent()) ?? '';
    await route.fulfill({ json: { text: check.says ?? phrase, left: 99 } });
  });
  return check;
}

/** A player with this choice about recordings, at the coffee corner's first screen. */
async function corner(page: Page, choice: NonNullable<Extras['recordings']>, first: string) {
  await signedIn(page, [], [], null, deck(first), { recordings: choice });
  const check = await fakeCheck(page);
  await page.goto('/caravanserai');
  await openStation(page, 'Common room', /Coffee corner/);
  return check;
}

/** The next check waits until released. */
async function held(page: Page) {
  let release = () => {};
  const wait = new Promise<void>((done) => (release = done));
  await page.route(
    '**/api/understood',
    async (route) => {
      await wait;
      await route.fallback();
    },
    { times: 1 },
  );
  return () => release();
}

/** From here on, notes on the body if the focus is ever dropped onto it. */
const watchFocus = (page: Page) =>
  page.evaluate(() => {
    const look = () => {
      if (document.activeElement === document.body) document.body.dataset.lost = 'yes';
      requestAnimationFrame(look);
    };
    look();
  });

/** The focus never fell to the body, and is still among the recorder's own things. */
async function keptPlace(page: Page) {
  await pastDoubleTap(page);
  await expect(page.locator('body')).not.toHaveAttribute('data-lost');
  expect(
    await marks(page).evaluate(
      (l) => !!l.closest('.arabic__compare')?.contains(document.activeElement),
    ),
  ).toBe(true);
}

const ask = (page: Page) => page.getByRole('button', { name: 'Would they understand me?' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const again = (page: Page) => record(page, '● Record again');
const region = (page: Page) => page.getByRole('region', { name: 'Coffee corner' });
const words = (page: Page) => marks(page).getByRole('listitem');

async function expectMarks(page: Page, expected: readonly (readonly [string, boolean])[]) {
  await expect(words(page)).toHaveCount(expected.length);
  for (const [i, [word, heard]] of expected.entries()) {
    const item = words(page).nth(i);
    await expect(item).toContainText(word);
    await expect(item).toContainText(heard ? /heard/i : /not caught/i);
    await expect(item).not.toContainText(heard ? /not caught/i : /heard/i);
  }
}

// One device for these: the screen doesn’t decide them.
test.describe(() => {
  // Safari's engine has no project but the phone's, so there they run on it.
  test.skip(({ isMobile }) => isMobile && !safari, 'the same on a phone: the computer runs it');

  test('by keyboard, after a yes: the words are marked without a press, and the set ends with its count', async ({
    page,
  }) => {
    test.slow(); // the whole set
    const check = await corner(page, { send_recordings: true }, 'تصبح على خير');
    await toSayIt(page);
    check.says = 'تصبح خير'; // one word left out
    await pastDoubleTap(page);
    await button(page, '● Record yourself').focus();
    await page.keyboard.press('Enter');
    await expect(button(page, '■ Stop')).toBeFocused();
    // The places a screen reader is already listening to, before anything is put in them.
    const LIVE = '[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"], output';
    await page.evaluate((live) => {
      for (const el of document.querySelectorAll(live)) el.setAttribute('data-listening', '');
    }, LIVE);
    const release = await held(page);
    await pastDoubleTap(page);
    await page.keyboard.press('Enter');
    await watchFocus(page);
    release();

    await expectMarks(page, [
      ['تصبح', true],
      ['على', false],
      ['خير', true],
    ]);
    await expect(notQuite(page)).toBeVisible();
    await expect(wrote(page)).toContainText('تصبح خير');
    await expect(ask(page)).toHaveCount(0);
    expect(await region(page).innerText()).not.toMatch(GRADE);
    await keptPlace(page);

    // Without color: the label shows as a word, and each of the two has a sign of its own.
    const item = (i: number, word: string) =>
      words(page)
        .nth(i)
        .evaluate((li, word) => {
          const all = [li, ...li.querySelectorAll('*')];
          const drawn = all
            .flatMap((e) => ['::before', '::after'].map((p) => getComputedStyle(e, p).content))
            .filter((c) => !['none', 'normal', '""'].includes(c));
          const typed = (li as HTMLElement).innerText
            .replace(word, '')
            .replace(/not caught|heard/gi, '')
            .replace(/\s+/g, '');
          const icons = [...li.querySelectorAll('svg, img')].map((e) => e.outerHTML);
          const label = all
            .filter((e) => /heard|not caught/i.test(e.textContent))
            .at(-1)
            ?.getBoundingClientRect();
          const box = li.getBoundingClientRect();
          return {
            sign: typed + drawn.join('') + icons.join(''),
            shows: !!label && label.width > 8 && label.height > 8,
            x: box.x,
            y: box.y,
            right: box.right,
            bottom: box.bottom,
          };
        }, word);
    const [a, b, c] = [await item(0, 'تصبح'), await item(1, 'على'), await item(2, 'خير')];
    expect([a.shows, b.shows, c.shows]).toEqual([true, true, true]);
    expect(a.sign).not.toBe('');
    expect(b.sign).not.toBe('');
    expect(b.sign).not.toBe(a.sign);
    expect(c.sign).toBe(a.sign);
    // Right to left: each word is left of the one before it, or on a line below.
    for (const [before, next] of [
      [a, b],
      [b, c],
    ] as const)
      expect(next.y >= before.bottom - 1 || next.right <= before.x + 1).toBe(true);

    // Read out from a place that was listening, and only once.
    expect(await marks(page).evaluate((l) => !!l.closest('[data-listening]'))).toBe(true);
    const said = await page.evaluate(
      (live) =>
        [...document.querySelectorAll(live)]
          .filter((el) => !el.parentElement?.closest(live))
          .map((el) => el.textContent)
          .join(' '),
      LIVE,
    );
    expect(said.match(/not caught/gi)).toHaveLength(1);

    // Going on was possible all along. One more phrase is checked, and the rest only rated.
    for (let n = 1; n <= 15; n++) {
      if (n === 2) {
        check.says = null;
        await record(page);
        await expect(understood(page)).toBeVisible();
      }
      await pastDoubleTap(page);
      await button(page, 'Close enough').click();
      if (n < 15) await expect(page.getByText(`Say it · ${n + 1} of 15`)).toBeVisible();
    }
    await expect(page.getByText('Coffee corner · done')).toBeVisible();
    await expect(page.getByText('Groq understood 1 of the 2 phrases it checked.')).toBeVisible();
  });

  test('a silent take sends nothing and says so, by itself and by the small button, and a spoken one is heard', async ({
    page,
  }) => {
    test.slow(); // a dozen takes
    const choice = { send_recordings: null as boolean | null };
    const check = await corner(page, choice, 'مرحبا');
    await voice(page);
    await page.getByRole('button', { name: 'Meet the phrases' }).click();
    await pastDoubleTap(page);
    const question = page.getByText(/May your recordings of words and phrases go to Groq/);
    const silent = page.getByText(SILENT);

    // Not answered yet: a silent take asks nothing. The question waits for something to send.
    await hush(page);
    await record(page);
    await expect(silent).toBeVisible();
    await expect(question).toHaveCount(0);
    await hush(page, false);
    await again(page);
    await expect(question).toBeVisible();
    await expect(silent).toHaveCount(0);

    // After a no, nothing goes until the small button is pressed, here by keyboard.
    await pastDoubleTap(page);
    await button(page, 'No, keep them here').click();
    await expect(ask(page)).toBeVisible();
    await pastDoubleTap(page);
    expect(check.count).toBe(0);
    // While a new take is being made the button sends nothing: the old take is as good as gone.
    await button(page, '● Record again').click();
    await expect(button(page, '■ Stop')).toBeVisible();
    await pastDoubleTap(page);
    await ask(page).click({ force: true }); // it says it is busy, which a plain click waits out
    await pastDoubleTap(page);
    expect(check.count).toBe(0);
    await button(page, '■ Stop').click();
    await expect(ask(page)).toBeVisible();
    await pastDoubleTap(page);
    const release = await held(page);
    await ask(page).focus();
    await page.keyboard.press('Enter');
    await watchFocus(page);
    release();
    await expect(marks(page)).toBeVisible();
    await keptPlace(page);
    expect(check.count).toBe(1);

    // A silent take and the button: the message stands where the button was.
    await hush(page);
    await again(page);
    await expect(async () => {
      // Said at once, or on a press.
      if (await ask(page).isVisible()) await ask(page).click({ timeout: 1000 });
      await expect(silent).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 10_000 });
    await expect(ask(page)).toHaveCount(0);
    await expect(marks(page)).toHaveCount(0);
    await pastDoubleTap(page);
    expect(check.count).toBe(1);

    // With a yes, as from another device: a spoken take is sent by itself, a silent one still isn't.
    choice.send_recordings = true;
    await hush(page, false);
    await again(page);
    await expect(marks(page)).toBeVisible();
    await expect(silent).toHaveCount(0);
    expect(check.count).toBe(2);
    await hush(page);
    await again(page);
    await expect(silent).toBeVisible();
    await expect(marks(page)).toHaveCount(0);
    await pastDoubleTap(page);
    expect(check.count).toBe(2);

    // Three takes missed, one after another: going on is suggested, and not before.
    await hush(page, false);
    check.says = 'شكرا';
    const tries = page.getByText('That’s three tries. Go on, and come back to it later.');
    for (let n = 3; n <= 5; n++) {
      await again(page);
      await expect.poll(() => check.count).toBe(n);
      await expect(notQuite(page)).toBeVisible();
      await pastDoubleTap(page); // time for this take’s own answer to be on the card
      await expect(tries).toHaveCount(n < 5 ? 0 : 1);
    }

    // Offline: said at once, with no read of the choice and nothing sent.
    let reads = 0;
    page.on('request', (r) => {
      if (r.method() === 'GET' && r.url().includes('send_recordings')) reads++;
    });
    const offline = page.getByText('You’re offline, so nothing was checked. Compare by ear.');
    const retry = button(page, 'Check again');
    await page.context().setOffline(true);
    await again(page);
    await expect(offline).toBeVisible();
    await expect(marks(page)).toHaveCount(0);
    await pastDoubleTap(page);
    // Pressed still offline: the line answers, each time, and nothing claims to listen.
    const still = page.getByText('Still offline, so nothing was checked. Compare by ear.');
    const stillPressed = async () => {
      await page.evaluate(() => {
        delete document.body.dataset.listened;
        delete document.body.dataset.blinked;
        // The card only: the notes it writes on the body mustn’t wake it again.
        const card = document.querySelector('.arabic__say-check') as HTMLElement;
        new MutationObserver(() => {
          if (card.textContent.includes('Listening')) document.body.dataset.listened = 'yes';
          if (card.querySelector('.arabic__note--was')) document.body.dataset.blinked = 'yes';
        }).observe(card, { childList: true, subtree: true, attributes: true, characterData: true });
      });
      await page.keyboard.press('Enter');
      await expect(page.locator('body')).toHaveAttribute('data-blinked');
      await expect(still).toBeVisible();
      await expect(retry).toBeFocused();
      await expect(page.locator('body')).not.toHaveAttribute('data-listened');
      await pastDoubleTap(page);
    };
    await retry.focus();
    await stillPressed();
    await stillPressed();
    expect([reads, check.count]).toEqual([0, 5]);

    // Back online the same press checks that take, and the focus stays on the card.
    await page.context().setOffline(false);
    check.says = null;
    await page.keyboard.press('Enter');
    await expect(marks(page)).toBeVisible();
    await expect(page.locator('.arabic__say-check')).toBeFocused();
    expect([reads, check.count]).toEqual([1, 6]);

    // The same where the send itself couldn’t leave, after a no.
    choice.send_recordings = false;
    await again(page);
    await expect(ask(page)).toBeVisible();
    await page.context().setOffline(true);
    await page.route('**/api/understood', (route) => route.abort(), { times: 1 });
    await pastDoubleTap(page);
    await ask(page).click();
    await expect(offline).toBeVisible();
    await pastDoubleTap(page);
    await retry.focus();
    await stillPressed();
    expect(check.count).toBe(6);
  });
});

test(
  'a long phrase at 320 px and large text: every word is whole and in reach',
  { tag: '@phone' },
  async ({ page, isMobile }) => {
    test.skip(!isMobile, 'the screen decides: the phone runs it');
    await page.setViewportSize({ width: 320, height: 568 });
    const check = await corner(
      page,
      { send_recordings: true },
      'بدي، لو سمحت، كاسة شاي… وشوية خبز!',
    );
    await toSayIt(page);
    await page.addStyleTag({ content: ':root { font-size: 200% !important }' });
    check.says = 'بدي كاسة وشوية';
    await record(page);
    await expect(words(page)).toHaveCount(7);
    const boxes = [];
    for (let i = 0; i < 7; i++) {
      const item = words(page).nth(i);
      // To the middle: at the very edge, part of a pixel reads as out of view.
      await item.evaluate((li) => li.scrollIntoView({ block: 'center' }));
      await expect(item).toBeInViewport({ ratio: 1 });
      // Nothing in it is cut off.
      expect(await item.evaluate((li) => li.scrollWidth - li.clientWidth)).toBeLessThanOrEqual(1);
      boxes.push(
        await item.evaluate((li) => {
          const r = li.getBoundingClientRect();
          return { x: r.x, y: r.y + scrollY, right: r.right, bottom: r.bottom + scrollY };
        }),
      );
    }
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1))
        expect(
          a.x < b.right - 1 && b.x < a.right - 1 && a.y < b.bottom - 1 && b.y < a.bottom - 1,
          'two words lie over each other',
        ).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
  },
);
