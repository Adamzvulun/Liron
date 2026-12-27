import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, fadesDone, lineEndsSoon, pastDoubleTap, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, listenForMorse, morseRuns, signedIn } from './fake-supabase.ts';
import characters from '../../content/morse/characters.json' with { type: 'json' };
import { codeFor, sendable } from '../../src/subjects/morse/code.ts';
import { RAMP_SECONDS } from '../../src/subjects/morse/player.ts';
import { NAMES, TOWNS } from '../../src/subjects/morse/qso/farStation.ts';
import { MORSE_ROAD, MORSE_ROAD_CHAPTERS, morseSeed } from '../../src/subjects/morse/road.ts';

// Playing a finished lesson or trial again in the Signal Tower (#1534): each kind opens from the
// journey, ends with the two ways on, and leaves the saved progress as it was. What core does for
// any replay (double taps, history entries) is replay.spec.ts's.

const BY_CODE = new Map(characters.items.map((i) => [i.data.code, i.data.char]));
const ALL = characters.items.map((i) => i.data.char);

/**
 * Standing at Lamp L (step 14), one good run behind it: a run that counted would light T's
 * successor, and a trial that counted would light a lamp for free. The player plays at 22 wpm.
 */
const ON_THE_STAIR = {
  ...(morseSeed(13) as object),
  met: [...'KMURESNAPT'],
  recent: [1],
  lastRunAt: new Date().toISOString(),
  charWpm: 22,
  rungs: [22],
};
/** The whole road walked, for the trials late on it. */
const WALKED = {
  ...(morseSeed(MORSE_ROAD.length) as object),
  met: ALL,
  sending: { drills: 20, ditMs: 75, fastest: 40 },
};

const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Every write the fake backend is sent. Reads are left out by name, so a new write shows up. */
function writes(page: Page) {
  const reads =
    /^(today_status|todays_contracts|market_today|can_invite|is_content_licensee|admin_listed|fellowship(_[a-z]+)?|my_[a-z_]+|home_of)$/;
  const sent: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(FAKE_SUPABASE_URL) || ['GET', 'HEAD', 'OPTIONS'].includes(r.method()))
      return;
    const path = new URL(r.url()).pathname;
    const rpc = path.replace('/rest/v1/rpc/', '');
    // Signing in: the session and the device's time zone.
    if (reads.test(rpc) || rpc === 'set_time_zone' || path === '/auth/v1/token') return;
    if (path.startsWith('/storage/v1/object/sign/')) return;
    const a = (r.postDataJSON() ?? {}) as { p_xp?: number; p_minutes?: number };
    const minutesOnly = rpc === 'record_progress' && a.p_xp === 0 && (a.p_minutes ?? 0) > 0;
    sent.push(minutesOnly ? 'minutes' : `${rpc} ${r.postData() ?? ''}`);
  });
  return sent;
}

/** The saved state as the database holds it, not as the app reads it. */
const savedState = (page: Page) =>
  page.evaluate(
    async (url) => ((await (await fetch(url)).json()) as { state: unknown }[])[0]?.state,
    `${FAKE_SUPABASE_URL}/rest/v1/subject_progress?select=state&subject_id=eq.morse`,
  );

// ---- playing each kind -------------------------------------------------------------------------

/** Presses the card’s own first button: what begins it. */
async function begin(page: Page) {
  await pastDoubleTap(page);
  await main(page)
    .getByRole('button')
    .filter({ hasNotText: /^←/ })
    // The message icon stands on every screen (#1555).
    .and(page.locator(':not(.message-icon)'))
    .first()
    .click();
}

/** What has played so far, each stretch as its characters (“+” for a prosign with no letter). */
const played = async (page: Page, wpm: number) =>
  (await morseRuns(page, 1.2 / wpm)).map((run) => run.map((c) => BY_CODE.get(c) ?? '+'));

