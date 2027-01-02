/*
 * The two halls on an upright phone (#1295): the room fills the screen, the things are the
 * buttons with a small name tag under each, and a shelf takes over where the tags don't fit.
 *
 * Found by role and name. The hooks the build provides, the only ones used:
 * - a station's button keeps `data-station="<id>"`, the id in places.json (and gate, trial);
 * - its name tag is `.hall-tag`, inside that button, in the room's tabpanel;
 * - the shelf is `.hall-shelf`, with one `data-station` button for each of the room's stations;
 * - your own figure is an image named "Your character", as on the square;
 * - the next step's bar stays `.hall-next`, its round icon `.hall-sign__badge`.
 * Each test sets its own phone.
 * Where a thing is drawn comes from places.json's tall pictures.
 */
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { deckWord, lessonWord, signedIn, type ContentRow } from './fake-supabase.ts';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };
import places from '../../src/assets/places/places.json' with { type: 'json' };

// ---------------------------------------------------------------- players

const LESSON_ROWS = ['بيت', 'تين', 'أنا', 'بنت', 'نبي', 'يابا', 'بنّ', 'تبن', 'باب', 'بابا'].map(
  (arabic, i) => lessonWord(i + 1, arabic, `word ${i + 1}`),
);
const WORD_ROWS = (pack.items[0]?.data.words ?? []).slice(0, 8).map((w, i) => ({
  ...deckWord(
    i + 1,
    ['نعم', 'لا', 'شكرا', 'عفوا', 'آسف', 'مرحبا', 'صباح', 'أهلا'][i] ?? 'كلمة',
    w.gloss,
  ),
  item_id: w.deck,
}));
const atStep = (id: string) => {
  const n = ARABIC_ROAD.findIndex((s) => s.id === id);
  if (n < 0) throw new Error(`the road has no step ${id}`);
  return arabicSeed(n) as object;
};

const AT_DOOR = {
  lesson: 1,
  streak: 0,
  done: false,
  sessions: 1,
  met: ['alef', 'beh', 'teh', 'noon', 'yeh']
    .map((l) => `letter:${l}`)
    .concat('mark:fatha', 'mark:kasra', 'mark:damma'),
};
const KOCH = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
const ALL = { unlocked: 41, met: [...KOCH] };
const OPERATOR = {
  ...ALL,
  trials: [1, 2, 3, 4, 5],
  sending: { drills: 20, ditMs: 80 },
  rankTrials: ['lamp-signal', 'far-station'],
  ranks: ['listener', 'keyer', 'operator'],
};
const LAST_TRIAL = { ...ALL, trials: [1, 2, 3, 4] };

// ---------------------------------------------------------------- rooms and things

type Hall = 'inn' | 'tower';
const HALLS: Record<Hall, { path: string; rooms: readonly string[] }> = {
  inn: { path: '/caravanserai', rooms: ['Courtyard', 'Common room'] },
  tower: { path: '/signal-tower', rooms: ['Ground floor', 'Lamp room'] },
};
type Room = 'Courtyard' | 'Common room' | 'Ground floor' | 'Lamp room';
const hallOf = (room: Room): Hall => (HALLS.inn.rooms.includes(room) ? 'inn' : 'tower');

type Place = 'court' | 'common' | 'ground' | 'lamp';
/** A thing's box in its place's tall picture. */
function boxOf(place: Place, id: string): number[] {
  const picture = places[place].pictures.find((p) => p.height > p.width);
  const box = (picture?.boxes as Record<string, number[]> | undefined)?.[id];
  if (!box) throw new Error(`places.json has no box for ${id} in ${place}`);
  return box;
}
/** Each thing's box in its tall picture. The courtyard's arch has none: around its doorway. */
const THINGS: [title: RegExp, box: number[]][] = [
  [/^The scribe’s table$/, boxOf('court', 'scribe')],
  [/^The slate$/, boxOf('court', 'slate')],
  [/^The fountain$/, boxOf('court', 'fountain')],
  [/^The echo well$/, boxOf('court', 'well')],
  [/^(The Stranger at the Gate|(Read )?The Painted Sign)$/, [350, 484, 430, 604]],
  [/^Coffee corner$/, boxOf('common', 'coffee')],
  [/^The storyteller$/, boxOf('common', 'storyteller')],
  [/^The innkeeper’s table$/, boxOf('common', 'innkeeper')],
  [/^The singer’s corner$/, boxOf('common', 'singer')],
  [/^Face /, boxOf('ground', 'gateway')],
  [/^Lessons$/, boxOf('ground', 'lessons')],
  [/^Instant Recognition$/, boxOf('ground', 'instant')],
  [/^Codebook$/, boxOf('lamp', 'codebook')],
  [/^Sending$/, boxOf('lamp', 'sending')],
  [/^Radio Room$/, boxOf('lamp', 'radio')],
];
const thingOf = (title: string) => THINGS.find(([name]) => name.test(title))?.[1];

