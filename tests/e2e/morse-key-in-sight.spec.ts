import type { Locator, Page, TestInfo } from '@playwright/test';
import characters from '../../content/morse/characters.json' with { type: 'json' };
import { codeFor } from '../../src/subjects/morse/code.ts';
import { MORSE_ROAD, MORSE_ROAD_CHAPTERS, morseSeed } from '../../src/subjects/morse/road.ts';
import { safari } from './engine.ts';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { wireRelay } from './fake-realtime.ts';
import { fakeSession, friendCard, signedIn } from './fake-supabase.ts';
import { messageServer } from './message-server.ts';
import { movableClock, moveClock } from './moved-clock.ts';

// The key is in sight wherever a player keys (#1557, docs/design/morse-key-v0): the key, the
// letter to key now, what the tower read and Done stand on one screen with no scroll, and a long
// text moves along instead of pushing the key down.

const SIZES = [
  [320, 568],
  [375, 548],
  [393, 659],
  [667, 331], // sideways
  [844, 340], // sideways
  [360, 740],
  [390, 844],
] as const;
const CLEAN = Object.fromEntries(SIZES.map(([w, h]) => [`${w}x${h}`, [] as string[]]));

const KOCH = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
const beginner = { unlocked: 6, met: [...'KMURES'], trials: [], sending: { drills: 0, ditMs: 60 } };
const eight = { unlocked: 8, met: [...'KMURESNA'], trials: [1], sending: { drills: 3, ditMs: 60 } };
const listener = {
  unlocked: 41,
  met: [...KOCH],
  trials: [1, 2, 3, 4, 5],
  ranks: ['listener'],
  sending: { drills: 20, ditMs: 60 },
};
const keyer = { ...listener, rankTrials: ['lamp-signal'], ranks: ['listener', 'keyer'] };
const operator = {
  ...keyer,
  rankTrials: ['lamp-signal', 'far-station'],
  ranks: ['listener', 'keyer', 'operator'],
  // A long town: the longest line a contact asks you to key.
  radio: {
    call: 'MI2RK',
    name: 'ADAM',
    qth: 'LLANFAIRPG',
    contacts: 0,
    cleanFast: false,
    log: [],
  },
};
const ghost = {
  ...listener,
  ranks: ['listener', 'keyer', 'operator', 'telegraphist', 'signal-master', 'ghost'],
  rankTrials: ['lamp-signal', 'far-station', 'night-watch'],
  runs: 60,
  prosigns: ['prosign:ar', 'prosign:sk', 'prosign:bt', 'prosign:kn'],
  recognition: { best: 30, rounds: 5, avgMs: {} },
  words: { rounds: 12, best: 10 },
  rush: { runs: 5, best: 20, topWpm: 30 },
  radio: { call: 'W1AW', name: 'ADAM', qth: 'HAIFA', contacts: 10, cleanFast: true },
};
const BASMA = '00000000-0000-0000-0000-0000000000b2';

// What the player looks at while keying.
const key = (page: Page) => page.getByRole('button', { name: /Morse key/ });
const letter = (page: Page) => page.locator('.send__char.is-current');
const tower = (page: Page) => page.locator('.send__desk .send__read');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const done = (page: Page) => button(page, 'Done');
/** The four things of #1557, where there is a line to key. */
const desk = (page: Page) => ({
  key: key(page),
  'letter to key': letter(page),
  'what the tower read': tower(page),
  Done: done(page),
});

/** Which of `parts` isn't whole on the screen as it stands, or has something over it. */
async function hidden(parts: Record<string, Locator>) {
  const found: string[] = [];
  for (const [name, part] of Object.entries(parts)) {
    const n = await part.count();
    if (n !== 1) {
      found.push(`${name}: ${n} on the page`);
      continue;
    }
    const fault = await part.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const span = (a: number, b: number) => `${Math.round(a)} to ${Math.round(b)}`;
      const at = `x ${span(r.left, r.right)}, y ${span(r.top, r.bottom)} on ${innerWidth}x${innerHeight}`;
      if (
        r.top < -0.5 ||
        r.left < -0.5 ||
        r.bottom > innerHeight + 0.5 ||
        r.right > innerWidth + 0.5
      )
        return `off the screen (${at})`;
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      // The middle and just inside each side: a part cut off by its window fails at that side.
      for (const [px, py] of [
        [x, y],
        [x, r.top + 2],
        [x, r.bottom - 2],
        [r.left + 2, y],
        [r.right - 2, y],
      ] as const) {
        const over = document.elementFromPoint(px, py);
        if (!el.contains(over)) return `covered by "${over?.getAttribute('class')}" (${at})`;
      }
      return '';
    });
    if (fault) found.push(`${name}: ${fault}`);
  }
  return found;
}

/** The faults once the screen has had a moment to settle (a resize, or the text gliding). */
async function settled(page: Page, check: () => Promise<string[]>) {
  let found = await check();
  for (let i = 0; i < 6 && found.length; i++) {
    await page.waitForTimeout(200);
    found = await check();
  }
  return found;
}

/** At each phone size, what the player would have to scroll for. */
async function sweep(page: Page, parts: Record<string, Locator>) {
  const all: Record<string, string[]> = {};
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    // The top of the page: what is there before the player does anything.
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    all[`${width}x${height}`] = await settled(page, async () => {
      // A page wider than the phone is zoomed out there, which would pass the checks below.
      const wide = await page.evaluate(() => document.documentElement.scrollWidth);
      return wide > width ? [`the page is ${wide} wide`] : hidden(parts);
    });
  }
  return all;
}

const onPhoneOnly = (info: TestInfo) =>
  test.skip(info.project.name !== 'phone', 'Phone sizes: run once, on the phone');
const small = (page: Page) => page.setViewportSize({ width: SIZES[0][0], height: SIZES[0][1] });

// The ways into the six places.

async function openDrill(page: Page, state: object = beginner, sit = 'Sit at the key') {
  await signedIn(page, [], [], state);
  await page.goto('/signal-tower?open=sending');
  await button(page, sit).click();
  await expect(letter(page)).toBeVisible();
}

const openWords = (page: Page) => openDrill(page, eight, 'Key 5 words');

async function openLamp(page: Page) {
  // The same ten words every time, long ones: LIVE YEAR PLACE KNOW WORK and so on.
  await page.addInitScript(() => (Math.random = () => 0.99));
  await signedIn(page, [], [], listener);
  await page.goto('/signal-tower?open=lamp');
  await button(page, 'Work the lamp').click();
  await expect(letter(page)).toBeVisible();
}

async function openFar(page: Page) {
  await signedIn(page, [], [], keyer);
  await page.goto('/signal-tower?open=far');
  await button(page, 'Tune in').click();
  await page.getByLabel('Their call').fill('K1ABC');
  await button(page, 'Over').click();
  await expect(letter(page)).toBeVisible();
}

