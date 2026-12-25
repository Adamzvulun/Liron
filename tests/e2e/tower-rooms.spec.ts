import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { friendCard, signedIn, type Extras } from './fake-supabase.ts';
import { player } from './square.ts';
import { localDay, opensAt } from '../../src/core/road/road.ts';
import { MORSE_ROAD, morseRoad, morseSeed } from '../../src/subjects/morse/road.ts';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';
import places from '../../src/assets/places/places.json' with { type: 'json' };
import { CHAPTERS } from '../../src/subjects/morse/questline.ts';

// The Signal Tower in two rooms (#1005, ADR 0070): a ground floor and a lamp room, a sign for
// each station, the next step in a bar at the bottom, your rank and the chapter's story behind
// their own buttons.

const KOCH = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
const ALL = { unlocked: 41, met: [...KOCH] };

/** The next step is the brass key, up in the lamp room. */
const AT_THE_KEY = { unlocked: 6, met: [...'KMURES'], runs: 3 };
/** The Gatekeeper waits downstairs, while the road's next step is the key upstairs. */
const TRIAL = { unlocked: 8, met: [...'KMURESNA'], runs: 1 };
/** Every station open, the Far Station passed. */
const OPERATOR = {
  ...ALL,
  trials: [1, 2, 3, 4, 5],
  sending: { drills: 20, ditMs: 80 },
  rankTrials: ['lamp-signal', 'far-station'],
  ranks: ['listener', 'keyer', 'operator'],
};
const LAST_TRIAL = { ...ALL, trials: [1, 2, 3, 4] };
const RELIT = { ...ALL, trials: [1, 2, 3, 4, 5], ranks: ['listener'] };
/** Every step of the road done. */
const END = morseSeed(MORSE_ROAD.length) as object;

type Room = 'Ground floor' | 'Lamp room';
const DOT = /, your next step is here$/;

const tab = (page: Page, name: Room) => page.getByRole('tab', { name: new RegExp(`^${name}`) });
const room = (page: Page) => page.getByRole('tabpanel');
// A panel ignores a press for 400 ms, so a double tap on its opener doesn’t shut it (Panel.tsx).
const pastTheDoubleTap = (page: Page) => page.waitForTimeout(400);
const sign = (page: Page, title: string) =>
  room(page).getByRole('button', { name: new RegExp(`^${title}\\b`) });
const go = (page: Page) => page.getByRole('button', { name: 'Go', exact: true });
const rankButton = (page: Page) => page.getByRole('button', { name: /^Your rank:/ });
const chapterButton = (page: Page) => page.getByRole('button', { name: /^Chapter \d+: / });
const toHall = (page: Page) => page.getByRole('button', { name: '← Tower hall' });
const toSquare = (page: Page) => page.getByRole('link', { name: '← Square', exact: true });
const lamps = (page: Page) => page.getByRole('img', { name: /lamps lit/ });
const dial = (within: Locator) =>
  within.getByRole('group', { name: 'Letter speed in words per minute' });

/** The room is shown and its signs are the chosen tab's. */
async function inRoom(page: Page, name: Room) {
  await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel', { name, exact: true })).toBeVisible();
}

async function arrive(page: Page, state: object | null = null, extras: Extras = {}) {
  await signedIn(page, [], [], state, [], extras);
  await page.goto('/signal-tower');
  await expect(page.getByRole('tablist', { name: 'Rooms' })).toBeVisible();
}

/** What a locked sign says, in the road's own count. */
const lockedNote = (state: object | null, door: string) =>
  opensAt(
    morseRoad(state, { today: localDay(), partner: 'ready', licensee: true, due: 0 }),
    MORSE_ROAD,
    door,
  ) ?? `no step for ${door}`;