// ---------------------------------------------------------------- the page

const rooms = (page: Page) => page.getByRole('tablist', { name: 'Rooms' });
const tab = (page: Page, room: Room) => rooms(page).getByRole('tab', { name: new RegExp(room) });
const station = (page: Page, title: string) =>
  page.getByRole('button', { name: new RegExp(`^${title}\\b`) });
const wayBack = (page: Page) => page.getByRole('button', { name: /^← / });
const chapter = (page: Page) => page.getByRole('button', { name: /^Chapter\s\d+: / });

/** Fonts and pictures in, and nothing moving: what a player then looks at. */
const settled = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    let last = '';
    for (let i = 0; i < 90; i++) {
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const imgs = [...document.querySelectorAll('img')];
      const now = [...document.querySelectorAll('button, a, img')]
        .map((e) => JSON.stringify(e.getBoundingClientRect()))
        .join();
      if (now === last && imgs.every((img) => img.complete)) return;
      last = now;
    }
  });

/** Sets the text size a player sets in the browser, which `em` in a media query follows. */
async function textSizer(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  return (px: number) => cdp.send('Page.setFontSizes', { fontSizes: { standard: px } });
}

let visits = 0;
async function enter(
  page: Page,
  room: Room,
  state: object | null,
  rows: ContentRow[] = LESSON_ROWS,
) {
  await signedIn(page, [], [], state, rows);
  // The app keeps the content it has read while its version stays: each visit's rows are new.
  const version = new Date(Date.UTC(2026, 10, 1, 0, 0, ++visits)).toISOString();
  await page.route(/content_items\?select=updated_at/, (route) =>
    rows.length
      ? route.fulfill({
          json: [{ updated_at: version }],
          headers: {
            'Content-Range': `0-0/${rows.length}`,
            'Access-Control-Expose-Headers': 'Content-Range',
          },
        })
      : route.fallback(),
  );
  await page.goto(HALLS[hallOf(room)].path);
  await tab(page, room).click();
  await expect(tab(page, room)).toHaveAttribute('aria-selected', 'true');
  await settled(page);
}

interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}
const overlap = (a: Box, b: Box) =>
  a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;