/** Begins a copy run and checks what it plays; returns the characters. */
async function hearRun(page: Page, letters: string) {
  const before = (await played(page, 22)).length;
  await begin(page);
  await expect(page.locator('.lesson__pad .lesson__key')).toHaveText([...letters]);
  await expect.poll(async () => (await played(page, 22)).length).toBeGreaterThan(before);
  const run = (await played(page, 22)).at(-1) ?? [];
  expect([...new Set(run)].sort(), 'the letters of that day, no more').toEqual([...letters].sort());
  // At the speed the player has now: the shortest tone is one dit.
  const dit = await page.evaluate(() => {
    const keys = (window as unknown as { __keys: { ups: number[]; downs: number[] }[] }).__keys;
    const last = keys.filter((k) => k.ups.length >= 5).at(-1);
    return Math.min(...(last?.ups ?? []).map((up, i) => (last?.downs[i] ?? 0) - up));
  });
  expect(dit + RAMP_SECONDS).toBeCloseTo(1.2 / 22, 3);
  return run;
}

const type = (page: Page, keys: string[]) =>
  page.evaluate((keys) => {
    for (const key of keys)
      window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  }, keys);

/**
 * Keys `text` with the space bar at 16 wpm. Each event carries its own time, so nothing waits on
 * the clock and a slow machine keys no worse.
 */
async function keyIn(page: Page, text: string, wordGap = 525) {
  const words = text.split(' ').map((w) => sendable(w).map((c) => codeFor(c) ?? ''));
  await page.evaluate(
    ({ words, wordGap }) => {
      const dit = 75;
      const events: [string, number][] = [];
      let t = 0;
      words.forEach((word, w) => {
        if (w) t += wordGap - 3 * dit;
        for (const code of word) {
          for (const s of code) {
            events.push(['keydown', t]);
            t += s === '-' ? 3 * dit : dit;
            events.push(['keyup', t]);
            t += dit;
          }
          t += 2 * dit;
        }
      });
      const start = performance.now() - t - 10 * dit;
      for (const [name, at] of events) {
        const e = new KeyboardEvent(name, { code: 'Space', key: ' ', bubbles: true });
        Object.defineProperty(e, 'timeStamp', { value: start + at });
        window.dispatchEvent(e);
      }
    },
    { words, wordGap },
  );
}

const toKey = async (page: Page) =>
  ((await page.getByLabel(/^Key: /).getAttribute('aria-label')) ?? '').replace('Key: ', '');

/** The Night Watch, word by word; `Math.random` is 0, so the words are known. */
const WATCH = 'THE OF AND TO IN IS YOU THAT IT HE WAS FOR ON ARE AS WITH HIS THEY AT BE'.split(' ');
async function watch(page: Page, words: number, typed: (word: string) => string) {
  for (let i = 0; i < words; i++) {
    await expect(page.getByText(`Word ${i + 1} of 20 · type what you heard`)).toBeVisible();
    await page.keyboard.type(typed(WATCH[i] ?? ''));
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
  }
}

const turn = (page: Page, n: number) => expect(page.getByText(`Turn ${n} of 5`)).toBeVisible();
/** The far station’s latest sending that says `marker`, its characters run together. */
async function heard(page: Page, marker: RegExp) {
  let found = '';
  await expect
    .poll(async () => {
      found = (await played(page, 20)).map((r) => r.join('')).findLast((s) => marker.test(s)) ?? '';
      return found;
    })
    .not.toBe('');
  return found;
}
/** The whole contact, copied and keyed right, or all wrong. */
async function contact(page: Page, right: boolean) {
  const over = button(page, 'Over');
  const fill = (label: string, value: string) => page.getByLabel(label).fill(right ? value : 'X');
  const answer = async () => {
    if (right) return keyIn(page, await toKey(page));
    for (let attempt = 0; attempt < 2; attempt++) {
      // The second try is asked for with “AGN?”.
      if (attempt) await expect(page.getByText('AGN?')).toBeVisible();
      await keyIn(page, 'E');
      await button(page, 'Done').click();
    }
  };
  await turn(page, 1);
  const call = right ? (await heard(page, /^CQCQDE/)).slice(6, -1) : '';
  await fill('Their call', call.slice(0, call.length / 2));
  await over.click();
  await turn(page, 2);
  await answer();
  await turn(page, 3);
  const report = right ? await heard(page, /NAME/) : '';
  await fill('Signal report (RST)', /RST(\d{3})/.exec(report)?.[1] ?? '');
  await fill('Their name', NAMES.find((n) => report.includes(`NAME${n}`)) ?? '');
  await fill('Their town (QTH)', TOWNS.find((t) => report.includes(`QTH${t}`)) ?? '');
  await over.click();
  await turn(page, 4);
  await answer();
  await turn(page, 5);
  await page.getByRole('radio', { name: right ? 'SK' : 'AR' }).check();
  await over.click();
}