async function openRadio(page: Page) {
  await signedIn(page, [], [], operator);
  await page.goto('/signal-tower?open=radio');
  await button(page, 'Answer MARTA').click();
  await page.getByLabel('Their call').fill('QM2RTA');
  await button(page, 'Over').click();
  await expect(letter(page)).toBeVisible();
}

/** One short press, then Done: not what was asked, so it moves a contact on. */
async function garble(page: Page) {
  await page.keyboard.press('Space', { delay: 80 });
  await done(page).click();
}

/** From the first keyed turn on to the report, the long one. */
async function toReport(page: Page) {
  await garble(page);
  await garble(page);
  await page.getByLabel('Signal report (RST)').fill('579');
  await page.getByLabel('Their name').fill('MARTA');
  await page.getByLabel('Their town (QTH)').fill('PORTO');
  await button(page, 'Over').click();
  await expect(page.getByText(/Turn 4 of 8/)).toBeVisible();
  await expect(letter(page)).toBeVisible();
}

async function openNews(page: Page, beforeItArrives?: () => Promise<unknown>) {
  await openRadio(page);
  await toReport(page);
  await garble(page);
  await garble(page);
  await page.getByLabel('Their temperature (°C)').fill('20');
  await beforeItArrives?.();
  await button(page, 'Over').click();
  await expect(button(page, 'Skip: no news today')).toBeVisible();
  await expect(key(page)).toBeVisible();
}

async function openFinale(page: Page) {
  await page.addInitScript(() => (Math.random = () => 0));
  await signedIn(page, [], [], ghost);
  await page.goto('/signal-tower?open=beacon&run=short');
  await button(page, 'Listen').click();
  await page.getByRole('button', { name: 'I have it' }).click({ timeout: 20_000 });
  for (const answer of ['Forty winters', 'The light', 'Whether she is there'])
    await page.getByLabel(answer, { exact: true }).check();
  await button(page, 'Answer it').click();
  await expect(letter(page)).toBeVisible();
}

async function openWire(page: Page, relay = wireRelay()) {
  await relay.connect(page);
  await signedIn(page, [], [], listener, [], {
    fellowship: { friends: [friendCard(BASMA, 'Basma')] },
  });
  await page.goto('/signal-tower?open=wire');
  await button(page, 'Open a line to Basma').click();
  await expect(page.getByRole('status').filter({ hasText: 'Waiting for Basma' })).toBeVisible();
}

const wireParts = (page: Page) => ({
  key: key(page),
  'what the tower read': tower(page),
  'what Basma keys': page.locator('.wire__theirs .send__read'),
  'Hang up': button(page, 'Hang up'),
});

// Keying with exact times.

const DIT = 60;

/**
 * Keys letters on the space bar, each press and release stamped with its planned time, as in
 * forty-winters.spec.ts, so a busy machine can't turn a dit into a dah. Ends with a letter gap.
 */
async function hand(page: Page) {
  const cdp = safari ? null : await page.context().newCDPSession(page);
  const send = async (type: 'keyDown' | 'keyUp', at: number) => {
    const wait = at - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    if (!cdp) return page.keyboard[type === 'keyDown' ? 'down' : 'up']('Space');
    await cdp.send('Input.dispatchKeyEvent', {
      type,
      key: ' ',
      code: 'Space',
      windowsVirtualKeyCode: 32,
      ...(type === 'keyDown' ? { text: ' ' } : {}),
      timestamp: at / 1000,
    });
  };
  return async (letters: string) => {
    let at = Date.now() + 20;
    for (const c of letters) {
      for (const element of codeFor(c) ?? '') {
        await send('keyDown', at);
        at += element === '.' ? DIT : 3 * DIT;
        await send('keyUp', at);
        at += DIT;
      }
      at += 3 * DIT;
    }
    const rest = at - Date.now();
    if (rest > 0) await page.waitForTimeout(rest);
  };
}

/** Notes where the key stands at every press. */
const watchKey = (page: Page) =>
  page.evaluate(() => {
    const at: string[] = [];
    Object.assign(window, { keyAt: at });
    addEventListener(
      'keydown',
      (e) => {
        const r = document.querySelector('[aria-label^="Morse key"]')?.getBoundingClientRect();
        if (e.code === 'Space' && r)
          at.push([r.x, r.y, r.width, r.height].map(Math.round).join(' '));
      },
      true,
    );
  });
/** Every place the key stood in (x y width height): one, if it never moved. */
const keyStood = (page: Page) =>
  page.evaluate(() => [...new Set((window as unknown as { keyAt: string[] }).keyAt)]);