/** The screen as a player sees it. Words only for screen readers don't count as drawn. */
const look = (page: Page) =>
  page.evaluate(() => {
    const box = (e: Element) => {
      const r = e.getBoundingClientRect();
      return { l: r.left, t: r.top + scrollY, r: r.right, b: r.bottom + scrollY };
    };
    const drawn = (e: Element) => {
      if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
      for (let up: Element | null = e; up; up = up.parentElement)
        if (getComputedStyle(up).clip !== 'auto') return false;
      const r = e.getBoundingClientRect();
      return r.width > 2 && r.height > 2;
    };
    const texts = (root: Element) => {
      const found: { words: string; el: Element }[] = [];
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode())
        if (n.textContent?.trim() && n.parentElement && drawn(n.parentElement))
          found.push({ words: n.textContent, el: n.parentElement });
      return found;
    };
    const words = (root: Element) =>
      texts(root)
        .map((t) => t.words)
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
    const mine = (e: Element, x: number, y: number) => e.contains(document.elementFromPoint(x, y));
    const paints = (e: Element) => {
      const s = getComputedStyle(e);
      return (
        !/^(transparent|rgba\(.*, 0\))$/.test(s.backgroundColor) ||
        s.backgroundImage !== 'none' ||
        s.borderImageSource !== 'none'
      );
    };

    const stations = [
      ...document.querySelectorAll('[role="tabpanel"] button, .hall-shelf button[data-station]'),
    ]
      .filter(drawn)
      .map((b) => {
        const tag = b.querySelector('.hall-tag');
        const cut = (root: Element) =>
          [root, ...root.querySelectorAll('*')].some(
            (e) =>
              drawn(e) &&
              getComputedStyle(e).overflow !== 'visible' &&
              (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1),
          ) ||
          texts(root).some(({ el }) => {
            const t = el.getBoundingClientRect();
            const o = root.getBoundingClientRect();
            return t.left < o.left - 1 || t.right > o.right + 1;
          });
        const t = tag && drawn(tag) ? tag.getBoundingClientRect() : null;
        return {
          title: ((b.textContent ?? '').split('.')[0] ?? '').replace(/\s+/g, ' ').trim(),
          id: b.getAttribute('data-station'),
          box: box(b),
          words: words(b),
          cut: cut(b),
          onShelf: !!b.closest('.hall-shelf'),
          picture: [...b.querySelectorAll('*')].some((e) => {
            const p = e.getBoundingClientRect();
            return (
              p.width >= 16 &&
              p.height >= 16 &&
              drawn(e) &&
              (e.matches('img, svg, canvas, picture') ||
                getComputedStyle(e).backgroundImage !== 'none')
            );
          }),
          tag: tag &&
            t && {
              box: box(tag),
              words: words(tag),
              cut: cut(tag),
              uncovered: (
                [
                  [t.left + 4, t.top + 4],
                  [t.right - 4, t.top + 4],
                  [t.left + t.width / 2, t.top + t.height / 2],
                  [t.left + 4, t.bottom - 4],
                  [t.right - 4, t.bottom - 4],
                ] as const
              ).every(([x, y]) => mine(b, x, y)),
            },
        };
      });

    const shelf = document.querySelector('.hall-shelf');
    const named = (name: string, e: Element | null | undefined) =>
      e && drawn(e) ? [{ name, box: box(e) }] : [];
    const buttons = [...document.querySelectorAll('a, button')];
    const bar = document.querySelector('.hall-next');
    const rankButton = buttons.find((e) => e.textContent?.startsWith('Your rank'));
    const bars = [
      ...named(
        'Square',
        buttons.find((e) => e.textContent?.trim() === '← Square'),
      ),
      ...named('the room switch', document.querySelector('[role="tablist"]')),
      ...named('the rank', rankButton),
      ...named('the next step’s bar', bar),
      ...named('the message icon', document.querySelector('.hall-frame .message-icon')),
    ];

    // Open room: what is neither a bar, a tag, a panel nor a painted sign.
    let points = 0;
    let open = 0;
    for (let x = 3; x < document.documentElement.clientWidth; x += 6)
      for (let y = 3; y < innerHeight; y += 6) {
        points++;
        const covered = document.elementsFromPoint(x, y).some((e) => {
          if (
            e.closest(
              '.hall-tag, .hall-next, .hall-shelf, .wood-board, [role="dialog"], [role="tablist"]',
            )
          )
            return true;
          const button = e.closest('a, button');
          if (!button) return false;
          return !button.closest('[role="tabpanel"]') || paints(e);
        });
        if (!covered) open++;
      }

    const figure = document.querySelector('[aria-label="Your character"]');
    const picture = [...document.querySelectorAll('img')].find((img) =>
      /\/(court|common|ground|lamp)-780-/.test(img.currentSrc),
    );
    const scrolls = [...document.querySelectorAll('*')].filter(
      (e) =>
        /auto|scroll/.test(getComputedStyle(e).overflowY) &&
        e.clientHeight > 1 &&
        e.scrollHeight > e.clientHeight + 1,
    );
    return {
      stations,
      bars,
      open: Math.round((100 * open) / points),
      wide: document.documentElement.scrollWidth,
      high: document.documentElement.scrollHeight,
      scrolls: scrolls.map((e) => e.className),
      shelf: shelf ? box(shelf) : null,
      rankWords: rankButton ? words(rankButton) : '',
      badge: [...(bar?.querySelectorAll('.hall-sign__badge') ?? [])].some(drawn),
      figure: figure && drawn(figure) ? box(figure) : null,
      picture: picture ? box(picture) : null,
    };
  });
type Seen = Awaited<ReturnType<typeof look>>;

/** A thing's box on the screen, the picture drawn where it is. */
function thingOn(seen: Seen, title: string): Box | undefined {
  const at = thingOf(title);
  const p = seen.picture;
  if (!at || !p) return;
  const [x0, y0, x1, y1] = at as [number, number, number, number];
  const k = (p.r - p.l) / 780;
  return { l: p.l + x0 * k, t: p.t + y0 * k, r: p.l + x1 * k, b: p.t + y1 * k };
}

