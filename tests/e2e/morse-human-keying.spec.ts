import type { Page, TestInfo } from '@playwright/test';
import { safari } from './engine.ts';
import { expect, test } from './fixtures.ts';
import { signedIn, type SaveSessionArgs } from './fake-supabase.ts';

// Keying by a person's hand, not a machine's (#1556): pauses to think, uneven dits and dahs,
// a first day that is very slow or very fast. Every time is real, and every list of times is
// fixed. A wait comes out a little long, never short, so the lists keep 20 ms to spare.
// The space bar is the key on a computer, a finger on the brass key on a phone.

const CODE: Record<string, string> = {
  K: '-.-',
  M: '--',
  U: '..-',
  R: '.-.',
  E: '.',
  S: '...',
  N: '-.',
  A: '.-',
  H: '....',
  T: '-',
  O: '---',
  F: '..-.',
  D: '-..',
  I: '..',
  Y: '-.--',
};

/** One letter keyed, in ms: press, gap, press, gap, press. */
type Times = readonly number[];

/** A letter keyed evenly: the gaps inside it one dit, the dahs three. */
const even = (letter: string, dit: number, dah = 3 * dit): Times =>
  [...(CODE[letter] ?? '')].flatMap((e, i) => [...(i ? [dit] : []), e === '-' ? dah : dit]);

/**
 * A whole line keyed evenly in one go, so that nothing but the hand stretches its pauses:
 * `letters` and `words` are the pauses between letters and between words, in ms.
 */
const spaced = (line: string, dit: number, letters: number, words: number): Times =>
  line
    .split(' ')
    .flatMap((word, w) =>
      [...word].flatMap((letter, l) => [
        ...(l ? [letters] : w ? [words] : []),
        ...even(letter, dit),
      ]),
    );