test.describe('The key is in sight (#1557)', () => {
  test.beforeEach(() => test.setTimeout(60_000));

  test('letter drill: on one screen at every size, again after the way back and after Done', async ({
    page,
  }, info) => {
    onPhoneOnly(info);
    await small(page);
    await openDrill(page);
    // Nothing keyed yet: Done is there, shut.
    await expect(done(page)).toBeDisabled();
    expect.soft(await sweep(page, desk(page)), 'first visit').toEqual(CLEAN);

    await small(page);
    await page.getByRole('button', { name: /Tower hall/ }).click();
    await expect(key(page)).toHaveCount(0);
    await page.getByRole('tab', { name: /^Lamp room/ }).click();
    await page.getByRole('button', { name: /Sending/ }).click();
    await button(page, 'Sit at the key').click();
    await expect(letter(page)).toBeVisible();
    expect
      .soft(await settled(page, () => hidden(desk(page))), 'back in from the tower hall')
      .toEqual([]);

    await garble(page);
    await expect(page.getByRole('heading', { name: 'Your fist' })).toBeVisible();
    await page.getByRole('button', { name: 'Key another' }).click();
    await expect(done(page)).toBeDisabled();
    expect.soft(await settled(page, () => hidden(desk(page))), 'the next drill').toEqual([]);
  });

  test('five words: on one screen at every size', async ({ page }, info) => {
    onPhoneOnly(info);
    await small(page);
    await openWords(page);
    expect(await sweep(page, desk(page))).toEqual(CLEAN);
  });

  test('the Lamp Signal: on one screen at every size, and again after a failed try', async ({
    page,
  }, info) => {
    onPhoneOnly(info);
    await small(page);
    await openLamp(page);
    expect.soft(await sweep(page, desk(page)), 'first try').toEqual(CLEAN);

    await small(page);
    await garble(page);
    await expect(page.getByRole('heading', { name: 'The tower needs 9 words' })).toBeVisible();
    await button(page, 'Try again').click();
    await expect(done(page)).toBeDisabled();
    expect.soft(await settled(page, () => hidden(desk(page))), 'try again').toEqual([]);
  });

  test('the Far Station: on one screen at every size, asked once and asked again', async ({
    page,
  }, info) => {
    onPhoneOnly(info);
    await small(page);
    await openFar(page);
    expect.soft(await sweep(page, desk(page)), 'your turn').toEqual(CLEAN);
    await garble(page);
    await expect(page.getByText('AGN?')).toBeVisible();
    expect.soft(await sweep(page, desk(page)), 'after AGN?').toEqual(CLEAN);
  });

  test('the Radio Room: on one screen at every size, short line, second try and long report', async ({
    page,
  }, info) => {
    onPhoneOnly(info);
    await small(page);
    await openRadio(page);
    expect.soft(await sweep(page, desk(page)), 'your turn').toEqual(CLEAN);
    await garble(page);
    await expect(page.getByText('PSE AGN')).toBeVisible();
    expect.soft(await sweep(page, desk(page)), 'the second try').toEqual(CLEAN);
    await small(page);
    await garble(page);
    await page.getByLabel('Signal report (RST)').fill('579');
    await page.getByLabel('Their name').fill('MARTA');
    await page.getByLabel('Their town (QTH)').fill('PORTO');
    await button(page, 'Over').click();
    await expect(page.getByText(/Turn 4 of 8/)).toBeVisible();
    expect.soft(await sweep(page, desk(page)), 'the long report').toEqual(CLEAN);
  });

  for (const [place, open, asks] of [
    ['the Far Station', openFar, 'AGN?'],
    ['the Radio Room', openRadio, 'PSE AGN'],
  ] as const)
    test(`${place}: a long missed line, quoted at the second try, doesn’t push Done off`, async ({
      page,
    }, info) => {
      onPhoneOnly(info);
      test.setTimeout(150_000);
      await small(page);
      await open(page);
      const keyIn = await hand(page);
      // Far more letters than were asked, none of them a way to end the turn: Done does (#1556).
      await keyIn('ET'.repeat(55));
      await done(page).click();
      await expect(page.getByText(asks)).toBeVisible();
      // All of it is still there to be read out; what is seen is cut inside its two quotes.
      // 110 letters were keyed, spaced by the line’s words (#1556). Before any letter gap has
      // been heard, the first few may still be taken for one, by the callsign the line drew.
      const read = await page.locator('.qso__read').textContent();
      expect(read?.replace(/ /g, '').length).toBeGreaterThanOrEqual(107);
      // One “–” may open the reading: the line’s first presses, before the tower knows the pace.
      // (It is there twice, in the cut form and in the whole one.)
      await expect(page.locator('.qso__say')).toHaveText(
        /“–?[A-Z ]+…–?[A-Z ]+”\. Send it once more\./,
      );
      await expect(page.locator('.qso__cut')).toBeVisible();
      await expect(page.locator('.qso__cut')).toHaveText(/^–?[A-Z ]{8,}…$/);
      expect((await page.locator('.qso__read').boundingBox())?.width).toBeLessThanOrEqual(1);
      expect(await sweep(page, desk(page))).toEqual(CLEAN);
    });

  test('your own news: the key, what the tower read, Done and Skip on one screen', async ({
    page,
  }, info) => {
    onPhoneOnly(info);
    await small(page);
    await openNews(page);
    expect(
      await sweep(page, {
        key: key(page),
        'what the tower read': tower(page),
        Done: done(page),
        Skip: button(page, 'Skip: no news today'),
      }),
    ).toEqual(CLEAN);
  });

  test('the finale: on one screen at every size', async ({ page }, info) => {
    onPhoneOnly(info);
    await small(page);
    await openFinale(page);
    expect(await sweep(page, desk(page))).toEqual(CLEAN);
  });

  test('the wire: on one screen at every size, and the key stays when the friend comes on', async ({
    page,
    browser,
  }, info) => {
    onPhoneOnly(info);
    await small(page);
    const relay = wireRelay();
    await openWire(page, relay);
    expect.soft(await sweep(page, wireParts(page)), 'waiting for the friend').toEqual(CLEAN);

    await small(page);
    const before = await key(page).boundingBox();
    const other = await browser.newContext();
    const friend = await other.newPage();
    await relay.connect(friend);
    await signedIn(friend, [], [], listener, [], {
      me: { id: BASMA, name: 'Basma' },
      fellowship: { friends: [friendCard(fakeSession().user.id, 'Adam')] },
    });
    await friend.goto('/signal-tower?open=wire');
    await button(friend, 'Open a line to Adam').click();
    await expect(page.getByText('Basma is on the line.')).toBeVisible({ timeout: 10_000 });
    expect.soft(await key(page).boundingBox(), 'the key when the friend comes on').toEqual(before);
    expect.soft(await sweep(page, wireParts(page)), 'the friend on the line').toEqual(CLEAN);
    await other.close();
  });

  for (const reducedMotion of ['no-preference', 'reduce'] as const)
    test(`ten words move along: the letter stays in sight and the key never moves (motion: ${reducedMotion})`, async ({
      page,
    }, info) => {
      const phone = info.project.name === 'phone';
      if (phone) await small(page);
      await page.emulateMedia({ reducedMotion });
      await openLamp(page);
      const text = ((await page.locator('.send__target').getAttribute('aria-label')) ?? '')
        .replace('Key: ', '')
        .replaceAll(' ', '');
      expect(await settled(page, () => hidden(desk(page))), 'before the first press').toEqual([]);
      await watchKey(page);
      const keyIn = await hand(page);
      const letters = page.locator('.send__char');
      const currentAt = () =>
        letters.evaluateAll((all) => all.findIndex((e) => e.classList.contains('is-current')));
      const lost: string[] = [];
      const keyUpTo = async (from: number, to: number) => {
        for (let i = from; i < to; i++) {
          await keyIn(text[i] ?? '');
          await expect.poll(currentAt, { message: `after letter ${i + 1}` }).toBeGreaterThan(i);
          const now = await settled(page, () =>
            hidden({ key: key(page), 'letter to key': letter(page) }),
          );
          lost.push(...now.map((fault) => `after letter ${i + 1}, ${fault}`));
          if (lost.length) return;
        }
      };
      // Several rows: enough that the first one has to leave.
      const many = phone ? 20 : 30;
      await keyUpTo(0, many);
      expect(lost).toEqual([]);
      expect(await keyStood(page), 'the key, at every press').toHaveLength(1);
      expect(await settled(page, () => hidden(desk(page)))).toEqual([]);
      expect(
        await hidden({ 'first letter': letters.first() }),
        'the first row has made way',
      ).not.toEqual([]);

      // A look ahead with a finger or the wheel; the next letter brings it back.
      const words = await page.locator('.send__target').boundingBox();
      if (!words) throw new Error('no words');
      await page.mouse.move(words.x + words.width / 2, words.y + words.height / 2);
      await page.mouse.wheel(0, 2000);
      await page.waitForTimeout(600);
      await keyUpTo(many, many + 1);
      expect(lost).toEqual([]);
      expect(await keyStood(page), 'the key, after looking ahead').toHaveLength(1);

      if (phone) {
        // The phone turned sideways and back: the letter is still there.
        for (const [width, height] of [SIZES[3], SIZES[0]]) {
          await page.setViewportSize({ width, height });
          expect(await settled(page, () => hidden(desk(page))), `turned to ${width}`).toEqual([]);
        }
      }

      await button(page, 'Start over').click();
      await expect(letters.first()).toHaveClass(/is-current/);
      await expect(done(page)).toBeDisabled();
      expect(await settled(page, () => hidden(desk(page))), 'after Start over').toEqual([]);
    });

  for (const where of ['your own news', 'the wire'])
    test(`a 60-letter reading on ${where} leaves the key where it is, its newest end in sight`, async ({
      page,
    }, info) => {
      onPhoneOnly(info);
      await small(page);
      await (where === 'the wire' ? openWire(page) : openNews(page));
      const mine = page.locator('.send__desk .send__read-text');
      await expect(mine).toHaveText('…');
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await watchKey(page);
      const before = await key(page).boundingBox();
      const keyIn = await hand(page);
      // 59 dits and a dah: the last letter is one of its own.
      await keyIn(`${'E'.repeat(59)}T`);
      await expect(mine).toHaveText(/T$/);
      expect((await mine.innerText()).replace(/\s/g, '').length).toBeGreaterThanOrEqual(55);
      expect.soft(await keyStood(page), 'the key, at every press').toHaveLength(1);
      expect.soft(await key(page).boundingBox(), 'the key after 60 letters').toEqual(before);
      expect.soft(await hidden({ key: key(page), 'what the tower read': tower(page) })).toEqual([]);
      const newest = await mine.evaluate((el) => {
        const text = el.firstChild as Text;
        const range = document.createRange();
        range.setStart(text, text.length - 1);
        range.setEnd(text, text.length);
        const c = range.getBoundingClientRect();
        const box = el.getBoundingClientRect();
        // The letter spacing may hang a few pixels past the box.
        const inBox = c.left >= box.left - 1 && c.right <= box.right + 4;
        const over = document.elementFromPoint((c.left + c.right) / 2, (c.top + c.bottom) / 2);
        return inBox && c.right <= innerWidth && c.bottom <= innerHeight && el.contains(over);
      });
      expect.soft(newest, 'the newest letter is in sight').toBe(true);
    });

  test('a computer and a tall phone show the tops of the next letters: there is more', async ({
    page,
  }) => {
    await openLamp(page);
    for (const [width, height] of [
      [1280, 800],
      [390, 844],
    ] as const) {
      await page.setViewportSize({ width, height });
      // How much of the first box under the window shows; its letter starts some 14 px down.
      const peek = () =>
        page.locator('.send__target').evaluate((box) => {
          const foot = box.getBoundingClientRect().bottom;
          const next = [...box.querySelectorAll('.send__char')]
            .map((el) => el.getBoundingClientRect())
            .find((r) => r.bottom > foot + 0.5);
          return next ? Math.round(foot - next.top) : 0;
        });
      await expect.poll(peek, { message: `${width}x${height}` }).toBeGreaterThanOrEqual(20);
    }
  });

  test('your own news: all that was read can be looked back at, and the newest comes back', async ({
    page,
  }, info) => {
    const phone = info.project.name === 'phone';
    if (phone) await small(page);
    await openNews(page);
    const mine = page.locator('.send__desk .send__read-text');
    const keyIn = await hand(page);
    await keyIn(`T${'E'.repeat(39)}`);
    await expect(mine).toHaveText(/E{30}/);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    const before = await key(page).boundingBox();
    /** Whether the first or the last letter is inside the line's window. */
    const shows = (end: 'first' | 'newest') =>
      mine.evaluate((el, end) => {
        const text = el.firstChild as Text;
        const range = document.createRange();
        range.setStart(text, end === 'first' ? 0 : text.length - 1);
        range.setEnd(text, end === 'first' ? 1 : text.length);
        const c = range.getBoundingClientRect();
        const box = el.getBoundingClientRect();
        return c.left >= box.left - 1 && c.right <= box.right + 4;
      }, end);
    expect(await shows('first'), 'the line is long enough to leave').toBe(false);
    const box = await mine.boundingBox();
    if (!box) throw new Error('no reading');
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];

    if (phone && !safari) {
      // A finger, dragged to the right a few times.
      const cdp = await page.context().newCDPSession(page);
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: number) =>
        cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: at === undefined ? [] : [{ x: at, y }],
        });
      for (let swipe = 0; swipe < 4; swipe++) {
        await touch('touchStart', box.x + 10);
        for (let at = box.x + 30; at < box.x + box.width; at += 20) await touch('touchMove', at);
        await touch('touchEnd');
        await page.waitForTimeout(300);
      }
    } else if (!phone) {
      // A plain mouse wheel, which only turns up and down.
      await page.mouse.move(x, y);
      await page.mouse.wheel(0, -3000);
    }
    if (!(phone && safari)) {
      await expect.poll(() => shows('first'), { message: 'by finger or mouse' }).toBe(true);
      expect(await key(page).boundingBox(), 'the key, after looking back').toEqual(before);
      await keyIn('T');
      await expect.poll(() => shows('newest'), { message: 'the next letter' }).toBe(true);
    }

    // The wheel is left to the page where the line can't use it: a zoom, or past its end.
    const taken = await mine.evaluate((el) => {
      const wheel = (deltaY: number, ctrlKey = false) => {
        const e = new WheelEvent('wheel', { deltaY, ctrlKey, cancelable: true });
        el.dispatchEvent(e);
        return e.defaultPrevented;
      };
      el.scrollLeft = 0;
      const atStart = { back: wheel(-100), zoom: wheel(100, true), on: wheel(100) };
      el.scrollLeft = el.scrollWidth;
      return { ...atStart, past: wheel(100) };
    });
    expect(taken).toEqual({ back: false, zoom: false, on: true, past: false });

    // The keyboard: Tab reaches the line, and the arrows move along it.
    await mine.focus();
    await expect(mine).toBeFocused();
    // The ring is inside the box, so the first letter needs room from its edge.
    const room = await mine.evaluate((el) => {
      el.scrollLeft = 0;
      const range = document.createRange();
      range.setStart(el.firstChild as Text, 0);
      range.setEnd(el.firstChild as Text, 1);
      return range.getBoundingClientRect().left - el.getBoundingClientRect().left;
    });
    expect(room).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowLeft');
    await expect.poll(() => shows('first'), { message: 'by keyboard' }).toBe(true);
    expect(await key(page).boundingBox(), 'the key, after the arrows').toEqual(before);
    await keyIn('E');
    await expect.poll(() => shows('newest'), { message: 'the letter after' }).toBe(true);
  });

  /** The browser's text at `percent` (morse-large-text.spec.ts: the root is 112.5% of it). */
  async function textAt(page: Page, percent: number) {
    await page.addStyleTag({
      content: `:root { font-size: ${(112.5 * percent) / 100}% !important }`,
    });
    await page.evaluate(() => document.fonts.ready);
  }

  for (const [width, height, percent] of [
    [320, 568, 100],
    [320, 568, 130],
    [320, 568, 150],
    [320, 568, 200],
    [360, 740, 130],
    [360, 740, 150],
    [360, 740, 200],
    [393, 659, 150],
    [393, 659, 200],
  ] as const)
    test(`a thumb that slips under the key keeps the line (${width}x${height}, ${percent}% text)`, async ({
      page,
    }, info) => {
      onPhoneOnly(info);
      await page.setViewportSize({ width, height });
      await openDrill(page);
      await textAt(page, percent);
      const mine = page.locator('.send__desk .send__read-text');
      await (
        await hand(page)
      )('EEE');
      // Where the line asks for I or S, the three presses may be read as one (#1556).
      await expect(mine).toHaveText(/[EIS]/);
      const read = await mine.innerText();
      await key(page).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const pad = await key(page).boundingBox();
      if (!pad) throw new Error('no key');
      await page.mouse.click(pad.x + pad.width / 2, pad.y + pad.height + 30);
      await page.waitForTimeout(200);
      expect(await mine.innerText()).toBe(read);
    });

  test('at every width and text size, Hear it is under the key’s middle, and Tab goes as seen', async ({
    page,
  }, info) => {
    onPhoneOnly(info);
    test.setTimeout(150_000);
    await small(page);
    await openDrill(page);
    const faults: string[] = [];
    const rows = new Set<boolean>();
    for (const percent of [100, 115, 130, 150, 175, 200]) {
      await textAt(page, percent);
      for (let width = 320; width <= 640; width += 8) {
        await page.setViewportSize({ width, height: 740 });
        const seen = await page.evaluate(async () => {
          // Two frames: the row is measured after the resize.
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          const pad = (document.querySelector('.send__key') as Element).getBoundingClientRect();
          const all = [...document.querySelectorAll('.send__desk .lesson__actions button')].map(
            (b) => ({ name: b.textContent, r: b.getBoundingClientRect() }),
          );
          const [x, y] = [pad.left + pad.width / 2, pad.bottom + 30];
          return {
            dom: all.map((b) => b.name).join(),
            eye: [...all]
              .sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left)
              .map((b) => b.name)
              .join(),
            under: all.find(
              (b) => b.r.left <= x && x <= b.r.right && b.r.top <= y && y <= b.r.bottom,
            )?.name,
            firstRow: all.filter((b) => b.r.top === Math.min(...all.map((o) => o.r.top))).length,
            wide: document.documentElement.scrollWidth > innerWidth,
          };
        });
        const stacked = seen.firstRow < 3;
        rows.add(stacked);
        const order = stacked ? 'Hear it,Start over,Done' : 'Start over,Hear it,Done';
        if (
          seen.dom !== order ||
          seen.eye !== order ||
          seen.under === 'Start over' ||
          (stacked && seen.firstRow !== 1) ||
          seen.wide
        )
          faults.push(`${width} at ${percent}%: ${JSON.stringify(seen)}`);
      }
    }
    expect(faults).toEqual([]);
    expect(rows.size, 'both one row and two were seen').toBe(2);
  });

  test('sideways on a narrow phone, what the tower reads keeps its whole name', async ({
    page,
  }, info) => {
    onPhoneOnly(info);
    await page.setViewportSize({ width: 568, height: 320 });
    await openDrill(page);
    const label = page.locator('.send__desk .send__read-label');
    expect(await label.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  });

  /** A finished trial played again from the journey (again-morse.spec.ts), at its first card. */
  async function replay(page: Page, id: 'lamp-signal' | 'far-station') {
    await signedIn(page, [], [], {
      ...(morseSeed(MORSE_ROAD.length) as object),
      met: characters.items.map((i) => i.data.char),
      sending: { drills: 20, ditMs: 60, fastest: 40 },
    });
    await page.goto('/signal-tower');
    await page.getByRole('button', { name: /^Chapter \d+: / }).click();
    await pastDoubleTap(page);
    await page.getByRole('button', { name: /·\s*your journey$/ }).click();
    const step = MORSE_ROAD.find((s) => s.id === id);
    if (!step) throw new Error(`no step ${id}`);
    const title = MORSE_ROAD_CHAPTERS[step.chapter - 1]?.title ?? '';
    const row = button(page, `Chapter ${step.chapter}: ${title}`);
    await pastDoubleTap(page);
    if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click();
    await pastDoubleTap(page);
    await button(page, `Play again: ${step.title}`).click();
  }
  const line = (page: Page) => page.locator('.playing-again');
  const LINE = 'Playing again: your road stays where it is.';
  /** The line is there to be seen, not only to be read out. */
  async function seen(page: Page, when: string) {
    await expect(line(page), when).toHaveText(LINE);
    expect((await line(page).boundingBox())?.height, when).toBeGreaterThan(10);
  }
  /** At each size: what is out of sight, and whether the line lies over another sentence. */
  async function replaySweep(page: Page) {
    const all: Record<string, string[]> = {};
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      all[`${width}x${height}`] = await settled(page, async () => {
        const over = await page.evaluate(() => {
          const a = document.querySelector('.playing-again')?.getBoundingClientRect();
          // Clipped to nothing, it is over nothing.
          if (!a || a.height <= 2) return [];
          return ['.back', '.qso__progress', '.qso__say', '.send__desk'].filter((q) => {
            const b = document.querySelector(q)?.getBoundingClientRect();
            return (
              b &&
              b.height > 2 &&
              a.left < b.right - 1 &&
              b.left < a.right - 1 &&
              a.top < b.bottom - 1 &&
              b.top < a.bottom - 1
            );
          });
        });
        // A short screen: the line takes no room from the key, like the turn counter.
        const tall = await line(page).boundingBox();
        return [
          ...(await hidden(desk(page))),
          ...over.map((q) => `the line lies over ${q}`),
          ...(height <= 620 && (tall?.height ?? 0) > 2 ? ['the line takes room'] : []),
        ];
      });
    }
    return all;
  }

  test('the Lamp Signal played again: the desk on one screen, the line before and after', async ({
    page,
  }, info) => {
    onPhoneOnly(info);
    await small(page);
    await replay(page, 'lamp-signal');
    await expect(button(page, 'Work the lamp')).toBeVisible();
    await seen(page, 'the intro');
    await pastDoubleTap(page);
    await button(page, 'Work the lamp').click();
    await expect(letter(page)).toBeVisible();
    await expect(line(page)).toHaveText(LINE);
    expect(await replaySweep(page)).toEqual(CLEAN);
    // Larger text on a tall phone: the line goes there too, like the turn counter.
    await page.setViewportSize({ width: 320, height: 740 });
    const large = await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await expect.poll(async () => (await line(page).boundingBox())?.height).toBeLessThanOrEqual(2);
    await large.evaluate((el) => el.parentNode?.removeChild(el));
    await small(page);
    await garble(page);
    await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible();
    await seen(page, 'the result');
  });

  test('the Far Station played again: the desk on one screen, the line before and after', async ({
    page,
  }, info) => {
    onPhoneOnly(info);
    await small(page);
    await replay(page, 'far-station');
    await seen(page, 'the intro');
    await pastDoubleTap(page);
    await page
      .getByRole('main')
      .getByRole('button')
      .filter({ hasNotText: /^←/ })
      // The message icon stands on every screen (#1555).
      .and(page.locator(':not(.message-icon)'))
      .first()
      .click();
    await expect(page.getByLabel('Their call')).toBeVisible();
    await seen(page, 'listening');
    await page.getByLabel('Their call').fill('K1ABC');
    await button(page, 'Over').click();
    await expect(letter(page)).toBeVisible();
    await expect(line(page)).toHaveText(LINE);
    expect.soft(await replaySweep(page), 'your turn').toEqual(CLEAN);
    await garble(page);
    await expect(page.getByText('AGN?')).toBeVisible();
    expect.soft(await replaySweep(page), 'after AGN?').toEqual(CLEAN);
    await small(page);
    await garble(page);
    await page.getByLabel('Signal report (RST)').fill('579');
    await page.getByLabel('Their name').fill('X');
    await page.getByLabel('Their town (QTH)').fill('X');
    await seen(page, 'listening again');
    await button(page, 'Over').click();
    await expect(letter(page)).toBeVisible();
    expect.soft(await replaySweep(page), 'your thanks').toEqual(CLEAN);
    await garble(page);
    await garble(page);
    await page.getByRole('radio', { name: 'AR' }).check();
    await button(page, 'Over').click();
    await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible();
    await seen(page, 'the result');
  });

  // 200% text on the smallest phone (morse-large-text.spec.ts).
  for (const [place, open, fits] of [
    ['the letter drill', openDrill, true],
    ['five words', openWords, true],
    ['the Lamp Signal', openLamp, true],
    ['the Far Station', openFar, false],
    ['the Radio Room', openRadio, false],
    ['the finale', openFinale, false],
  ] as const)
    test(`200% text, ${place}: the key, the letter, the reading and Done on one screen`, async ({
      page,
    }, info) => {
      onPhoneOnly(info);
      await small(page);
      await open(page);
      await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      // Where the sentence above and the desk don't both fit, the player scrolls past it.
      if (!fits)
        await letter(page).evaluate((el) =>
          scrollTo({ top: el.getBoundingClientRect().top + scrollY - 8, behavior: 'instant' }),
        );
      // Done too. The two places where it doesn’t fit aren’t these: the second try (a sentence
      // and a quote above the desk) and your own news, where Done may be under the edge.
      expect(await settled(page, () => hidden(desk(page)))).toEqual([]);
    });

  for (const [place, open] of [
    ['your own news', openNews],
    ['the wire', openWire],
  ] as const)
    test(`200% text, ${place}: the key and what the tower read are on the screen together`, async ({
      page,
    }, info) => {
      onPhoneOnly(info);
      await small(page);
      await open(page);
      await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
      await page.evaluate(() => document.fonts.ready);
      await tower(page).evaluate((el) =>
        scrollTo({ top: el.getBoundingClientRect().top + scrollY - 8, behavior: 'instant' }),
      );
      expect(
        await settled(page, () => hidden({ key: key(page), 'what the tower read': tower(page) })),
      ).toEqual([]);
      // Each line's name is whole beside its letters, and in no capitals (they take more room).
      const labels = await page.locator('.send__read-label').evaluateAll((all) =>
        all.map((el) => ({
          cut: el.scrollWidth > el.clientWidth,
          capitals: getComputedStyle(el).textTransform === 'uppercase',
        })),
      );
      expect(labels).toEqual(labels.map(() => ({ cut: false, capitals: false })));
    });

  test('buttons are thumb-sized, Start over is first, and Done stands clear of the key', async ({
    page,
  }, info) => {
    onPhoneOnly(info);
    await small(page);
    await openDrill(page);
    const names = ['Start over', 'Hear it', 'Done'];
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      const size = `${width}x${height}`;
      const boxes = [];
      for (const part of [...names.map((name) => button(page, name)), key(page)]) {
        const box = await part.boundingBox();
        if (!box) throw new Error(`a button is missing at ${size}`);
        boxes.push(box);
      }
      for (const [i, box] of boxes.entries())
        expect
          .soft(Math.min(box.width, box.height), `${names[i] ?? 'the key'} at ${size}`)
          .toBeGreaterThanOrEqual(43.5);
      const [first, second, last, pad] = boxes;
      if (!first || !second || !last || !pad) throw new Error('four boxes');
      expect.soft(first.x < second.x && second.x < last.x, `their order at ${size}`).toBe(true);
      const apart = Math.max(
        pad.x - (last.x + last.width),
        last.x - (pad.x + pad.width),
        pad.y - (last.y + last.height),
        last.y - (pad.y + pad.height),
      );
      expect.soft(apart, `Done from the key at ${size}`).toBeGreaterThanOrEqual(15.5);
    }
  });

  for (const [width, height] of [SIZES[1], SIZES[4]])
    test(`a save that fails while you key doesn’t push the key (${width}x${height})`, async ({
      page,
    }, info) => {
      onPhoneOnly(info);
      await page.setViewportSize({ width, height });
      await openDrill(page);
      // The save of the drill is slow, and then fails: the next drill is on the table by then.
      let fail: () => Promise<void> = () => Promise.resolve();
      await page.route('**/rest/v1/rpc/save_session_on', (route) => {
        fail = () => route.fulfill({ status: 500, json: { message: 'down' } });
      });
      await garble(page);
      await page.getByRole('button', { name: 'Key another' }).click();
      await expect(letter(page)).toBeVisible();
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      const startOver = page.getByRole('button', { name: 'Start over' });
      const stand = async () => ({
        key: await key(page).boundingBox(),
        startOver: (await startOver.boundingBox())?.y,
      });
      const fresh = await stand();
      await key(page).click();
      await expect(done(page)).toBeEnabled();
      const before = await stand();
      expect.soft(before, 'the first press itself moves nothing').toEqual(fresh);
      await expect(page.getByRole('alert')).toHaveCount(0);
      await fail();
      const alert = page.getByRole('alert');
      await expect(alert).toContainText('Not saved yet.');
      const after = await stand();
      expect.soft(after, 'the key and Start over, before and after the alert').toEqual(before);
      // Upright, Start over stays under where the thumb was.
      if (height > width)
        expect
          .soft(after.startOver)
          .toBeGreaterThanOrEqual((before.key?.y ?? 0) + (before.key?.height ?? 0));
      await key(page).click();
      expect.soft(await stand(), 'after a second press').toEqual(before);
      expect.soft(await settled(page, () => hidden(desk(page)))).toEqual([]);
      // It gets through while you key: pressed without scrolling to it.
      await page.unroute('**/rest/v1/rpc/save_session_on');
      await page.getByRole('button', { name: 'Try again' }).dispatchEvent('click');
      await expect(page.getByText('It’s saved now.')).toBeVisible();
      expect.soft(await stand(), 'once it is saved').toEqual(before);
      // Another size lets go of the height: the key fits the new screen.
      await page.setViewportSize({ width, height: height + 200 });
      await expect.poll(async () => (await stand()).key?.height).not.toBe(before.key?.height);
    });
});