// ---- the kinds ---------------------------------------------------------------------------------

interface Kind {
  id: string;
  state: object;
  /** The first card says what is played. */
  heading: RegExp;
  /** Seconds after which a line of Morse ends. */
  lineEnds: number;
  /** Its minutes are the time on the clock, which is jumped a minute. */
  timed?: boolean;
  /** From the first card to the end, right or wrong. */
  play: (page: Page, right: boolean) => Promise<void>;
  /** From the first card, a part of it: left there. */
  part: (page: Page) => Promise<void>;
  /** What only its start shows. */
  start: (page: Page) => Locator;
  /** Right, then wrong. */
  score: [string, string];
  line: [string, string];
  /** What a wrong one must show between its line and the buttons, however it is laid out. */
  missed: string[];
}

const lines = (subject: string, what: string): [string, string] => [
  `Sharp. ${subject}.`,
  `Good practice. ${what} below.`,
];
const LETTERS = lines('Those letters are settling in', 'The letters you missed are');
const WORDS = lines('Those words are settling in', 'What you missed is');
const CONTACT = lines('That contact went well', 'What you missed is');

const copyRun = (letters: string) => ({
  state: ON_THE_STAIR,
  lineEnds: 3,
  play: async (page: Page, right: boolean) => {
    const run = await hearRun(page, letters);
    if (right) await type(page, run);
  },
  part: async (page: Page) => {
    const run = await hearRun(page, letters);
    await type(page, run.slice(0, 3));
  },
  start: (page: Page) => page.getByText('Your copy appears here'),
  score: ['100%', '0%'] as [string, string],
  line: LETTERS,
  missed: [...letters],
});

const LAMP_R: Kind = { id: 'lamp:R', heading: /\bR\b/, ...copyRun('KMUR') };
const GATEKEEPER: Kind = { id: 'trial:1', heading: /Gatekeeper/, ...copyRun('KMURESNA') };
const LAMP_SIGNAL: Kind = {
  id: 'lamp-signal',
  state: WALKED,
  heading: /The Lamp Signal/,
  lineEnds: 0.3,
  play: async (page, right) => {
    await begin(page);
    // Long rests between the words: over a minute of keying, so there are minutes to save.
    if (right) return keyIn(page, await toKey(page), 6000);
    await expect(page.getByLabel(/^Key: /)).toBeVisible();
    await keyIn(page, 'E E', 61_000);
    await button(page, 'Done').click();
  },
  part: async (page) => {
    await begin(page);
    await keyIn(page, (await toKey(page)).split(' ')[0] ?? '');
  },
  start: (page) => page.getByText('Key this'),
  score: ['10 / 10', '0 / 10'],
  line: WORDS,
  missed: ['THE', 'THAT'],
};
const NIGHT_WATCH: Kind = {
  id: 'night-watch',
  state: WALKED,
  heading: /The Night Watch/,
  lineEnds: 0.3,
  timed: true,
  play: async (page, right) => {
    await begin(page);
    await page.clock.fastForward('01:00');
    await watch(page, 20, (word) => (right ? word : 'Q'));
  },
  part: async (page) => {
    await begin(page);
    await watch(page, 2, (word) => word);
  },
  start: (page) => page.getByText('Word 1 of 20 · type what you heard'),
  score: ['20 / 20', '0 / 20'],
  line: WORDS,
  missed: ['THE', 'WITH'],
};
const FAR_STATION: Kind = {
  id: 'far-station',
  state: WALKED,
  heading: /The Far Station/,
  lineEnds: 0.3,
  timed: true,
  play: async (page, right) => {
    await begin(page);
    await page.clock.fastForward('01:00');
    await contact(page, right);
  },
  part: async (page) => {
    await begin(page);
    await turn(page, 1);
    await page.getByLabel('Their call').fill('K1ABC');
    await button(page, 'Over').click();
    await turn(page, 2);
  },
  start: (page) => page.getByText('Turn 1 of 5'),
  score: ['7 / 7', '0 / 7'],
  line: CONTACT,
  // The closing sign they sent, and your own thanks that went unread.
  missed: ['SK', 'TU '],
};
const KINDS = [LAMP_R, GATEKEEPER, LAMP_SIGNAL, NIGHT_WATCH, FAR_STATION];