test.describe('the way in, the two rooms and the way back (#1005)', () => {
  test('a new player lands on the ground floor, the first lesson marked', async ({ page }) => {
    await arrive(page);
    await inRoom(page, 'Ground floor');
    await expect(page.getByRole('tablist', { name: 'Rooms' }).getByRole('tab')).toHaveCount(2);
    await expect(tab(page, 'Lamp room')).not.toHaveAccessibleName(DOT);
    await expect(room(page).getByRole('button')).toHaveCount(2);
    await expect(sign(page, 'Lessons')).toHaveAccessibleName(
      /Lesson 1\s· Hear K and M.*your next step$/,
    );
    await expect(sign(page, 'Instant Recognition')).toHaveAccessibleName(
      /Name the letter before the lamp fades/,
    );
    await expect(sign(page, 'Instant Recognition')).not.toHaveAccessibleName(/your next step/);
    await expect(lamps(page)).toHaveAccessibleName('2 of 8 lamps lit');
    await expect(rankButton(page)).toContainText('Initiate');
    await expect(chapterButton(page)).toHaveAccessibleName('Chapter 1: Embers');
    await expect(page.getByText('Hear your first two sounds, K and M.')).toBeVisible();
    await expect(go(page)).toBeVisible();
    await expect(toSquare(page)).toBeVisible();
    // Opened by its address, the words for screen readers are still not drawn.
    const hidden = await rankButton(page).getByText('Your rank:').boundingBox();
    expect(hidden?.width ?? 0).toBeLessThanOrEqual(1);
  });

  test('the lamp room has the other three, locked ones saying when they open', async ({ page }) => {
    await arrive(page);
    // Twice there and back: the same rooms each time.
    for (let i = 0; i < 2; i++) {
      await tab(page, 'Lamp room').click();
      await inRoom(page, 'Lamp room');
      await expect(tab(page, 'Ground floor')).toHaveAccessibleName(DOT);
      await expect(room(page).getByRole('button')).toHaveCount(3);
      await expect(sign(page, 'Codebook')).toHaveAccessibleName(
        /Opens at step 11\s· The Logbook’s Words.*not open yet$/,
      );
      await expect(sign(page, 'Sending')).toHaveAccessibleName(/Key letters with the straight key/);
      await expect(sign(page, 'Radio Room')).toContainText(lockedNote(null, 'far'));
      await expect(lamps(page)).toHaveCount(0);
      await tab(page, 'Ground floor').click();
      await inRoom(page, 'Ground floor');
      await expect(lamps(page)).toBeVisible();
    }
  });

  test('it opens on the room of the next step, from the square each time', async ({ page }) => {
    await arrive(page, AT_THE_KEY);
    await inRoom(page, 'Lamp room');
    await expect(tab(page, 'Ground floor')).not.toHaveAccessibleName(DOT);
    await expect(sign(page, 'Sending')).toHaveAccessibleName(/your next step$/);
    // Left on the other room, out to the square and in again: the next step's room.
    await tab(page, 'Ground floor').click();
    await expect(tab(page, 'Lamp room')).toHaveAccessibleName(DOT);
    await toSquare(page).click();
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole('heading', { name: 'Signal Tower' }).click();
    await inRoom(page, 'Lamp room');
  });

  // Each from the room the next step is not in, so the way back can't pass by luck.
  for (const [title, at, state, heading] of [
    ['Lessons', 'Ground floor', AT_THE_KEY, 'Add S'],
    ['Instant Recognition', 'Ground floor', AT_THE_KEY, 'Instant Recognition'],
    ['Codebook', 'Lamp room', OPERATOR, 'The Codebook'],
    ['Sending', 'Lamp room', null, 'Send with your own hand'],
    ['Radio Room', 'Lamp room', OPERATOR, 'On the air'],
  ] as const)
    test(`${title} opens from the ${at.toLowerCase()} and leads back to it`, async ({ page }) => {
      await arrive(page, state);
      for (let i = 0; i < 2; i++) {
        await tab(page, at).click();
        await sign(page, title).click();
        await expect(toHall(page)).toBeVisible();
        await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
        await expect(page.getByRole('tablist', { name: 'Rooms' })).toHaveCount(0);
        await toHall(page).click();
        await inRoom(page, at);
      }
    });

  test('a station opened by its address leads back to its room', async ({ page }) => {
    await signedIn(page);
    await page.goto('/signal-tower?open=sending');
    await toHall(page).click();
    await inRoom(page, 'Lamp room');
  });

  test('Go opens the next step from either room, and the way back is its room', async ({
    page,
  }) => {
    await arrive(page);
    for (const from of ['Lamp room', 'Ground floor'] as const) {
      await tab(page, from).click();
      await go(page).click();
      await expect(page.getByRole('heading', { name: 'Hear K and M' })).toBeVisible();
      await toHall(page).click();
      await inRoom(page, 'Ground floor');
    }
  });

  test('Go on the ground floor reaches the key upstairs', async ({ page }) => {
    await arrive(page, AT_THE_KEY);
    await tab(page, 'Ground floor').click();
    await go(page).click();
    await expect(page.getByRole('heading', { name: 'Send with your own hand' })).toBeVisible();
    await toHall(page).click();
    await inRoom(page, 'Lamp room');
  });

  test('the switch works by arrow keys, Home and End, and the focus follows', async ({ page }) => {
    await arrive(page);
    await tab(page, 'Ground floor').focus();
    for (const [key, name] of [
      ['ArrowRight', 'Lamp room'],
      ['ArrowRight', 'Ground floor'],
      ['ArrowLeft', 'Lamp room'],
      ['Home', 'Ground floor'],
      ['End', 'Lamp room'],
    ] as const) {
      await page.keyboard.press(key);
      await inRoom(page, name);
      await expect(tab(page, name)).toBeFocused();
    }
    await expect(sign(page, 'Sending')).toBeVisible();
  });

  test('on a phone, Tab goes in the order the top is drawn (from playing #1002)', async ({
    page,
  }) => {
    test.skip(test.info().project.name !== 'phone', 'the phone’s own top row (#1295)');
    await arrive(page);
    await toSquare(page).focus();
    await page.keyboard.press('Tab');
    await expect(tab(page, 'Ground floor')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(rankButton(page)).toBeFocused();
  });

  test('while the records load it says so, and a failed load can be tried again', async ({
    page,
  }) => {
    await signedIn(page);
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    let down = true;
    await page.route('**/rest/v1/subject_progress*', async (route) => {
      await held;
      if (down) await route.fulfill({ status: 500, json: { message: 'down' } });
      else await route.fallback();
    });
    await page.goto('/signal-tower');
    await expect(page.getByText('Lighting the lamps…')).toBeVisible();
    await expect(go(page)).toHaveCount(0);
    release();
    await expect(page.getByText('The tower’s records couldn’t be read.')).toBeVisible();
    await expect(page.getByRole('link', { name: /square/i })).toBeVisible();
    down = false;
    await page.reload();
    await inRoom(page, 'Ground floor');
  });
});

// The card is fixed to the screen: in the frame it goes where no control is (WCAG 2.4.11).
for (const [width, height] of [
  [360, 640],
  [390, 844],
  [1280, 720],
] as const) {
  test(`a new player’s card about the tower covers no control, ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await signedIn(page, [], [], null, [], { guideSeen: ['welcome'] });
    await page.goto('/signal-tower');
    const card = page.getByRole('region', { name: 'About The Signal Tower' });
    await expect(card).toBeVisible();
    await expect(page.getByRole('tabpanel')).toBeVisible();
    const covered = () =>
      card.evaluate((card) => {
        const c = card.getBoundingClientRect();
        return [...document.querySelectorAll('.hall-frame :is(a, button), .hall-next')]
          .filter((e) => {
            // On an upright phone the card stands in the next step's place, hidden under it.
            if (!e.checkVisibility({ visibilityProperty: true })) return false;
            const r = e.getBoundingClientRect();
            return r.left < c.right && r.right > c.left && r.top < c.bottom && r.bottom > c.top;
          })
          .map((e) => e.textContent);
      });
    await expect.poll(covered).toEqual([]);
  });
}

test('a new player’s card is placed once: it doesn’t move when the hall has loaded', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await signedIn(page, [], [], null, [], { guideSeen: ['welcome'] });
  // A slow line: the hall is still loading for a while.
  await page.route('**/rest/v1/subject_progress?*', async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.fallback();
  });
  // Every place the card is ever seen at, frame by frame.
  await page.addInitScript(() => {
    const seen = new Set<number>();
    Object.assign(window, { cardTops: seen });
    const look = () => {
      const card = document.querySelector('.first-visit');
      if (card) seen.add(Math.round(card.getBoundingClientRect().top));
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.goto('/signal-tower');
  await expect(page.getByRole('tablist', { name: 'Rooms' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'About The Signal Tower' })).toBeVisible();
  await page.waitForTimeout(500);
  expect(
    await page.evaluate(() => [...(window as unknown as { cardTops: Set<number> }).cardTops]),
  ).toHaveLength(1);
});

// The scrolling layout: the card has its own room, so a sign with the focus is never behind it.
for (const [width, height, text] of [
  [640, 360, 16],
  [360, 640, 32],
] as const) {
  test(`in the scrolling layout the card covers nothing tabbed to, ${width}x${height}, text ${text}px`, async ({
    page,
  }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: text } });
    await page.setViewportSize({ width, height });
    await signedIn(page, [], [], TRIAL, [], { guideSeen: ['welcome'] });
    await page.goto('/signal-tower');
    const card = page.getByRole('region', { name: 'About The Signal Tower' });
    await expect(card).toBeVisible();
    const signs = await page.locator('.hall-sign, .hall-thing').count();
    expect(signs).toBe(3);
    const reached = new Set<string>();
    for (let i = 0; i < 20 && reached.size < signs; i++) {
      await page.keyboard.press('Tab');
      const at = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        if (!el.matches('.hall-sign, .hall-thing')) return null;
        const r = el.getBoundingClientRect();
        const on = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return { name: el.textContent ?? '', clear: el.contains(on) };
      });
      if (!at) continue;
      expect(at.clear, `${at.name} is uncovered`).toBe(true);
      reached.add(at.name);
    }
    expect(reached.size).toBe(signs);
    await expect(card).toBeVisible();
  });
}

// What a sign says is seen, not only read out: short screens show the second line too.
for (const [width, height] of [[1366, 657]] as const) {
  test(`every sign shows its second line at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await arrive(page, {
      ...(morseSeed(56) as object),
      recognition: { best: 23, rounds: 2 },
    });
    for (const [room, title, line] of [
      ['Ground floor', 'Instant Recognition', 'Your best: 23'],
      ['Lamp room', 'Codebook', 'Trial · The Night Watch'],
      ['Lamp room', 'Sending', 'Trial · The Lamp Signal'],
      ['Lamp room', 'Radio Room', 'Opens at step'],
    ] as const) {
      await tab(page, room).click();
      const note = sign(page, title).locator('.hall-sign__note');
      await expect(note).toContainText(line);
      const box = await note.boundingBox();
      expect(Math.min(box?.width ?? 0, box?.height ?? 0), title).toBeGreaterThan(12);
    }
  });
}