/** Faults said once, with the places they were seen at. */
function faults() {
  const seen = new Map<string, string[]>();
  return {
    add(where: string, fault: string) {
      seen.set(fault, [...(seen.get(fault) ?? []), where]);
    },
    all: () =>
      [...seen].map(
        ([fault, at]) => `${fault}  [${at.length} of them, e.g. ${at.slice(0, 2).join('; ')}]`,
      ),
  };
}

const middle = (b: Box) => [(b.l + b.r) / 2, (b.t + b.b) / 2] as const;
const appears = (what: Locator) =>
  what.waitFor({ state: 'visible', timeout: 3000 }).then(
    () => true,
    () => false,
  );

/** A finger on the middle of a box on the screen. */
const tap = (page: Page, at: Box) => page.touchscreen.tap(...middle(at));

/** A finger on a station's name tag, if it has one. */
async function tapTag(page: Page, button: Locator) {
  const tag = button.locator('.hall-tag');
  const b = (await tag.count()) ? await tag.boundingBox() : null;
  if (b) await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  return !!b;
}

async function tapThing(page: Page, title: string) {
  const thing = thingOn(await look(page), title);
  if (!thing) return false;
  // The part of it on the screen (the scribe's table runs off the left edge).
  await tap(page, { ...thing, l: Math.max(thing.l, 0) });
  return true;
}

/** It opened what it should, and the way back leads to the hall again. */
async function opened(page: Page, signal: Locator, what: string, found: string[]) {
  if (!(await appears(signal))) found.push(`${what}: did not open it`);
  if (await page.getByRole('dialog').count()) await page.keyboard.press('Escape');
  else if (!(await rooms(page).count())) await wayBack(page).click();
  await expect(rooms(page)).toBeVisible();
  await settled(page);
}

// ---------------------------------------------------------------- the checks

const PHONE = { hasTouch: true, isMobile: true };
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });

test.describe('on a short phone', () => {
  test.use({ ...PHONE, viewport: { width: 375, height: 553 } });

  // Adam, on his iPhone: the buttons took over the page and hid the room (#1295).
  test('the room fills the screen, every tag whole and clear', async ({ page }) => {
    test.setTimeout(60_000);
    const [width, height] = [375, 553];
    const found = faults();
    for (const [room, state] of [
      ['Courtyard', atStep('stranger-at-the-gate')],
      ['Common room', null],
      ['Ground floor', LAST_TRIAL],
      ['Lamp room', OPERATOR],
    ] as const) {
      await enter(page, room, state, WORD_ROWS);
      const seen = await look(page);
      const bad = (fault: string) => found.add(room, fault);
      const onScreen = (b: Box) =>
        b.l >= -0.5 && b.t >= -0.5 && b.r <= width + 0.5 && b.b <= height + 0.5;
      if (seen.high > height || seen.wide > width || seen.scrolls.length) bad('it scrolls');
      if (seen.open < 70) bad(`under 70% of the screen is open room (${seen.open}%)`);
      if (seen.shelf) bad('the shelf is out where the tags fit');
      if (seen.bars.length < 4) bad('a bar is missing');
      const top = seen.bars.slice(0, 3).map((b) => middle(b.box)[1]);
      if (Math.max(...top) - Math.min(...top) > 14) bad('the top is more than one row');
      if (seen.bars[3] && seen.bars[3].box.b < height - 24) bad('the bar is not at the bottom');
      if (seen.rankWords) bad('the rank is spelled out, not only its flag');
      if (seen.badge) bad('the next step’s bar still has its round icon');
      if (!seen.figure) bad('your figure is not in the room');
      else {
        const me = seen.figure;
        if (!onScreen(me) || seen.bars.some((b) => overlap(b.box, me)))
          bad('your figure is off the screen or under a bar');
      }
      expect(seen.stations.length, room).toBeGreaterThanOrEqual(2);
      for (const [i, s] of seen.stations.entries()) {
        if (s.box.r - s.box.l < 43.5 || s.box.b - s.box.t < 43.5) bad(`${s.title}: under 44 px`);
        for (const o of seen.stations.slice(i + 1))
          if (overlap(s.box, o.box)) bad(`${s.title} overlaps ${o.title}`);
        if (!s.tag) {
          bad(`${s.title}: no name tag`);
          continue;
        }
        const { box, words, cut, uncovered } = s.tag;
        if (!s.title.endsWith(words) || !words) bad(`${s.title}: its tag says “${words}”`);
        if (!onScreen(box)) bad(`${s.title}: tag off the screen`);
        if (cut) bad(`${s.title}: tag cut`);
        if (!uncovered) bad(`${s.title}: something lies over its tag`);
        for (const b of seen.bars) if (overlap(box, b.box)) bad(`${s.title}: tag under ${b.name}`);
        for (const o of seen.stations.slice(i + 1))
          if (o.tag && overlap(box, o.tag.box)) bad(`${s.title}: tag on ${o.title}’s`);
        if (seen.figure && overlap(box, seen.figure)) bad(`${s.title}: tag on your figure`);
        const thing = thingOn(seen, s.title);
        if (thing && (middle(box)[1] <= middle(thing)[1] || box.l > thing.r || box.r < thing.l))
          bad(`${s.title}: tag not under its thing`);
      }
    }
    expect(found.all()).toEqual([]);
  });
});