/** The player's hand on the key: each call keys one letter, or one stretch of a line. */
async function hand(page: Page, how: 'space' | 'mouse' | 'touch') {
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
    if (how !== 'space') {
      await pad.scrollIntoViewIfNeeded({ timeout: 2000 });
      const box = await pad.boundingBox();
      if (!box) throw new Error('no key on the screen');
      at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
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
  open: 'sending' | 'lamp' = 'sending',
) {
  await signedIn(page, [], [], state);
  await page.goto(`/signal-tower?open=${open}`);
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
const towerRead = (page: Page) =>
  page.locator('.send__compare div').filter({ hasText: 'The tower read' }).locator('dd');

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
const sixLetters = { unlocked: 6, met: [...'KMURES'], trials: [], sending: { drills: 0 } };

test.describe('Keying by a human hand (#1556)', () => {
  test.beforeEach(() => test.setTimeout(90_000));

  test('words keyed right with pauses to think are all read right', async ({ page }, info) => {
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
        if (n) await page.waitForTimeout(l === 0 && w ? 1000 : (thought[n % thought.length] ?? 0));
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
  });

  test('a beginner’s uneven hand is read right, and the drill waits for the last letter', async ({
    page,
  }, info) => {
    // Places in K M U R E S.
    await sit(page, sixLetters, 'Sit at the key', [5, 1, 0, 2, 3, 4, 5, 1, 0, 3, 2, 5, 4, 0, 1], 6);
    await watchRightLetters(page);
    const text = (await asked(page)).replaceAll(' ', '');
    expect(text).toBe('SMKURESMKRUSEKM');
    // Dits 90 to 170 ms, dahs 270 to 540, gaps inside a letter up to 280.
    const hands: Times[] = [
      [100, 200, 140, 220, 110], // S
      [300, 150, 420], // M
      [330, 280, 150, 130, 500], // K
      [95, 180, 170, 280, 300], // U
      [120, 250, 520, 120, 90], // R
      [150], // E
      [90, 150, 185, 120, 100], // S: the middle dit long
      [270, 220, 540], // M: one dah short, one long
      [450, 100, 90, 280, 280], // K
      [90, 130, 290, 270, 170], // R
      [130, 90, 100, 120, 540], // U
      [170, 280, 120, 100, 95], // S
      [90], // E
      [280, 200, 170, 150, 460], // K
      [540, 280, 280], // M
    ];
    const between = [800, 850, 750, 900, 800, 700, 850];
    const key = await hand(page, usual(info));
    const last = hands.length - 1;
    for (const [i, times] of hands.slice(0, last).entries()) {
      if (i) await page.waitForTimeout(between[i % between.length] ?? 800);
      await stillKeying(page, i, hands.length);
      await key(times);
    }

    // A long look at the last letter before keying it.
    await page.waitForTimeout(3000);
    await stillKeying(page, last, hands.length);
    for (let i = 0; i < last; i++) await expect(slots(page).nth(i)).toHaveClass(/is-right/);
    await expect(slots(page).nth(last)).toHaveClass(/is-current/);
    await expect(result(page)).toHaveCount(0);

    await key(hands[last] ?? []);
    // No Done: the last letter ends the drill.
    await expect(result(page)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/^15 of 15 letters read right/)).toBeVisible();
    expect(await lostRight(page)).toEqual([]);
  });

  for (const { pace, dit, dah, between } of [
    { pace: 'very slow', dit: 230, dah: 690, between: 900 },
    { pace: 'very fast', dit: 60, dah: 170, between: 600 },
  ])
    test(`a new player’s first letters, keyed ${pace}, are read right`, async ({ page }, info) => {
      // Places in K M: the drill asks M K M first.
      await sit(page, null, 'Sit at the key', [1, 0], 2);
      await watchRightLetters(page);
      expect(await asked(page)).toMatch(/^MKM /);
      const key = await hand(page, usual(info));
      for (const [i, letter] of [...'MKM'].entries()) {
        if (i) await page.waitForTimeout(between);
        await key(even(letter, dit, dah));
        // Each is right as soon as it is in, the very first before there is anything to learn from.
        await expect(slots(page).nth(i)).toHaveClass(/is-right/);
      }
      await page.getByRole('button', { name: 'Done' }).click();
      await expect(page.getByText(/^3 of 15 letters read right/)).toBeVisible();
      expect(await lostRight(page)).toEqual([]);
    });

  test('a wrong letter stays wrong, the right ones stay right, and the drill goes on', async ({
    page,
  }, info) => {
    // Places in K M U R E S N A: the drill asks M K A S M.
    await sit(page, eightLetters, 'Sit at the key', [1, 0, 7, 5, 1], 8);
    expect((await asked(page)).replaceAll(' ', '')).toMatch(/^MKASM/);
    const key = await hand(page, usual(info));
    const look = async (classes: RegExp[]) => {
      for (const [i, c] of classes.entries()) await expect(slots(page).nth(i)).toHaveClass(c);
    };
    const right = /is-right/;
    const wrong = /is-wrong/;

    await key(even('M', 120));
    await look([right]);
    await page.waitForTimeout(500);
    await key(even('N', 120)); // asked K: a dah is missing
    await look([right, wrong, /is-current/]);
    await page.waitForTimeout(500);
    await key(even('N', 120)); // asked A: the wrong way round
    await look([right, wrong, wrong, /is-current/]);
    await page.waitForTimeout(500);
    await key(even('H', 120)); // asked S: one dit too many
    await look([right, wrong, wrong, wrong, /is-current/]);
    await page.waitForTimeout(500);
    await key(even('M', 120));
    await look([right, wrong, wrong, wrong, right, /is-current/]);
    await expect(result(page)).toHaveCount(0);

    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByText(/^2 of 15 letters read right/)).toBeVisible();
  });

  test('Start over empties the table, and Done scores an unfinished drill', async ({
    page,
  }, info) => {
    await sit(page, null, 'Sit at the key', [1, 0], 2);
    // The mouse on the brass key here, so a computer's other way in is played too.
    const key = await hand(page, info.project.name === 'phone' ? 'touch' : 'mouse');
    const done = page.getByRole('button', { name: 'Done' });
    await expect(done).toBeDisabled();

    await key(even('K', 120));
    await expect(slots(page).first()).toHaveClass(/is-wrong/);
    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(slots(page).first()).toHaveClass(/is-current/);
    await expect(done).toBeDisabled();

    await key(even('M', 120));
    await page.waitForTimeout(800);
    await key(even('K', 120));
    // At once: no rest for the last letter.
    await done.click();
    await expect(result(page)).toBeVisible();
    await expect(page.getByText(/^2 of 15 letters read right/)).toBeVisible();

    await page.getByRole('button', { name: 'Key another' }).click();
    await expect(slots(page).first()).toHaveClass(/is-current/);
    await expect(done).toBeDisabled();
  });
});