test('the gate’s line never starts a new line with its dot', async ({ page }) => {
  await arrive(page, TRIAL);
  const note = sign(page, 'Face The Gatekeeper').locator('.hall-sign__note');
  expect(await note.textContent()).toBe('Trial\u00a0· Chapter\u00a01\u00a0· open the gate');
});

test.describe('trials, lamps and the end of the road (#1005)', () => {
  test('a waiting trial stands at the gate, downstairs, and opens', async ({ page }) => {
    await arrive(page, TRIAL);
    await inRoom(page, 'Ground floor');
    await expect(tab(page, 'Lamp room')).toHaveAccessibleName(DOT);
    await expect(lamps(page)).toHaveAccessibleName('8 of 8 lamps lit');
    await expect(sign(page, 'Lessons')).toHaveAccessibleName(/Practice your letters/);
    // Eight letters take the picture's lamp2 to lamp9: lamp1 is left bare, not the top one.
    const lit = await lamps(page)
      .locator('img')
      .evaluateAll((all: HTMLElement[]) =>
        all.map((e) => [e.style.getPropertyValue('--fx'), e.style.getPropertyValue('--fy')]),
      );
    const [{ width, height, stations }] = places.ground.pictures as [
      (typeof places.ground.pictures)[0],
    ];
    const point = ([x, y]: string[] = []) => [
      Math.round(Number(x) * width),
      Math.round(Number(y) * height),
    ];
    expect(point(lit[0])).toEqual(stations.lamp2);
    expect(point(lit.at(-1))).toEqual(stations.lamp9);
    const gate = sign(page, 'Face The Gatekeeper');
    await expect(gate).toHaveAccessibleName(/Trial\s· Chapter\s1/);
    // The gate stands open: its picture was fetched.
    await expect
      .poll(() =>
        page.evaluate(() =>
          performance.getEntriesByType('resource').some((e) => e.name.includes('/ground-open-')),
        ),
      )
      .toBe(true);
    await tab(page, 'Lamp room').click();
    await expect(sign(page, 'Face The Gatekeeper')).toHaveCount(0);
    await tab(page, 'Ground floor').click();
    await gate.click();
    await expect(page.getByRole('heading', { name: 'The Gatekeeper' })).toBeVisible();
    await expect(page.getByText('50 characters · 90% to pass · +50 XP')).toBeVisible();
    await page.getByRole('button', { name: 'Face the trial' }).click();
    await expect(page.getByText(/Listening/)).toBeVisible();
    await toHall(page).click();
    await inRoom(page, 'Ground floor');
  });

  test('when the trial is the next step, Go faces it', async ({ page }) => {
    await arrive(page, morseSeed(9) as object);
    await inRoom(page, 'Ground floor');
    await go(page).click();
    await expect(page.getByRole('heading', { name: 'The Gatekeeper' })).toBeVisible();
  });

  test('a passed trial leaves no sign at the gate', async ({ page }) => {
    await arrive(page, { unlocked: 9, met: [...'KMURESNAP'], trials: [1], runs: 1 });
    await tab(page, 'Ground floor').click();
    await expect(sign(page, 'Lessons')).toBeVisible();
    await expect(sign(page, 'Face')).toHaveCount(0);
  });

  test('bests and trials keep their words on the signs', async ({ page }) => {
    await arrive(page, {
      unlocked: 9,
      met: [...'KMURESNAP'],
      trials: [1],
      recognition: { best: 17, rounds: 2 },
      words: { rounds: 3, best: 7 },
      sending: { drills: 5, ditMs: 100 },
    });
    await tab(page, 'Ground floor').click();
    await expect(sign(page, 'Instant Recognition')).toHaveAccessibleName(/Your best: 17/);
    await tab(page, 'Lamp room').click();
    await expect(sign(page, 'Codebook')).toHaveAccessibleName(/Your best: 7 of 10/);
    await expect(sign(page, 'Sending')).toHaveAccessibleName(/Your fist: 12 wpm/);
  });

  for (const [state, signs] of [
    [
      { ...ALL, trials: [1, 2, 3, 4, 5], ranks: ['listener'] },
      [
        ['Codebook', 'Trial · The Night Watch'],
        ['Sending', 'Trial · The Lamp Signal'],
        ['Radio Room', 'Opens at step'],
      ],
    ],
    [
      {
        ...OPERATOR,
        rankTrials: ['lamp-signal', 'night-watch'],
        ranks: [...OPERATOR.ranks, 'telegraphist'],
      },
      [['Radio Room', 'Trial · The Far Station']],
    ],
    [OPERATOR, [['Radio Room', 'On the air · 3 calling']]],
  ] as const)
    test(`the lamp room says ${signs.map(([, note]) => note).join(', ')}`, async ({ page }) => {
      await arrive(page, state);
      await tab(page, 'Lamp room').click();
      for (const [title, note] of signs) await expect(sign(page, title)).toContainText(note);
    });

  test('the last chapter has nine lamps and the Beacon’s Answer at the gate', async ({ page }) => {
    await arrive(page, { unlocked: 34, met: [...KOCH.slice(0, 34)], trials: [1, 2, 3, 4] });
    await tab(page, 'Ground floor').click();
    await expect(chapterButton(page)).toHaveAccessibleName('Chapter 5: The Beacon Speaks');
    await expect(lamps(page)).toHaveAccessibleName('2 of 9 lamps lit');
    await arrive(page, LAST_TRIAL);
    await expect(lamps(page)).toHaveAccessibleName('9 of 9 lamps lit');
    await sign(page, 'Face The Beacon’s Answer').click();
    await expect(page.getByText('50 characters · 90% to pass · +150 XP')).toBeVisible();
  });

  test('after the last trial the story tells how the beacon was relit', async ({ page }) => {
    await arrive(page, RELIT);
    await inRoom(page, 'Ground floor');
    await expect(sign(page, 'Face')).toHaveCount(0);
    await expect(go(page)).toBeVisible();
    await chapterButton(page).click();
    await expect(page.getByRole('dialog').getByText(/The beacon blazes/)).toBeVisible();
  });

  test('at the end of the road Go opens tonight’s practice, and every station opens', async ({
    page,
  }) => {
    await arrive(page, END);
    await tab(page, 'Ground floor').click();
    await expect(lamps(page)).toHaveAccessibleName('9 of 9 lamps lit');
    await expect(sign(page, 'Face')).toHaveCount(0);
    // Past the last step the road still has an answer, with a door (ADR 0048).
    const { now } = morseRoad(END, {
      today: localDay(),
      partner: 'ready',
      licensee: true,
      due: 0,
    });
    if (now.kind !== 'meanwhile') throw new Error('the road has not ended');
    await expect(page.getByText(now.line, { exact: true })).toBeVisible();
    await go(page).click();
    await expect(toHall(page)).toBeVisible();
    await toHall(page).click();
    await tab(page, 'Lamp room').click();
    await expect(room(page).getByRole('button')).toHaveCount(3);
    await expect(room(page).getByRole('button', { name: /not open yet$/ })).toHaveCount(0);
    await chapterButton(page).click();
    await expect(page.getByRole('dialog').getByText(/The beacon blazes/)).toBeVisible();
    await page.keyboard.press('Escape');
    await rankButton(page).click();
    const rank = page.getByRole('dialog', { name: 'Ghost of the Ether' });
    await expect(rank.getByText('The top of the guild')).toBeVisible();
  });

  test('a rank earned is taken over the hall, and the button carries it', async ({ page }) => {
    await signedIn(page, [], [], { ...ALL, trials: [1, 2, 3, 4, 5] });
    await page.goto('/signal-tower');
    const card = page.getByRole('dialog', { name: 'Listener' });
    await card.getByRole('button', { name: 'Take the rank' }).click();
    await expect(card).toHaveCount(0);
    await expect(rankButton(page)).toContainText('Listener');
  });
});