test.describe('by finger', () => {
  test.use({ ...PHONE, viewport: { width: 390, height: 664 } });

  test('a thing, a tag and the gate’s arch open their stations; a locked one says what opens it', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const found: string[] = [];

    await enter(page, 'Courtyard', AT_DOOR);
    if (!(await tapThing(page, 'The slate'))) found.push('The slate: no picture to tap');
    await opened(page, heading(page, 'Trace the letter'), 'The slate: a tap on the thing', found);
    if (!(await tapTag(page, station(page, 'The fountain')))) found.push('The fountain: no tag');
    await opened(page, heading(page, 'Which letter?'), 'The fountain: a tap on its tag', found);

    // The finale's gate: by its tag and by the arch painted behind it.
    await enter(page, 'Courtyard', atStep('stranger-at-the-gate'), WORD_ROWS);
    const gate = station(page, 'The Stranger at the Gate');
    const signal = page.getByRole('button', { name: 'Go to the gate', exact: true });
    if (!(await tapTag(page, gate))) found.push('the gate: no tag');
    await opened(page, signal, 'the gate: a tap on its tag', found);
    await tapThing(page, 'The Stranger at the Gate');
    await opened(page, signal, 'the gate: a tap on the arch', found);

    await enter(page, 'Lamp room', null);
    const locked = station(page, 'Codebook');
    await expect(locked.locator('.hall-tag svg')).toBeVisible();
    await tapThing(page, 'Codebook');
    const panel = page.getByRole('dialog', { name: 'Codebook' });
    await expect(panel).toContainText('Not open yet');
    await expect(panel).toContainText(/Opens at step 11\s· The Logbook’s Words/);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(locked).toBeFocused();
    expect(found).toEqual([]);
  });
});