// Where a line is on the screen, pauses never tell its words apart (#1556): the letters keyed
// are shared out over the words asked. The spacing here is close: 4 dits between letters and 6
// between words, each 20 ms off toward the other, so that a slow machine changes nothing.
test.describe('Words keyed close together (#1556)', () => {
  test.beforeEach(() => test.setTimeout(90_000));

  const words = 'ME SEE NAME MAKE SEA'; // the middle of the list of words still to draw

  test('one letter left out costs one word, and the tower’s reading shows which', async ({
    page,
  }, info) => {
    await sit(page, eightLetters, 'Key 5 words', [0], 1);
    expect(await asked(page)).toBe(words);
    const key = await hand(page, usual(info));
    // The E at the end of NAME is missed.
    await key(spaced('ME SEE NAM MAKE SEA', 90, 380, 520));

    await expect(result(page)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.lesson__kicker')).toContainText(
      '4 of 5 words · 15 of 16 letters read right',
    );
    await expect(towerRead(page)).toHaveText('ME SEE NAM MAKE SEA');
  });

  test('words no further apart than letters, and a long stop inside one, cost nothing', async ({
    page,
  }, info) => {
    await sit(page, eightLetters, 'Key 5 words', [0], 1);
    expect(await asked(page)).toBe(words);
    const key = await hand(page, usual(info));
    await key(spaced('ME SEE NA', 90, 360, 360));
    // A stop to think in the middle of NAME.
    await page.waitForTimeout(1500);
    await key(spaced('ME MAKE SEA', 90, 360, 360));

    await expect(result(page)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.lesson__kicker')).toContainText(
      '5 of 5 words · 16 of 16 letters read right',
    );
    await expect(towerRead(page)).toHaveText(words);
  });

  test('the Lamp Signal passes with one wrong letter', async ({ page }, info) => {
    const sent: SaveSessionArgs[] = [];
    page.on('request', (r) => {
      if (r.url().endsWith('/rpc/save_session_on')) sent.push(r.postDataJSON() as SaveSessionArgs);
    });
    // Every character learned, and a saved speed near the one keyed here.
    const keyer = {
      unlocked: 41,
      met: [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'],
      trials: [1, 2, 3, 4, 5],
      ranks: ['listener'],
      sending: { drills: 20, ditMs: 70 },
    };
    // The first of the words still to draw, every time: the ten commonest.
    await sit(page, keyer, 'Work the lamp', [0], 1000, 'lamp');
    expect(await asked(page)).toBe('THE OF AND TO IN IS YOU THAT IT HE');
    const key = await hand(page, usual(info));
    // IS keyed as AS. The dits are well inside the 80 ms that 15 wpm allows.
    await key(spaced('THE OF AND TO IN AS YOU THAT IT HE', 45, 200, 250));

    await expect(page.getByText(/^words read right · \d+ wpm$/)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.lesson__pct')).toHaveText('9 / 10');
    await expect(page.getByRole('heading', { name: 'The lamp speaks for you' })).toBeVisible();
    await expect(towerRead(page)).toHaveText('THE OF AND TO IN AS YOU THAT IT HE');
    await expect(page.getByText('+50 XP')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send it again' })).toBeVisible();
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]?.p_events).toEqual([expect.objectContaining({ kind: 'trial-lamp-signal' })]);

    // The way back: the table remembers the pass.
    await page.getByRole('button', { name: 'Practice sending' }).click();
    await expect(page.getByRole('button', { name: 'The Lamp Signal · passed' })).toBeVisible();
  });
});