// ---- The message form over a desk (#1574): time stands still for a lesson, not for the wire ----

const messageIcon = (page: Page) => page.locator('.message-icon');
const messageForm = (page: Page) =>
  page.getByRole('dialog', { name: 'Report a problem or send an idea' });

async function openMessage(page: Page) {
  await messageIcon(page).click();
  await expect(messageForm(page)).toBeVisible();
}
async function closeMessage(page: Page) {
  await messageForm(page).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(messageForm(page)).toHaveCount(0);
}

/** A slow hand's dit, so that a player can reach the form and back within a letter's gap. */
const SLOW = 280;

/** Presses the elements of a code (part of a letter, maybe) on the brass key or the space bar. */
async function tap(page: Page, code: string, by: 'the brass key' | 'the space bar') {
  const pad = await key(page).boundingBox();
  if (!pad) throw new Error('no key');
  for (const [i, element] of [...code].entries()) {
    if (i) await page.waitForTimeout(SLOW);
    const ms = element === '.' ? SLOW : 3 * SLOW;
    if (by === 'the space bar') {
      await page.keyboard.press('Space', { delay: ms });
      continue;
    }
    await page.mouse.move(pad.x + pad.width / 2, pad.y + pad.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(ms);
    await page.mouse.up();
  }
}

/** The first letter of the line to key, K on your own words: something of two presses or more. */
async function twoPresses(page: Page) {
  const line = page.locator('.send__target');
  const asked = (await line.count()) ? await line.getAttribute('aria-label') : 'Key: K';
  const letter = asked?.replace('Key: ', '')[0] ?? '';
  const code = codeFor(letter) ?? '';
  expect(code.length, `“${letter}” has two presses`).toBeGreaterThan(1);
  return { letter, code };
}

const kmOnly = { unlocked: 2, met: ['K', 'M'], sending: { drills: 0, ditMs: 60 } };

const DESKS = [
  ['the sending drill', (page: Page) => openDrill(page, kmOnly), 'the brass key'],
  ['the sending drill', (page: Page) => openDrill(page, kmOnly), 'the space bar'],
  ['the Far Station', openFar, 'the brass key'],
  ['the Radio Room', openRadio, 'the brass key'],
  ['your own news', openNews, 'the brass key'],
  ['Forty Winters', openFinale, 'the brass key'],
] as const;

test.describe('A letter half keyed is there after the message form (#1574)', () => {
  for (const [place, open, by] of DESKS)
    test(`${place}: minutes under the form end no letter keyed on ${by}`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile && by === 'the space bar', 'a computer');
      test.setTimeout(90_000);
      await movableClock(page);
      // The same call every time: one that began with E or T would have no letter to cut in two.
      if (place === 'the Far Station' || place === 'the Radio Room')
        await page.addInitScript(() => {
          let n = 0;
          Math.random = () => (n = (n + 0.618) % 1);
        });
      await messageServer(page);
      await open(page);
      // Past the double tap a screen just opened takes no press in.
      await pastDoubleTap(page);
      const mine = page.locator('.send__desk .send__read-text');
      await expect(mine).toHaveText('…');
      const { letter: asked, code } = await twoPresses(page);
      await key(page).scrollIntoViewIfNeeded();
      await tap(page, code.slice(0, -1), by);
      await openMessage(page);
      await moveClock(page, 600_000);
      await closeMessage(page);
      await tap(page, code.slice(-1), by);
      await expect(messageForm(page)).toHaveCount(0);
      // One letter, and the one asked: not the start of it read as another, and the rest as one more.
      await expect(mine).toHaveText(asked);
    });
});