const stepOf = (id: string) => {
  const step = MORSE_ROAD.find((s) => s.id === id);
  if (!step) throw new Error(`no step ${id}`);
  return step;
};

// ---- the way in and back -----------------------------------------------------------------------

/** The tower’s journey, the step’s chapter open. */
async function journeyAt(page: Page, id: string, state: object, lineEnds: number) {
  await page.clock.install();
  await listenForMorse(page);
  await lineEndsSoon(page, lineEnds);
  // These two trials draw their words at random: at 0 they are the same every time.
  if (id === 'night-watch' || id === 'lamp-signal')
    await page.addInitScript(() => {
      Math.random = () => 0;
    });
  await signedIn(page, [], [], state);
  await page.goto('/signal-tower');
  await page.getByRole('button', { name: /^Chapter \d+: / }).click();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: /·\s*your journey$/ }).click();
  await expect(page.getByRole('region', { name: 'Your journey' })).toContainText('The Silent');
  const n = stepOf(id).chapter;
  const row = button(page, `Chapter ${n}: ${MORSE_ROAD_CHAPTERS[n - 1]?.title ?? ''}`);
  await pastDoubleTap(page);
  if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click();
}

const rowButton = (page: Page, id: string) => button(page, `Play again: ${stepOf(id).title}`);

async function playAgain(page: Page, id: string) {
  await expect(rowButton(page, id)).toBeVisible();
  await pastDoubleTap(page);
  await rowButton(page, id).click();
}

/** Back on the journey: the step’s row in sight, its button focused. */
async function atRow(page: Page, id: string) {
  await expect(rowButton(page, id)).toBeFocused();
  await expect(rowButton(page, id)).toBeInViewport();
  await expect(page.getByText(/^Playing again/)).toHaveCount(0);
  await pastDoubleTap(page);
}

/** Every button on the screen under the way back. */
const buttons = async (page: Page) =>
  (
    await main(page)
      .getByRole('button')
      // The message icon stands on every screen (#1555).
      .and(page.locator(':not(.message-icon)'))
      .evaluateAll((all) =>
        all.map((b) => b.getAttribute('aria-label') ?? (b as HTMLElement).innerText),
      )
  ).filter((name) => !name.startsWith('←'));

/** Nothing on the first card counts, costs or leads elsewhere. */
async function firstCard(page: Page, heading: RegExp) {
  await expect(main(page).getByRole('heading', { name: heading })).toBeVisible();
  await expect(page.getByText('Playing again: your road stays where it is.')).toBeVisible();
  await expect(button(page, '← Your journey')).toBeVisible();
  await expect.poll(() => buttons(page), 'one button, to begin').toHaveLength(1);
  const text = await main(page).innerText();
  expect(text).not.toMatch(
    /\bXP\b|passed|to pass|\bopen(s|ed)?\b|will open|\blit\b|\blights? (a|the) |\bearn|\brank\b/i,
  );
  // Nor a number still to reach, a count of runs or a warm-up.
  expect(text).not.toMatch(
    /\d+\s?%|\d+ of them|\d+ of \d+|in a row|runs? done|warm-?up|\bmust\b|or faster/i,
  );
}