test.describe('the panels (#1005)', () => {
  test('your rank: what is next, your ratings and speed; Escape and Close give the focus back', async ({
    page,
  }) => {
    await arrive(page);
    for (const shut of ['Escape', 'Close'] as const) {
      await rankButton(page).click();
      const panel = page.getByRole('dialog', { name: 'Initiate' });
      await expect(panel.getByRole('button', { name: 'Close' })).toBeFocused();
      await expect(panel).toContainText('Your rank');
      await expect(panel).toContainText('Listener');
      await expect(panel).toContainText('Learn all 41 Koch characters');
      await expect(panel).toContainText('Receive');
      await expect(panel).toContainText('Send');
      await expect(panel).toContainText('letters at 20');
      await expect(dial(panel).getByRole('button')).toHaveText(['18', '20', 'Auto']);
      if (shut === 'Escape') await page.keyboard.press('Escape');
      else {
        await pastTheDoubleTap(page);
        await panel.getByRole('button', { name: 'Close' }).click();
      }
      await expect(panel).toHaveCount(0);
      await expect(rankButton(page)).toBeFocused();
    }
  });

  test('a speed that can’t be saved says so and the dial goes back; a second try keeps it', async ({
    page,
  }) => {
    await signedIn(page, [], [], { unlocked: 5, met: [...'KMUR'] });
    let down = true;
    await page.route('**/rest/v1/rpc/save_subject_state', (route) =>
      down ? route.fulfill({ status: 500, json: { message: 'offline' } }) : route.fallback(),
    );
    await page.goto('/signal-tower');
    await rankButton(page).click();
    const panel = page.getByRole('dialog');
    await dial(panel).getByRole('button', { name: '18' }).click();
    // In the panel: behind it, the player would never see it.
    await expect(panel.getByRole('alert')).toContainText('Your speed couldn’t be saved.');
    await expect(dial(panel).getByRole('button', { name: '18' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(dial(panel).getByRole('button', { name: 'Auto' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    down = false;
    await dial(panel).getByRole('button', { name: '18' }).click();
    await expect(panel.getByText('letters at 18').first()).toBeVisible();
    await expect(panel.getByRole('alert')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await rankButton(page).click();
    await expect(dial(panel).getByRole('button', { name: '18' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('the story: the chapter’s beat and the road; Escape gives the focus back', async ({
    page,
  }) => {
    await arrive(page);
    for (let i = 0; i < 2; i++) {
      await chapterButton(page).click();
      const panel = page.getByRole('dialog', { name: 'Chapter 1: Embers' });
      await expect(panel.getByRole('button', { name: 'Close' })).toBeFocused();
      await expect(panel).toContainText('The story');
      await expect(panel).toContainText(CHAPTERS[0]?.lamps.get('M') ?? 'no beat');
      await expect(
        panel.getByRole('button', { name: new RegExp(`^Step 1 of ${MORSE_ROAD.length}`) }),
      ).toBeVisible();
      await expect(panel.getByRole('button', { name: /^Next: Hear your first/ })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(panel).toHaveCount(0);
      await expect(chapterButton(page)).toBeFocused();
    }
  });

  test('in the story the step count and Next are 24 px high to click at 1280 (#1186)', async ({
    page,
  }) => {
    test.skip(test.info().project.name !== 'desktop', '1280 px is the desktop’s');
    await page.setViewportSize({ width: 1280, height: 720 });
    await arrive(page);
    await chapterButton(page).click();
    const panel = page.getByRole('dialog', { name: 'Chapter 1: Embers' });
    await expect(panel).toBeVisible();
    // The panel grows as it opens: measured once it is still.
    await panel.evaluate((el) =>
      Promise.all(
        el
          .getAnimations()
          .filter((a) => a.timeline === document.timeline)
          .map((a) => a.finished),
      ),
    );
    for (const name of [/the road so far/, /^Next:/]) {
      const box = await panel.getByRole('button', { name }).boundingBox();
      expect(box?.height ?? 0, String(name)).toBeGreaterThanOrEqual(24);
    }
  });

  test('the road so far closes back to the story, and Next goes from there', async ({ page }) => {
    await arrive(page, AT_THE_KEY);
    await chapterButton(page).click();
    const panel = page.getByRole('dialog', { name: 'Chapter 1: Embers' });
    await panel.getByRole('button', { name: /the road so far/ }).click();
    const book = page.getByRole('dialog', { name: 'The Silent Beacon: the road so far' });
    await expect(book.getByRole('button', { name: 'Close' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(book).toHaveCount(0);
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: /^Next: Key your first letters/ }).click();
    await expect(page.getByRole('heading', { name: 'Send with your own hand' })).toBeVisible();
    await toHall(page).click();
    await inRoom(page, 'Lamp room');
  });

  for (const [hall, path] of [
    ['the Signal Tower', '/signal-tower'],
    ['the Caravanserai', '/caravanserai'],
  ] as const)
    test(`Escape shuts only the road so far after a click on its words, ${hall}`, async ({
      page,
    }) => {
      await signedIn(page);
      await page.goto(path);
      await chapterButton(page).click();
      const opener = page.getByRole('button', { name: /the road so far/ });
      await opener.click();
      const book = page.getByRole('dialog', { name: /the road so far$/ });
      await book.getByText(/steps walked/).click();
      await page.keyboard.press('Escape');
      await expect(book).toHaveCount(0);
      // The story it was opened from is still there, and the focus is back on what opened it.
      await expect(page.getByRole('dialog', { name: /^Chapter 1: / })).toBeVisible();
      await expect(opener).toBeFocused();
    });

  test('a locked sign says why, by click and by keyboard, and gives the focus back', async ({
    page,
  }) => {
    await arrive(page);
    await tab(page, 'Lamp room').click();
    for (const [title, note] of [
      ['Codebook', 'Opens at step 11 · The Logbook’s Words'],
      ['Radio Room', lockedNote(null, 'far')],
      ['Codebook', 'Opens at step 11 · The Logbook’s Words'],
    ] as const) {
      const locked = sign(page, title);
      await locked.focus();
      await page.keyboard.press('Enter');
      const panel = page.getByRole('dialog', { name: title });
      await expect(panel).toContainText('Not open yet');
      await expect(panel).toContainText(note);
      await expect(panel.getByRole('button', { name: 'Close' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(panel).toHaveCount(0);
      await expect(locked).toBeFocused();
      await locked.click();
      await pastTheDoubleTap(page);
      await panel.getByRole('button', { name: 'Close' }).click();
      await expect(panel).toHaveCount(0);
      await expect(toHall(page)).toHaveCount(0);
    }
  });

  test('a double tap on a locked sign leaves its panel open (from playing #1002)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 412, height: 839 });
    await arrive(page);
    await tab(page, 'Lamp room').click();
    for (const title of ['Codebook', 'Radio Room']) {
      const box = await sign(page, title).boundingBox();
      if (!box) throw new Error(`no ${title} sign`);
      await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page.getByRole('dialog', { name: title })).toBeVisible();
      await page.keyboard.press('Escape');
    }
  });

  // Once “keys work at once” (#1200): a doubled Enter or Space on the sign now leaves it (#1194).
  test('Escape works at once on a panel a press opens, a second Enter only after a moment', async ({
    page,
  }) => {
    await arrive(page);
    await tab(page, 'Lamp room').click();
    await sign(page, 'Codebook').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await pastTheDoubleTap(page);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await pastTheDoubleTap(page);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  // Each hall partway down its road, so there is a long book to scroll.
  for (const [hall, path, state] of [
    ['the Signal Tower', '/signal-tower', morseSeed(20) as object],
    ['the Caravanserai', '/caravanserai', arabicSeed(20) as object],
  ] as const)
    for (const text of [16, 32])
      test(`no words of the road so far lie beside or under Close, ${hall}, text ${text}px`, async ({
        page,
      }) => {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Page.setFontSizes', { fontSizes: { standard: text } });
        await page.setViewportSize({ width: 360, height: 640 });
        await signedIn(page, [], [], state);
        await page.goto(path);
        await chapterButton(page).click();
        await page.getByRole('button', { name: /the road so far/ }).click();
        const book = page.getByRole('dialog', { name: /the road so far$/ });
        await expect(book.getByRole('button', { name: 'Close' })).toBeFocused();
        // Every few pixels down the book: the lines of words that show at the button's height.
        const beside = await book.evaluate((el) => {
          const close = el.querySelector('button') as HTMLElement;
          const found = new Set<string>();
          for (let top = 0; top < el.scrollHeight - el.clientHeight; top += 23) {
            el.scrollTop = top;
            const c = close.getBoundingClientRect();
            const words = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            for (let node = words.nextNode(); node; node = words.nextNode()) {
              if (close.contains(node)) continue;
              const range = document.createRange();
              range.selectNodeContents(node);
              for (const r of range.getClientRects()) {
                const from = Math.max(r.top, c.top);
                const to = Math.min(r.bottom, c.bottom);
                if (to - from < 1) continue;
                const hit = document.elementFromPoint(r.x + r.width / 2, (from + to) / 2);
                if (hit === node.parentElement) found.add(node.textContent ?? '');
              }
            }
          }
          return [...found];
        });
        expect(beside).toEqual([]);
      });

  for (const [hall, path, state] of [
    ['the Signal Tower', '/signal-tower', morseSeed(20) as object],
    ['the Caravanserai', '/caravanserai', arabicSeed(20) as object],
  ] as const)
    for (const [width, height] of [
      [360, 640],
      [640, 360],
    ] as const)
      test(`Close stays in sight in the road so far, ${hall} at ${width}x${height}, text at double size (#1194)`, async ({
        page,
      }) => {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
        await page.setViewportSize({ width, height });
        await signedIn(page, [], [], state);
        await page.goto(path);
        await chapterButton(page).click();
        await page.getByRole('button', { name: /the road so far/ }).click();
        const book = page.getByRole('dialog', { name: /the road so far$/ });
        const close = book.getByRole('button', { name: 'Close' });
        await expect(close).toBeFocused();
        const down = await book.evaluate((el) => {
          el.scrollTop = el.scrollHeight;
          return el.scrollTop;
        });
        expect(down, 'long enough to scroll').toBeGreaterThan(0);
        await expect(close).toBeInViewport({ ratio: 1 });
        // Nothing drawn over it, and it takes a small part of the screen.
        const seen = await close.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return {
            on: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
            share: (r.width * r.height) / (innerWidth * innerHeight),
          };
        });
        expect(seen.on).toBe(true);
        expect(seen.share).toBeLessThan(0.1);
        await close.click();
        await expect(book).toHaveCount(0);
      });

  test('on a small phone each chapter’s story opens at its title (from playing #1002)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    for (const [state, chapter] of [
      [{ unlocked: 2, met: [...'KM'] }, 'Chapter 1: Embers'],
      [{ unlocked: 8, met: [...'KMURESNA'] }, 'Chapter 1: Embers'],
      // The last chapter's outro, the longest story of all.
      [RELIT, 'Chapter 5: The Beacon Speaks'],
    ] as const) {
      await arrive(page, state);
      await chapterButton(page).click();
      const panel = page.getByRole('dialog', { name: chapter });
      await expect(panel.getByRole('heading', { name: chapter })).toBeInViewport({ ratio: 1 });
      // The rest is reached from there, down to Close.
      await panel.getByRole('button', { name: 'Close' }).click();
      await expect(panel).toHaveCount(0);
    }
  });
});

test.describe('the pictures, asked for on the way in (#1005)', () => {
  /** Every request for a room's picture, a repeat counted again. */
  const rooms = (page: Page) => {
    const asked: string[] = [];
    page.on('request', (r) => {
      // Not ground-lamp-*, a cut-out of the ground floor.
      const found = /\/(ground|lamp)-(1920|780)-[^/]*\.avif$/.exec(new URL(r.url()).pathname);
      if (found) asked.push(`${found[1]}-${found[2]}`);
    });
    return () => [...asked].sort();
  };
  const size = () => (test.info().project.name === 'phone' ? '780' : '1920');
  const both = () => [`ground-${size()}`, `lamp-${size()}`];
  const ROOMS = /\/(ground|lamp)-(1920|780)-[^/]*\.avif$/;
  const tower = (page: Page) => page.getByRole('link', { name: /^Signal Tower/ }).first();
  const idle = async (page: Page) => {
    await page.clock.install();
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    // Past the helper's own longest wait for an idle moment (3 s), on the page's clock.
    await page.clock.runFor(3500);
    // A picture asked for then has a moment to reach the list.
    await page.waitForTimeout(200);
  };
  const saveData = (page: Page) =>
    page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
    });

  test('none while the square sits idle; both once the tower is picked, each once', async ({
    page,
  }) => {
    const asked = rooms(page);
    await signedIn(page);
    await idle(page);
    expect(asked()).toEqual([]);
    await page.getByRole('heading', { name: 'Signal Tower' }).click();
    await inRoom(page, 'Ground floor');
    await expect.poll(asked).toEqual(both());
    await tab(page, 'Lamp room').click();
    await inRoom(page, 'Lamp room');
    await page.waitForLoadState('networkidle');
    expect(asked()).toEqual(both());
  });

  for (const [how, head] of [
    ['the pointer over', (page: Page) => tower(page).hover()],
    ['the keyboard’s focus on', (page: Page) => tower(page).focus()],
  ] as const)
    test(`${how} the tower’s way in asks for both, once`, async ({ page }) => {
      const asked = rooms(page);
      await signedIn(page);
      await idle(page);
      await head(page);
      await expect.poll(asked).toEqual(both());
      await page.mouse.move(0, 0);
      await head(page);
      await page.waitForLoadState('networkidle');
      expect(asked()).toEqual(both());
      await expect(page).toHaveURL(/\/$/);
    });

  test('a pointer only resting where the tower appears asks for none', async ({ page }) => {
    test.skip(test.info().project.name === 'phone', 'a finger doesn’t rest: there is no pointer');
    const asked = rooms(page);
    await signedIn(page);
    await idle(page);
    const sign = await tower(page).locator('.city__plaque').boundingBox();
    if (!sign) throw new Error('no tower sign');
    // In the app, by keyboard: the pointer comes to rest there while the square is away, and
    // Back draws the square under it.
    await page.getByRole('link', { name: 'Settings' }).press('Enter');
    await expect(page).toHaveURL(/\/settings$/);
    await page.mouse.move(sign.x + sign.width / 2, sign.y + sign.height / 2);
    await page.goBack();
    await expect(tower(page)).toBeVisible();
    await expect
      .poll(() => tower(page).evaluate((link) => link.matches(':hover')), 'it rests on the tower')
      .toBe(true);
    expect(asked()).toEqual([]);
  });

  test('by its address, both come', async ({ page }) => {
    const asked = rooms(page);
    await arrive(page);
    await expect.poll(asked).toEqual(both());
  });

  test('with save data nothing ahead, and the tower still shows its own', async ({ page }) => {
    await saveData(page);
    const asked = rooms(page);
    await signedIn(page);
    await idle(page);
    await tower(page).hover();
    await tower(page).focus();
    await page.waitForLoadState('networkidle');
    expect(asked()).toEqual([]);
    await page.getByRole('heading', { name: 'Signal Tower' }).click();
    await inRoom(page, 'Ground floor');
    await expect.poll(asked).toEqual([`ground-${size()}`]);
    await page.waitForLoadState('networkidle');
    expect(asked()).toEqual([`ground-${size()}`]);
  });

  /** Where the switch, the signs and the bar are. */
  const places = (page: Page) =>
    page
      .locator('.hall-switch, .hall-sign, .hall-next')
      .evaluateAll((all) => all.map((el) => JSON.stringify(el.getBoundingClientRect())));
  const cutOut = (page: Page) => page.locator('.hall-room img.hall-spot').first();

  test('usable while the pictures are on the way, and nothing moves when they come', async ({
    page,
  }) => {
    let arrive_: () => void = () => {};
    const held = new Promise<void>((done) => (arrive_ = done));
    await page.route(ROOMS, async (route) => {
      await held;
      await route.fallback();
    });
    await arrive(page, TRIAL);
    await page.evaluate(() => document.fonts.ready);
    await expect(sign(page, 'Lessons')).toBeVisible();
    await expect(go(page)).toBeEnabled();
    // No lamp or gate floats on the bare ground.
    await expect(cutOut(page)).toHaveCSS('opacity', '0');
    const before = await places(page);
    await tab(page, 'Lamp room').click();
    await inRoom(page, 'Lamp room');
    await tab(page, 'Ground floor').click();
    await inRoom(page, 'Ground floor');
    await sign(page, 'Lessons').click({ trial: true });
    await go(page).click({ trial: true });
    arrive_();
    await expect(page.locator('.hall-room > .place-picture img')).toHaveCSS('opacity', '1');
    await expect(cutOut(page)).toHaveCSS('opacity', '1');
    expect(await places(page)).toEqual(before);
  });

  test('pictures that never come leave a working hall', async ({ page }) => {
    await page.route(ROOMS, (route) => route.abort());
    await arrive(page, TRIAL);
    await expect(cutOut(page)).toHaveCSS('opacity', '0');
    await expect(lamps(page)).toHaveAccessibleName(/lamps lit/);
    await tab(page, 'Lamp room').click();
    await inRoom(page, 'Lamp room');
    await expect(room(page).getByRole('button')).toHaveCount(3);
    await tab(page, 'Ground floor').click();
    await sign(page, 'Lessons').click();
    await expect(page.getByRole('tablist', { name: 'Rooms' })).toHaveCount(0);
  });
});

/** Text drawn smaller than 12 px (or its own floor in `floors`: selector, px); words only for
 * screen readers don't count. */
const small = (page: Page, floors: (readonly [string, number])[] = []) =>
  page.evaluate((floors) => {
    const found: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      const words = node.textContent?.trim();
      if (!el || !words || !el.checkVisibility({ checkVisibilityCSS: true })) continue;
      // As drawn: the font's size through every scale on the way (a viewBox, a transform).
      let scale = 1;
      let up: Element | null = el;
      if (el instanceof SVGGraphicsElement) {
        const m = el.getCTM();
        if (m) scale = Math.hypot(m.c, m.d);
        up = el.ownerSVGElement;
      }
      for (; up; up = up.parentElement) {
        const { transform, scale: own } = getComputedStyle(up);
        if (transform !== 'none') {
          const m = new DOMMatrix(transform);
          scale *= Math.hypot(m.c, m.d);
        }
        if (own !== 'none') scale *= parseFloat(own.split(' ')[1] ?? own);
      }
      let clipped = false;
      for (let up: Element | null = el; up; up = up.parentElement)
        if (getComputedStyle(up).clip !== 'auto') clipped = true;
      const size = parseFloat(getComputedStyle(el).fontSize) * scale;
      const floor = floors.find(([selector]) => el.matches(selector))?.[1] ?? 12;
      if (!clipped && size < floor - 0.01) found.push(`${words}: ${size}px`);
    }
    return found;
  }, floors);

// The issue's "no text under 12 px" (#1013). One line a screen: its address, and how far along.
const READABLE = [
  ['the Signal Tower', '/signal-tower', morseSeed(MORSE_ROAD.length - 1) as object],
  ['the Caravanserai', '/caravanserai', arabicSeed(ARABIC_ROAD.length - 1) as object],
] as const;
const SIZES = [
  [320, 568],
  [360, 640],
  [390, 844],
  [412, 839],
  [768, 1024],
  [1280, 720],
  [1920, 1080],
  [740, 360],
  [568, 320],
] as const;

for (const [name, path, state] of READABLE)
  test(`no text in ${name} is drawn under 12 px at any size (#1013)`, async ({ page }) => {
    await signedIn(page, [], [], state);
    await page.goto(path);
    // Go comes with the road, so the screen's words are all there.
    const ready = page.getByRole('button', { name: 'Go', exact: true });
    await expect(ready.or(page.getByRole('link', { name: 'Go', exact: true }))).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const rooms = await page.getByRole('tab').all();
    expect(rooms).toHaveLength(2);
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      for (const room of rooms) {
        await room.click();
        await page.evaluate(
          () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
        );
        expect.soft(await small(page), `${width}×${height}`).toEqual([]);
      }
    }
  });

/** Friends' names may be 11 px: the minimum of rule 2 in docs/design/redrawn-v0/square-layout.md,
 * and what a small phone draws. */
const SQUARE_FLOORS = [['.city__friend-name', 11]] as const;
/** As useStage.ts has it: there the dock stands in for the Quests button. */
const upright = (width: number, height: number) => width < 900 && height > width;
const frames = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

// Far along both roads, with every spot on the square taken by a friend.
test('no text on the square is drawn under 12 px at any size (#1013)', async ({ page }) => {
  const friends = Array.from({ length: 8 }, (_, i) =>
    friendCard(`00000000-0000-0000-0000-0000000000f${i}`, `Friend number ${i + 1}`),
  );
  await player(
    page,
    {
      morse: morseSeed(MORSE_ROAD.length - 1) as object,
      arabic: arabicSeed(ARABIC_ROAD.length - 1) as object,
    },
    { fellowship: { friends } },
  );
  await page.goto('/');
  // Go comes with the roads, the names with the Fellowship, the picture last.
  await expect(page.getByRole('link', { name: 'Go', exact: true })).toBeVisible();
  await expect(page.locator('.city__friend-name').first()).toBeVisible();
  await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await frames(page);
    // A phone held sideways seats only the back four.
    await expect(page.locator('.city__friend-name')).toHaveCount(height <= 500 ? 4 : 8);
    expect.soft(await small(page, [...SQUARE_FLOORS]), `${width}×${height}`).toEqual([]);
    // The Quests list, behind its button on a computer.
    const quests = page.getByRole('button', { name: /\d quests?$/ });
    await expect(quests).toBeVisible({ visible: !upright(width, height) });
    if (!upright(width, height)) {
      await quests.click();
      await expect(page.getByRole('heading', { name: 'Quests' })).toBeVisible();
      expect.soft(await small(page, [...SQUARE_FLOORS]), `${width}×${height}, quests`).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(quests).toHaveAttribute('aria-expanded', 'false');
    }
  }
});

// A new player, whom Nour is still showing around: the “New” mark is on a sign and on the dock.
test('the New mark on the square is drawn at 12 px at least at any size (#1013)', async ({
  page,
}) => {
  await player(page, {}, { guideSeen: ['welcome'] });
  await page.goto('/');
  await page.getByRole('button', { name: 'Got it' }).click();
  const sign = page.locator('.city__plaque:has(.city__new)');
  await expect(sign).toHaveCount(1);
  await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await frames(page);
    // Upright, a sign out of the view hides.
    await sign.evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));
    await expect(sign.locator('.city__new')).toBeVisible();
    await expect(page.locator('.city__dockitem .city__new')).toBeVisible({
      visible: upright(width, height),
    });
    expect.soft(await small(page, [...SQUARE_FLOORS]), `${width}×${height}`).toEqual([]);
  }
});

// The ring reaches past the chapter's name, over the next step's line under it (#1013).
for (const [name, path, state] of READABLE)
  test(`the focus ring on the chapter’s name in ${name} stops above the next step`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await signedIn(page, [], [], state);
    await page.goto(path);
    const chapter = page.locator('.hall-next__chapter');
    await expect(chapter).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Tab');
      if (await chapter.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(chapter).toBeFocused();
    await expect(chapter).toHaveCSS('outline-color', 'rgb(255, 246, 220)'); // cream on the wood
    for (const width of [320, 360, 412]) {
      await page.setViewportSize({ width, height: 640 });
      const clear = await chapter.evaluate((el) => {
        const { outlineStyle, outlineOffset, outlineWidth } = getComputedStyle(el);
        const ring = parseFloat(outlineOffset) + parseFloat(outlineWidth);
        const line = document.querySelector('.hall-next__line') as Element;
        const gap = line.getBoundingClientRect().top - el.getBoundingClientRect().bottom;
        return outlineStyle === 'none' ? null : gap - ring;
      });
      expect(clear, `${width}`).not.toBeNull();
      expect(clear, `${width}`).toBeGreaterThanOrEqual(-0.01);
    }
  });

/** Signs that something else is drawn over, at any of a grid of points. */
const covered = (signs: Locator) =>
  signs.evaluateAll((all) =>
    all.flatMap((el) => {
      const r = el.getBoundingClientRect();
      for (const fx of [0.04, 0.5, 0.96])
        for (const fy of [0.04, 0.5, 0.96]) {
          const on = document.elementFromPoint(r.x + r.width * fx, r.y + r.height * fy);
          if (!el.contains(on)) return [`${el.textContent} at ${fx},${fy}: ${on?.className}`];
        }
      return [];
    }),
  );

async function laidOut(page: Page, width: number, height: number) {
  await page.evaluate(() => document.fonts.ready);
  expect(await small(page), 'text under 12 px').toEqual([]);
  const signs = room(page).getByRole('button');
  const boxes = await signs.evaluateAll((all) =>
    all.map((el) => {
      const r = el.getBoundingClientRect();
      return { name: el.textContent, x: r.x, y: r.y, w: r.width, h: r.height };
    }),
  );
  expect(boxes.length).toBeGreaterThanOrEqual(2);
  for (const [i, a] of boxes.entries())
    for (const b of boxes.slice(i + 1))
      expect(
        a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y,
        `${a.name} overlaps ${b.name}`,
      ).toBe(true);
  expect(await covered(signs), 'signs under a bar or each other').toEqual([]);
  // The bars stay inside what the frame says they cover (layout.ts's clearArea).
  const clear =
    width >= 600 ? { top: 76, bottom: 104 } : { top: 117, bottom: width < 360 ? 142 : 114 };
  for (const [name, thing] of [
    ['the way back', toSquare(page)],
    ['the switch', page.getByRole('tablist', { name: 'Rooms' })],
    ['the rank', rankButton(page)],
  ] as const) {
    const box = await thing.boundingBox();
    expect((box?.y ?? Infinity) + (box?.height ?? 0), name).toBeLessThanOrEqual(clear.top + 0.5);
  }
  // Go's parent is the bar.
  const bar = await go(page).locator('..').boundingBox();
  expect(bar?.y ?? 0, 'the next step’s bar').toBeGreaterThanOrEqual(height - clear.bottom - 0.5);

  const over = await page.evaluate(() => ({
    wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    tall: document.documentElement.scrollHeight - innerHeight,
  }));
  expect(over, 'scrolls sideways, or taller than one screen').toEqual({ wide: 0, tall: 0 });
}

test.describe('the rooms fit the screen (#1005)', () => {
  for (const [width, height, project] of [
    [360, 640, 'phone'],
    [412, 839, 'phone'],
    [1280, 720, 'desktop'],
  ] as const)
    for (const [name, state] of [
      ['a new player', null],
      ['a trial waiting', TRIAL],
      // The longest next-step line on the road.
      ['the longest next step', morseSeed(MORSE_ROAD.length - 1) as object],
    ] as const)
      test(`at ${width}x${height}, ${name}`, async ({ page }) => {
        test.skip(test.info().project.name !== project, `${width} px is the ${project}'s`);
        await page.setViewportSize({ width, height });
        await arrive(page, state);
        for (const at of ['Ground floor', 'Lamp room'] as const) {
          await tab(page, at).click();
          await inRoom(page, at);
          await laidOut(page, width, height);
        }
      });

  // Each room with all it can lay on its picture: nine lamps and the open gate downstairs; the
  // open door, the spark and the great lamp upstairs. 1366 × 657 is a low laptop window (#1189).
  // `text`: the browser's text size in px, 16 is usual.
  for (const [width, height, text = 16] of [
    [360, 640],
    [360, 640, 32],
    [390, 664],
    [412, 640],
    [412, 839],
    [640, 360],
    [915, 412],
    [1280, 720],
    [1366, 657],
  ] as const)
    test(`at ${width}x${height}, text ${text}px, no bar lies on a sign, a lamp or a cut-out`, async ({
      page,
    }) => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Page.setFontSizes', { fontSizes: { standard: text } });
      await page.setViewportSize({ width, height });
      for (const [at, state, cuts] of [
        ['Ground floor', LAST_TRIAL, 11],
        ['Lamp room', OPERATOR, 3],
      ] as const) {
        await arrive(page, state);
        await tab(page, at).click();
        await inRoom(page, at);
        // The room’s own: the shelf’s small pictures carry them too.
        const cutouts = page.locator('.hall-cut:not(.hall-shelf *) img');
        await expect(cutouts).toHaveCount(cuts);
        await expect
          .poll(() =>
            cutouts.evaluateAll((all) => all.every((i) => i.getBoundingClientRect().height)),
          )
          .toBe(true);
        await page.evaluate(() => document.fonts.ready);
        const under = await page.evaluate(() => {
          type Box = { left: number; top: number; right: number; bottom: number };
          // A cut-out's file has a clear margin: what is drawn is what counts.
          const drawn = (img: HTMLImageElement): Box => {
            const canvas = document.createElement('canvas');
            const w = (canvas.width = img.naturalWidth);
            const h = (canvas.height = img.naturalHeight);
            const paint = canvas.getContext('2d') as CanvasRenderingContext2D;
            paint.drawImage(img, 0, 0);
            const data = paint.getImageData(0, 0, w, h).data;
            const xs: number[] = [];
            const ys: number[] = [];
            for (let y = 0; y < h; y++)
              for (let x = 0; x < w; x++)
                if ((data[(y * w + x) * 4 + 3] ?? 0) > 32) {
                  xs.push(x);
                  ys.push(y);
                }
            const r = img.getBoundingClientRect();
            const least = (all: number[]) => all.reduce((a, b) => Math.min(a, b));
            const most = (all: number[]) => all.reduce((a, b) => Math.max(a, b)) + 1;
            return {
              left: r.left + (least(xs) / w) * r.width,
              top: r.top + (least(ys) / h) * r.height,
              right: r.left + (most(xs) / w) * r.width,
              bottom: r.top + (most(ys) / h) * r.height,
            };
          };
          // The shelf (#1295) shows a band of the picture: what is outside it is not seen.
          const seen = (b: Box): Box => {
            if (!document.querySelector('.hall-frame--shelf')) return b;
            const r = (document.querySelector('.hall-room') as Element).getBoundingClientRect();
            return {
              left: Math.max(b.left, r.left),
              top: Math.max(b.top, r.top),
              right: Math.min(b.right, r.right),
              bottom: Math.min(b.bottom, r.bottom),
            };
          };
          const things = [...document.querySelectorAll<HTMLElement>('.hall-sign, .hall-thing')]
            .map((e) => ({ name: e.textContent, box: e.getBoundingClientRect() as Box }))
            .concat(
              [
                ...document.querySelectorAll<HTMLImageElement>('.hall-cut:not(.hall-shelf *) img'),
              ].map((i) => ({
                name: i.src,
                box: seen(drawn(i)),
              })),
            );
          // The next step's bar is Go's parent.
          const bars = [
            ...document.querySelectorAll(
              '.hall-frame__top .back, .hall-frame__rank, .hall-switch, .hall-next',
            ),
          ].map((e) => ({ name: e.textContent, box: e.getBoundingClientRect() }));
          return things.flatMap(({ name, box: a }) =>
            bars
              .filter(
                ({ box: b }) =>
                  a.left < b.right - 0.5 &&
                  b.left < a.right - 0.5 &&
                  a.top < b.bottom - 0.5 &&
                  b.top < a.bottom - 0.5,
              )
              .map((bar) => `${name} under ${bar.name}`),
          );
        });
        expect(under, at).toEqual([]);
      }
    });

  test('the longest rank does not push the top bar down (from playing #1002)', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 900 });
    await arrive(page, END);
    await expect(rankButton(page)).toContainText('Ghost of the Ether');
    const box = await rankButton(page).boundingBox();
    expect((box?.y ?? Infinity) + (box?.height ?? 0)).toBeLessThanOrEqual(76);
  });

  test('in high contrast the next step’s sign still stands out (from playing #1002)', async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await arrive(page);
    // The lines and weights each sign is drawn with; high contrast throws the colors away.
    const drawn = (s: Locator) =>
      s.evaluate((el) =>
        [el, ...el.querySelectorAll('span')]
          // Not the words for screen readers: the next step has one more of those.
          .filter((part) => getComputedStyle(part).clip === 'auto')
          .map((part) => {
            const c = getComputedStyle(part);
            return `${c.borderTopStyle} ${c.borderTopWidth} ${c.outlineStyle} ${c.outlineWidth} ${c.textDecorationLine} ${c.fontWeight}`;
          })
          .join('|'),
      );
    expect(await drawn(sign(page, 'Lessons'))).not.toBe(
      await drawn(sign(page, 'Instant Recognition')),
    );
  });
});