test.describe('The wire is live under the message form (#1574)', () => {
  /** The audio contexts that made a tone (the desk’s own, and the friend’s key on it). */
  const listenForTones = (page: Page) =>
    page.addInitScript(() => {
      const made: BaseAudioContext[] = [];
      Object.assign(window, { madeTones: made });
      const make = BaseAudioContext.prototype.createOscillator;
      BaseAudioContext.prototype.createOscillator = function () {
        made.push(this);
        return make.call(this);
      };
    });
  const tones = (page: Page) =>
    page.evaluate(() => {
      const made = (window as unknown as { madeTones: BaseAudioContext[] }).madeTones;
      return { made: made.length, sounding: made.filter((c) => c.state === 'running').length };
    });

  test('the friend’s keying is heard and read with the form open', async ({ page, browser }) => {
    test.setTimeout(60_000);
    const relay = wireRelay();
    await listenForTones(page);
    await messageServer(page);
    await openWire(page, relay);
    const other = await browser.newContext();
    const friend = await other.newPage();
    await relay.connect(friend);
    await signedIn(friend, [], [], listener, [], {
      me: { id: BASMA, name: 'Basma' },
      fellowship: { friends: [friendCard(fakeSession().user.id, 'Adam')] },
    });
    await friend.goto('/signal-tower?open=wire');
    await button(friend, 'Open a line to Adam').click();
    await expect(page.getByText('Basma is on the line.')).toBeVisible({ timeout: 10_000 });
    const heard = page.getByTestId('wire-heard');
    const basmaKeys = async () => {
      await friend.keyboard.press('Space', { delay: 80 });
    };
    // Once before the form, so that the friend’s tone is there to be silenced.
    await basmaKeys();
    await expect(heard).toHaveText('E');

    await openMessage(page);
    await page.waitForTimeout(800);
    await basmaKeys();
    await expect(heard).toHaveText(/^E ?E$/);
    const { made, sounding } = await tones(page);
    // The wire’s two: yours, made as the line opens, and the friend’s.
    expect(made).toBe(2);
    expect(sounding, 'tones that can be heard').toBe(2);

    await closeMessage(page);
    await expect(heard).toHaveText(/^E ?E$/);
    // Those two still: “Close” clicks, as buttons do, with a tone of the city’s own.
    const still = await page.evaluate(() => {
      const made = (window as unknown as { madeTones: BaseAudioContext[] }).madeTones;
      return made.slice(0, 2).map((c) => c.state);
    });
    expect(still).toEqual(['running', 'running']);
    await other.close();
  });

  test('your own line and strip on the wire keep to the real clock', async ({ page }) => {
    const relay = wireRelay();
    await movableClock(page);
    await messageServer(page);
    await openWire(page, relay);
    const mine = page.locator('.send__desk .send__read-text');
    const bars = page.locator('.send__desk .send__strip rect');
    await page.keyboard.press('Space', { delay: 80 });
    await expect(mine).toHaveText('E');
    await expect(bars).toHaveCount(1);
    await openMessage(page);
    await moveClock(page, 20_000);
    // Twenty seconds ago is off a strip of eight.
    await expect(bars).toHaveCount(0);
    await closeMessage(page);
    await pastDoubleTap(page);
    await page.keyboard.press('Space', { delay: 80 });
    // Two letters, twenty seconds apart: not two dots of one.
    await expect(mine).toHaveText(/^E ?E$/);
    // And what went to the friend says so too.
    const sentAt = relay.sent
      .filter((m) => m.event === 'key')
      .map((m) => (m.payload as { t: number }).t);
    expect((sentAt.at(-1) ?? 0) - (sentAt[0] ?? 0)).toBeGreaterThan(20_000);
  });
});