test.describe('on the smallest phone, the largest text', () => {
  test.use({ ...PHONE, viewport: { width: 320, height: 568 } });

  test('the shelf takes over, every station whole and tappable', async ({ page }) => {
    test.setTimeout(90_000);
    const width = 320;
    const found = faults();
    const text = await textSizer(page);
    await text(32);
    for (const [room, state] of [
      ['Courtyard', atStep('stranger-at-the-gate')],
      ['Common room', null],
      ['Ground floor', LAST_TRIAL],
      ['Lamp room', null],
    ] as const) {
      await enter(page, room, state, WORD_ROWS);
      const seen = await look(page);
      const bad = (fault: string) => found.add(room, fault);
      if (!seen.shelf) {
        bad('no shelf');
        continue;
      }
      if (seen.wide > width) bad('it scrolls sideways');
      const shelved = seen.stations.filter((s) => s.onShelf);
      if (shelved.length !== seen.stations.length) bad('a station is still on the picture');
      expect(shelved.length, room).toBeGreaterThanOrEqual(2);
      for (const [i, s] of shelved.entries()) {
        if (!s.id) bad(`${s.title}: no data-station`);
        if (!s.words.includes(s.title.replace(/^Face /, ''))) bad(`${s.title}: name not drawn`);
        if (s.cut) bad(`${s.title}: cut`);
        if (!s.picture) bad(`${s.title}: no small picture`);
        if (s.box.l < -0.5 || s.box.r > width + 0.5) bad(`${s.title}: off the side`);
        if (s.box.r - s.box.l < 43.5 || s.box.b - s.box.t < 43.5) bad(`${s.title}: under 44 px`);
        for (const o of shelved.slice(i + 1))
          if (overlap(s.box, o.box)) bad(`${s.title} lies over ${o.title}`);
        for (const b of seen.bars)
          if (overlap(s.box, b.box)) bad(`${s.title} lies under ${b.name}`);
      }
      for (const [i, a] of seen.bars.entries())
        for (const b of seen.bars.slice(i + 1))
          if (overlap(a.box, b.box)) bad(`${a.name} lies over ${b.name}`);
      // Your figure is whole in the room's picture, or not drawn.
      const cut = await page.evaluate(() => {
        const you = document.querySelector('.hall-you svg')?.getBoundingClientRect();
        const room = document.querySelector('.hall-room')?.getBoundingClientRect();
        return !!you && !!room && (you.top < room.top - 1 || you.bottom > room.bottom + 1);
      });
      if (cut) bad('your figure is cut');
      await chapter(page).scrollIntoViewIfNeeded();
      await chapter(page).tap();
      await expect(page.getByRole('dialog'), room).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    expect(found.all()).toEqual([]);

    // A tap on the middle of every station of the fullest room.
    const missed: string[] = [];
    await enter(page, 'Courtyard', atStep('stranger-at-the-gate'), WORD_ROWS);
    for (const title of (await look(page)).stations.map((s) => s.title)) {
      const button = station(page, title);
      await button.scrollIntoViewIfNeeded();
      const b = await button.boundingBox();
      if (b) await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      await opened(page, wayBack(page), title, missed);
    }
    expect(missed).toEqual([]);
  });
});

// Twice the text, both ways a player gets it (#1416, 60 and 95; #1697, 2). The browser’s own
// setting moves the `em` queries, so the shelf takes over; text alone doubled keeps the tags’
// layout, with the rooms’ switch on the top row.
test('390 × 844 at 200% text: Go is on the first screen, and the top row’s words keep apart', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Text alone, on the layout of the usual size.
  await enter(page, 'Courtyard', AT_DOOR);
  await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
  await expect(page.locator('html')).toHaveCSS('font-size', '36px');
  await settled(page);
  for (const word of [
    page.getByRole('link', { name: '← Square' }),
    tab(page, 'Courtyard'),
    tab(page, 'Common room'),
  ]) {
    await expect(word).toBeInViewport({ ratio: 1 });
    // Words that reach past their own button print over the one beside it.
    expect
      .soft(await word.evaluate((e) => e.scrollWidth - e.clientWidth), await word.innerText())
      .toBeLessThanOrEqual(1);
  }

  // What is seen and what Tab reaches come in one order (WCAG 2.4.3).
  const seen = await page.locator('.hall-frame__top').evaluate((top) => {
    const all = [...top.querySelectorAll('a, button')].map((e, i) => {
      const r = e.getBoundingClientRect();
      return { i, x: r.left, y: r.top + r.height / 2, h: r.height };
    });
    return all
      .sort((a, b) => (Math.abs(a.y - b.y) < Math.min(a.h, b.h) / 2 ? a.x - b.x : a.y - b.y))
      .map((e) => e.i);
  });
  expect(seen, 'the top row, as drawn').toEqual(seen.map((_, i) => i));

  // The browser’s setting, from a fresh visit.
  const size = await textSizer(page);
  await size(32);
  await enter(page, 'Courtyard', AT_DOOR);
  const go = page.getByRole('button', { name: 'Go', exact: true });
  await expect(go).toBeVisible();
  await expect(go, 'Go, without a scroll').toBeInViewport({ ratio: 1 });
  // The longest next step, the finale's, too (#1929).
  await enter(page, 'Courtyard', atStep('stranger-at-the-gate'), WORD_ROWS);
  await expect(go, 'the finale’s Go, without a scroll').toBeInViewport({ ratio: 1 });

  // A wider phone draws your figure bigger: the picture keeps the room it needs (#1929).
  await page.setViewportSize({ width: 440, height: 763 });
  await settled(page);
  const headroom = await page.evaluate(() => {
    const you = document.querySelector('.hall-you svg')?.getBoundingClientRect();
    const room = document.querySelector('.hall-room')?.getBoundingClientRect();
    return you && room ? you.top - room.top : null;
  });
  expect(headroom, 'your figure’s top, inside the picture').toBeGreaterThanOrEqual(-1);
});
