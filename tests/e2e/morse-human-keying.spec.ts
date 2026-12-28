import type { Page, TestInfo } from '@playwright/test';
import { safari } from './engine.ts';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// Keying by a person's hand, not a machine's (#1556): pauses to think. Every time is real, and
// every list of times is fixed. A wait comes out a little long, never short.
// The space bar is the key on a computer, a finger on the brass key on a phone. What the tower
// makes of every other kind of hand is src/subjects/morse/send/asked.test.ts and decoder.test.ts.

const CODE: Record<string, string> = {
  K: '-.-',
  M: '--',
  U: '..-',
  R: '.-.',
  E: '.',
  S: '...',
  N: '-.',
  A: '.-',
};

/** One letter keyed, in ms: press, gap, press, gap, press. */
type Times = readonly number[];

/** A letter keyed evenly: the gaps inside it one dit, the dahs three. */
const even = (letter: string, dit: number): Times =>
  [...(CODE[letter] ?? '')].flatMap((e, i) => [...(i ? [dit] : []), e === '-' ? 3 * dit : dit]);

/** The player's hand on the key: each call keys one letter, or one stretch of a line. */
async function hand(page: Page, how: 'space' | 'touch') {
  const pad = page.getByRole('button', { name: /Morse key/ });
  // A real finger, where the engine lets a test hold one down.
  const touch = how === 'touch' && !safari ? await page.context().newCDPSession(page) : null;
  return async (times: Times) => {
    // Chromium answers a touch only once the page has handled it, frames later, and a finger
    // that waited for that would stay down so much longer: the answers are waited for at the end.
    const answers: Promise<unknown>[] = [];
    const unwaited = (answer: Promise<unknown>) => {
      // A failed touch is thrown by the wait below, not as a stray rejection before it.
      answer.catch(() => {});
      answers.push(answer);
    };
    let at = { x: 0, y: 0 };
    if (how === 'touch') {
      await pad.scrollIntoViewIfNeeded({ timeout: 2000 });
      const box = await pad.boundingBox();
      if (!box) throw new Error('no key on the screen');
      at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      // Safari has no held finger in a test: the mouse stands in.
      if (!touch) await page.mouse.move(at.x, at.y);
    }
    for (const [i, ms] of times.entries()) {
      if (i % 2) {
        await page.waitForTimeout(ms);
        continue;
      }
      if (how === 'space') await page.keyboard.down('Space');
      else if (touch)
        unwaited(touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] }));
      else await page.mouse.down();
      await page.waitForTimeout(ms);
      if (how === 'space') await page.keyboard.up('Space');
      else if (touch)
        unwaited(touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }));
      else await page.mouse.up();
    }
    await Promise.all(answers);
  };
}

const usual = (info: TestInfo) => (info.project.name === 'phone' ? 'touch' : 'space');

/**
 * Sits down at the telegraph table. `picks` fixes the text: the drill draws its letters (or
 * words) with Math.random, which from here gives these places in the list of `of`, round and
 * round.
 */
async function sit(
  page: Page,
  state: object | null,
  button: string,
  picks: readonly number[],
  of: number,
) {
  await signedIn(page, [], [], state);
  await page.goto('/signal-tower?open=sending');
  const sitDown = page.getByRole('button', { name: button });
  await expect(sitDown).toBeVisible();
  await page.evaluate(
    ([picks, of]) => {
      let i = 0;
      Math.random = () => ((picks[i++ % picks.length] ?? 0) + 0.5) / of;
    },
    [picks, of] as const,
  );
  await sitDown.click();
  await expect(page.getByText('Key this')).toBeVisible();
}

const asked = async (page: Page) =>
  ((await page.locator('.send__target').getAttribute('aria-label')) ?? '').replace('Key: ', '');

const slots = (page: Page) => page.locator('.send__char');
const result = (page: Page) => page.getByRole('heading', { name: 'Your fist' });

/** Notes every letter that was shown as right and then stopped being so. */
const watchRightLetters = (page: Page) =>
  page.evaluate(() => {
    const lost: string[] = [];
    Object.assign(window, { lostRight: lost });
    new MutationObserver((changes) => {
      for (const c of changes) {
        const el = c.target as Element;
        if (c.oldValue?.includes('is-right') && !el.classList.contains('is-right'))
          lost.push(`${el.textContent}: ${c.oldValue} -> ${el.className}`);
      }
    }).observe(document.body, {
      subtree: true,
      attributeFilter: ['class'],
      attributeOldValue: true,
    });
  });
const lostRight = (page: Page) =>
  page.evaluate(() => (window as unknown as { lostRight: string[] }).lostRight);

/** The drill is still on the table: `keyed` letters in, the next one waited for. */
const stillKeying = async (page: Page, keyed: number, of: number) =>
  expect(
    await slots(page).count(),
    `the drill ended by itself after ${keyed} of ${of} letters were keyed`,
  ).toBe(of);

const eightLetters = { unlocked: 8, met: [...'KMURESNA'], trials: [1], sending: { drills: 3 } };

test.describe('Keying by a human hand (#1556)', () => {
  test.beforeEach(() => test.setTimeout(90_000));

  test(
    'words keyed right with pauses to think are all read right',
    { tag: '@phone' },
    async ({ page }, info) => {
      // The middle of the list of words still to draw, every time: the same five words.
      await sit(page, eightLetters, 'Key 5 words', [0], 1);
      await watchRightLetters(page);
      const words = (await asked(page)).split(' ');
      expect(words).toHaveLength(5);
      const letters = words.join('').length;
      const key = await hand(page, usual(info));
      // Thought before some letters, inside a word too; 360 ms is the textbook pause.
      const thought = [360, 1200, 360, 900, 1500, 360, 800, 1100];
      let n = 0;
      for (const [w, word] of words.entries()) {
        for (const [l, letter] of [...word].entries()) {
          if (n)
            await page.waitForTimeout(l === 0 && w ? 1000 : (thought[n % thought.length] ?? 0));
          await stillKeying(page, n, letters);
          await key(even(letter, 110));
          n++;
        }
      }

      await expect(result(page)).toBeVisible({ timeout: 15_000 });
      await expect(
        page.getByText(`5 of 5 words · ${letters} of ${letters} letters read right`),
      ).toBeVisible();
      expect(await lostRight(page)).toEqual([]);

      // Once more: a fresh table.
      await page.getByRole('button', { name: 'Key another' }).click();
      await expect(slots(page).first()).toHaveClass(/is-current/);
      await expect(page.locator('.send__char.is-right, .send__char.is-wrong')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Done' })).toBeDisabled();
    },
  );
});