// ---- A slip of the thumb where there is no Hear it (#1598) ----

test.describe('A slip under the key loses nothing (#1598)', () => {
  test.beforeEach(() => test.setTimeout(60_000));

  // Whatever makes the room must not push them down: today they fit with text this much larger.
  test('your own news, 130% text: the key, what was read and Done stay on the first screen', async ({
    page,
  }, info) => {
    onPhoneOnly(info);
    await small(page);
    await openNews(page);
    await page.addStyleTag({ content: ':root { font-size: 146.25% !important }' });
    await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of SIZES.slice(0, 3)) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      const parts = { key: key(page), 'what the tower read': tower(page), Done: done(page) };
      expect(await settled(page, () => hidden(parts)), `${width}x${height}`).toEqual([]);
    }
  });

  // With larger text still, Done is where it was before the buttons went to the ends: whole on
  // the first screen, or, where the text is too large for that, with its word there to be read.
  for (const [width, height, percent, fits] of [
    [320, 568, 150, 'whole'],
    [320, 568, 175, 'whole'],
    [375, 548, 200, 'whole'],
    [320, 568, 200, 'word'],
    [393, 659, 200, 'word'],
  ] as const)
    test(`your own news (${width}x${height}, ${percent}% text): Done as the screen arrives`, async ({
      page,
    }, info) => {
      onPhoneOnly(info);
      await openNews(page, async () => {
        await page.setViewportSize({ width, height });
        await page.addStyleTag({
          content: `:root { font-size: ${(112.5 * percent) / 100}% !important }`,
        });
        await page.evaluate(() => document.fonts.ready);
      });
      const faults = () =>
        fits === 'whole'
          ? hidden({ Done: done(page) })
          : done(page).evaluate((el) => {
              const word = document.createRange();
              word.selectNodeContents(el);
              const { top, height } = word.getBoundingClientRect();
              // Enough of the letters to read them: the box has room under them for tails.
              const read = top + height * 0.4;
              return read > innerHeight ? [`the word is cut at ${read} of ${innerHeight}`] : [];
            });
      expect(await settled(page, faults)).toEqual([]);
    });

  // Chosen (#1675): at 200% the sentence, which is read before keying, and the desk don’t share a
  // screen, so the player scrolls; from there Done is whole, with the key and what was read.
  for (const [width, height] of [
    [320, 568],
    [393, 659],
  ] as const)
    test(`your own news (${width}x${height}, 200% text): one scroll shows Done whole`, async ({
      page,
    }, info) => {
      onPhoneOnly(info);
      await page.setViewportSize({ width, height });
      await openNews(page);
      await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
      await page.evaluate(() => document.fonts.ready);
      await done(page).evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
      const parts = { key: key(page), 'what the tower read': tower(page), Done: done(page) };
      expect(await settled(page, () => hidden(parts))).toEqual([]);
    });

  for (const [place, open, still] of [
    ['your own news', openNews, 'Skip: no news today'],
    ['the wire', openWire, 'Hang up'],
  ] as const)
    for (const [width, height] of SIZES.slice(0, 3))
      for (const percent of [100, 200])
        test(`${place} (${width}x${height}, ${percent}% text)`, async ({ page }, info) => {
          onPhoneOnly(info);
          await page.setViewportSize({ width, height });
          await open(page);
          await page.addStyleTag({
            content: `:root { font-size: ${(112.5 * percent) / 100}% !important }`,
          });
          await page.evaluate(() => document.fonts.ready);
          const mine = page.locator('.send__desk .send__read-text');
          await (
            await hand(page)
          )('EEE');
          await expect(mine).toHaveText(/E/);
          await page.waitForTimeout(800);
          const read = await mine.innerText();
          await key(page).evaluate((el) =>
            el.scrollIntoView({ block: 'center', behavior: 'instant' }),
          );
          const pad = await key(page).boundingBox();
          if (!pad) throw new Error('no key');
          const [x, y] = [pad.x + pad.width / 2, pad.y + pad.height + 30];
          expect(y, 'the slip is on the screen').toBeLessThan(height);
          await page.mouse.click(x, y);
          await page.waitForTimeout(300);
          // Still on the same screen (nothing sent, nothing hung up), with the same line.
          await expect(button(page, still)).toBeVisible();
          await expect(mine).toHaveText(read, { useInnerText: true });
        });

  // A phone gives a tap near a button to that button, which a mouse click never shows.
  for (const [place, open, still, width, height, percent] of [
    ['your own news', openNews, 'Skip: no news today', 320, 568, 150],
    ['your own news', openNews, 'Skip: no news today', 320, 568, 200],
    ['your own news', openNews, 'Skip: no news today', 393, 659, 200],
    ['the wire', openWire, 'Hang up', 320, 568, 200],
  ] as const)
    test(`${place}, a finger (${width}x${height}, ${percent}% text)`, async ({ page }, info) => {
      onPhoneOnly(info);
      await page.setViewportSize({ width, height });
      await open(page);
      await page.addStyleTag({
        content: `:root { font-size: ${(112.5 * percent) / 100}% !important }`,
      });
      await page.evaluate(() => document.fonts.ready);
      const mine = page.locator('.send__desk .send__read-text');
      await (
        await hand(page)
      )('EEE');
      await expect(mine).toHaveText(/E/);
      await page.waitForTimeout(800);
      const read = await mine.innerText();
      for (const aside of [0, -10, 10]) {
        await key(page).evaluate((el) =>
          el.scrollIntoView({ block: 'center', behavior: 'instant' }),
        );
        const pad = await key(page).boundingBox();
        if (!pad) throw new Error('no key');
        const [x, y] = [pad.x + pad.width / 2 + aside, pad.y + pad.height + 30];
        expect(y, 'the tap is on the screen').toBeLessThan(height);
        await page.touchscreen.tap(x, y);
        await page.waitForTimeout(300);
        await expect(button(page, still), `${aside} px aside`).toBeVisible();
        await expect(mine, `${aside} px aside`).toHaveText(read, { useInnerText: true });
      }
    });
});