async function fitsAPhone(page: Page) {
  const size = page.viewportSize() ?? { width: 1280, height: 720 };
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 740 });
    await fadesDone(page);
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      )
      .toBe(0);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`))).toEqual(
      [],
    );
  }
  await page.setViewportSize(size);
}

/** The end: “Session done”, the score, a line, what was missed, and the two ways on. */
async function endCard(page: Page, kind: Kind, right: boolean) {
  const i = right ? 0 : 1;
  const done = main(page).getByText('Session done', { exact: true });
  await expect(done).toBeVisible({ timeout: 20_000 });
  const line = main(page).getByText(kind.line[i], { exact: true });
  await expect(line).toBeVisible();
  await expect(main(page).locator('.btn--main')).toHaveText(['Back to your journey']);
  const ways = [button(page, 'Back to your journey'), button(page, 'Play again')];

  // A missed letter may still be tapped to hear it: it is part of what was missed.
  await expect
    .poll(async () => (await buttons(page)).filter((name) => right || !/Hear /.test(name)))
    .toEqual(['Back to your journey', 'Play again']);
  await expect(main(page).getByRole('link')).toHaveCount(0);

  const inOrder = [
    done,
    main(page).getByText(kind.score[i], { exact: true }).first(),
    line,
    ...ways,
  ];
  for (let n = 1; n < inOrder.length; n++) {
    const next = await inOrder[n]?.elementHandle();
    expect(
      await inOrder[n - 1]?.evaluate(
        (a, b) => !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING),
        next,
      ),
      `part ${n + 1} of the end card comes after part ${n}`,
    ).toBe(true);
  }

  if (!right) {
    const last = await ways[0]?.elementHandle();
    const between = await line.evaluate((from, to) => {
      const range = document.createRange();
      range.setStartAfter(from);
      if (to) range.setEndBefore(to);
      return range.toString();
    }, last);
    for (const missed of kind.missed) expect(between, 'what was missed').toContain(missed);
  }

  const text = await main(page).innerText();
  expect(text).not.toMatch(
    /\bXP\b|passed|to pass|\bopen(s|ed)?\b|\b(un)?lit\b|\blights? (a|the) |\bgate\b|\bearn|\brank\b/i,
  );
  expect(text).not.toMatch(/90%|in a row|one more|is next|new chapter|or faster|\bneeds \d/i);
  await fitsAPhone(page);
}

test.describe('play again in the Signal Tower (#1534)', () => {
  test.beforeEach(() => test.setTimeout(90_000));

  for (const kind of KINDS) {
    test(`${kind.id}: played right, it saves only its minutes; “Play again” starts afresh`, async ({
      page,
    }) => {
      const sent = writes(page);
      await journeyAt(page, kind.id, kind.state, kind.lineEnds);
      const before = await savedState(page);
      expect(before).toEqual(kind.state);

      await playAgain(page, kind.id);
      await firstCard(page, kind.heading);
      await kind.play(page, true);
      await endCard(page, kind, true);
      await expect.poll(() => sent).toEqual(['minutes']);
      expect(await savedState(page)).toEqual(before);

      await pastDoubleTap(page);
      await button(page, 'Play again').click();
      await firstCard(page, kind.heading);
      await expect(page.getByText('Session done')).toHaveCount(0);
      await begin(page);
      await expect(kind.start(page)).toBeVisible();
      await pastDoubleTap(page);
      await button(page, '← Your journey').click();
      await atRow(page, kind.id);
    });

    test(`${kind.id}: played wrong, then left in the middle: the progress is as it was`, async ({
      page,
    }) => {
      const sent = writes(page);
      await journeyAt(page, kind.id, kind.state, kind.lineEnds);
      const before = await savedState(page);

      await playAgain(page, kind.id);
      await kind.play(page, false);
      await endCard(page, kind, false);
      await expect.poll(() => sent).toEqual(['minutes']);
      await pastDoubleTap(page);
      await button(page, 'Back to your journey').click();
      await atRow(page, kind.id);

      await playAgain(page, kind.id);
      await kind.part(page);
      await page.goBack();
      await atRow(page, kind.id);
      // Past where the line left playing would have ended, and saved.
      await page.waitForTimeout((kind.lineEnds + 1.5) * 1000);
      expect(sent).toEqual(['minutes']);
      expect(await savedState(page)).toEqual(before);
    });

    test(`${kind.id}: minutes that can’t be saved are never promised for later`, async ({
      page,
    }) => {
      const sent = writes(page);
      await journeyAt(page, kind.id, kind.state, kind.lineEnds);
      let refused = 0;
      await page.route(/\/rpc\/(record_progress|save_session_on)$/, (route) => {
        refused++;
        return route.fulfill({ status: 500, json: { message: 'offline' } });
      });
      await playAgain(page, kind.id);
      await kind.play(page, true);
      await expect(main(page).getByText('Session done', { exact: true })).toBeVisible({
        timeout: 20_000,
      });
      await expect.poll(() => refused).toBeGreaterThan(0);
      // The refusal is on the screen by now, if the screen says anything of it.
      await page.waitForTimeout(1000);
      expect(await page.locator('body').innerText()).not.toMatch(
        /\bkept\b|will try again|next (one|run|round) that|saved? later/i,
      );
      for (const alert of await page.getByRole('alert').allInnerTexts())
        if (alert.trim()) expect(alert).toMatch(/minutes/i);
      expect(sent.filter((w) => w !== 'minutes')).toEqual([]);
    });
  }

  for (const [kind, letters] of [
    [LAMP_R, 'KMUR'],
    [GATEKEEPER, 'KMURESNA'],
  ] as const)
    test(`${kind.id}: every letter right and more typed: the end doesn’t say any was missed`, async ({
      page,
    }) => {
      await journeyAt(page, kind.id, kind.state, kind.lineEnds);
      await playAgain(page, kind.id);
      const run = await hearRun(page, letters);
      const extra = Math.ceil(run.length / 4);
      await type(page, [...run, ...run.slice(0, extra)]);
      await expect(
        main(page).getByText('Good practice. You typed more letters than were sent.'),
      ).toBeVisible({ timeout: 20_000 });
      await expect(
        main(page).getByText(`${run.length} of ${run.length} right · ${extra} extra`),
      ).toBeVisible();
      await expect(main(page).getByText('Tap a red letter')).toHaveCount(0);
    });

  for (const [id, letters] of [
    ['lamp:R', 'KMUR'],
    ['first-sounds', 'KM'],
  ] as const)
    test(`${id}: the header’s speed stays put at the end, all right or with misses`, async ({
      page,
    }) => {
      await journeyAt(page, id, ON_THE_STAIR, 3);
      await playAgain(page, id);
      const header = page.locator('.lesson__top');
      await expect(header).toContainText('6 wpm overall');
      const first = await header.innerText();
      // All right would speed the overall up, 80% would slow it down.
      for (const [share, score] of [
        [1, '100%'],
        [0.8, /^(7\d|80)%$/],
      ] as const) {
        const run = await hearRun(page, letters);
        await type(page, run.slice(0, Math.floor(run.length * share)));
        await expect(main(page).getByText(score).first()).toBeVisible({ timeout: 20_000 });
        expect(await header.innerText()).toBe(first);
        await pastDoubleTap(page);
        await button(page, 'Play again').click();
        await expect(button(page, 'Begin')).toBeVisible();
        expect(await header.innerText()).toBe(first);
      }
    });

  test('The First Two Sounds opens K and M alone, and both ways back lead to its row', async ({
    page,
  }) => {
    const sent = writes(page);
    await journeyAt(page, 'first-sounds', ON_THE_STAIR, 3);
    for (const back of ['button', 'browser'] as const) {
      await playAgain(page, 'first-sounds');
      await firstCard(page, /K and M|First Two Sounds/);
      await hearRun(page, 'KM');
      await pastDoubleTap(page);
      if (back === 'button') await button(page, '← Your journey').click();
      else await page.goBack();
      await atRow(page, 'first-sounds');
    }
    expect(sent).toEqual([]);
  });
});