/** WCAG 2.2 A and AA, as accessibility.spec.ts runs it. */
async function problems(page: Page): Promise<string[]> {
  await page.waitForLoadState('networkidle');
  // Half faded or grown in, axe reads the words as standing on the bare ground.
  await expect(page.locator('.place-picture img')).toHaveCSS('opacity', '1');
  // Not the panel's scroll-driven edge (dialog-more), which never finishes.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.timeline === document.timeline)
        .map((a) => a.finished),
    ),
  );
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')}`),
  );
}

test.describe('the rooms and their panels pass axe (#1005)', () => {
  for (const [name, state] of [
    ['a new player', null],
    ['a trial waiting', TRIAL],
  ] as const)
    test(name, async ({ page }) => {
      await arrive(page, state);
      for (const at of ['Ground floor', 'Lamp room'] as const) {
        await tab(page, at).click();
        await inRoom(page, at);
        expect(await problems(page), at).toEqual([]);
      }
      const panels: [string, Locator][] = [
        ['your rank', rankButton(page)],
        ['the story', chapterButton(page)],
        ['a locked sign', sign(page, 'Codebook')],
      ];
      for (const [what, opener] of panels) {
        await opener.click();
        await expect(page.getByRole('dialog')).toBeVisible();
        expect(await problems(page), what).toEqual([]);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
    });
});
