/*
 * The two halls on an upright phone (#1295): the room fills the screen, the things are the
 * buttons with a small name tag under each, and a shelf takes over where the tags don't fit.
 * One test per check of the plan (1 to 7 and the 12 px floor of 9), and check 8's numbers.
 *
 * Found by role and name. The hooks the build provides, the only ones used:
 * - a station's button keeps `data-station="<id>"`, the id in places.json (and gate, trial);
 * - its name tag is `.hall-tag`, inside that button, in the room's tabpanel;
 * - the shelf is `.hall-shelf`, with one `data-station` button for each of the room's stations;
 * - your own figure is an image named "Your character", as on the square;
 * - the next step's bar stays `.hall-next`, its round icon `.hall-sign__badge`.
 * Where a thing is drawn comes from places.json's tall pictures.
 */
import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import {
  deckWord,
  GREETINGS,
  lessonWord,
  pathWord,
  signedIn,
  type ContentRow,
  type Extras,
} from './fake-supabase.ts';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';
import { morseSeed } from '../../src/subjects/morse/road.ts';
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
const ECHO_ROWS = ['حسك', 'حشك', 'حسن', 'حكم', 'حشم', 'هسك', 'هشك', 'هسن', 'هكم', 'هشم'].map(
  (arabic, i) => {
    const row = pathWord(i + 1, arabic, `word ${i + 1}`);
    return { ...row, data: { ...row.data, pronunciation: i < 5 ? 'ɧask' : 'hask' } };
  },
);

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
const NOT_MET = { lesson: 4, met: [] };
const GUEST = { lesson: 8, done: true, guest: true, ranks: ['guest'], met: [] };
const SINGER = { ...GUEST, words: { chapter: 6, trials: [2, 3, 4, 5, 6] } };

const KOCH = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
const ALL = { unlocked: 41, met: [...KOCH] };
const AT_THE_KEY = { unlocked: 6, met: [...'KMURES'], runs: 3 };
const OPERATOR = {
  ...ALL,
  trials: [1, 2, 3, 4, 5],
  sending: { drills: 20, ditMs: 80 },
  rankTrials: ['lamp-signal', 'far-station'],
  ranks: ['listener', 'keyer', 'operator'],
};
const LAST_TRIAL = { ...ALL, trials: [1, 2, 3, 4] };

/** New, far along, and a waiting trial, for each hall. Built when a test runs. */
const PLAYERS = {
  inn: () => ({
    new: null,
    finale: atStep('stranger-at-the-gate'),
    'table trial': atStep('trial:2'),
  }),
  tower: () => ({ new: null, 'far along': OPERATOR, 'gate trial': LAST_TRIAL }),
};

// ---------------------------------------------------------------- rooms and things

type Hall = keyof typeof PLAYERS;
const HALLS = {
  inn: { path: '/caravanserai', rooms: ['Courtyard', 'Common room'] },
  tower: { path: '/signal-tower', rooms: ['Ground floor', 'Lamp room'] },
} as const;
type Room = (typeof HALLS)[Hall]['rooms'][number];
const hallOf = (room: Room): Hall =>
  (HALLS.inn.rooms as readonly string[]).includes(room) ? 'inn' : 'tower';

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

/** Upright phones (check 1). */
const UPRIGHT = [
  [390, 664],
  [375, 553],
  [390, 844],
  [412, 839],
  [360, 640],
  // Low and wide, where the bar comes nearest the lowest tags: seen with three lines in it.
  [412, 560],
  [430, 570],
] as const;
/** Where the shelf takes over (check 5): the third number is the browser's text size, 16 usual. */
const SHELF = [
  [320, 568, 16],
  [375, 553, 20],
  [390, 664, 24],
  [390, 664, 32],
  [320, 568, 32],
] as const;

const rooms = (page: Page) => page.getByRole('tablist', { name: 'Rooms' });
const tab = (page: Page, room: Room) => rooms(page).getByRole('tab', { name: new RegExp(room) });
const station = (page: Page, title: string) =>
  page.getByRole('button', { name: new RegExp(`^${title}\\b`) });
const wayBack = (page: Page) => page.getByRole('button', { name: /^← / });
const rank = (page: Page) => page.getByRole('button', { name: /^Your rank:/ });
const chapter = (page: Page) => page.getByRole('button', { name: /^Chapter\s\d+: / });
const go = (page: Page) => page.getByRole('button', { name: 'Go', exact: true });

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

async function size(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await settled(page);
}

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
  extras: Extras = {},
) {
  await signedIn(page, [], [], state, rows, extras);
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
        const r = b.getBoundingClientRect();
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
          uncovered: mine(b, r.left + r.width / 2, r.top + r.height / 2),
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
    const card = document.querySelector('[aria-label^="About "]');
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
      card: card && drawn(card) ? box(card) : null,
      picture: picture ? box(picture) : null,
      small: texts(document.body)
        .filter(({ el }) => parseFloat(getComputedStyle(el).fontSize) < 12)
        .map(({ words, el }) => `${words.trim()} (${getComputedStyle(el).fontSize})`),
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

/** The longest next step a bar holds: words are added until it takes three lines. */
const threeLines = (page: Page) =>
  page.locator('.hall-next__line').evaluate((line) => {
    const rows = () =>
      Math.round(
        line.getBoundingClientRect().height / parseFloat(getComputedStyle(line).lineHeight),
      );
    while (rows() < 3) line.textContent += ' and on';
  });

/** The words of each drawn line of an element, top to bottom. */
const drawnLines = (what: Locator) =>
  what.evaluate((e) => {
    const lines = new Map<number, string[]>();
    const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode())
      for (const word of (n.textContent ?? '').matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(n, word.index);
        range.setEnd(n, word.index + word[0].length);
        const top = Math.round(range.getBoundingClientRect().top);
        lines.set(top, [...(lines.get(top) ?? []), word[0]]);
      }
    return [...lines.keys()].sort((a, b) => a - b).map((top) => lines.get(top)?.join(' ') ?? '');
  });

/**
 * What the room has laid on each station's piece of the picture, and what its thumbnail has there,
 * both as shares of the picture.
 */
const laidOn = (page: Page) =>
  page.evaluate(() => {
    type Picture = { left: number; top: number; width: number; height: number };
    const room = document.querySelector('.hall-room .place-picture img') as HTMLImageElement;
    const tall = room.naturalHeight / room.naturalWidth;
    const at = (e: HTMLImageElement, p: Picture) => {
      const r = e.getBoundingClientRect();
      return {
        src: e.currentSrc.split('/').pop() ?? '',
        x: (r.left + r.width / 2 - p.left) / p.width,
        y: (r.top + r.height / 2 - p.top) / p.height,
        w: r.width / p.width,
        h: r.height / p.height,
      };
    };
    const inRoom = [...document.querySelectorAll<HTMLImageElement>('.hall-room img.hall-spot')].map(
      (e) => at(e, room.getBoundingClientRect()),
    );
    return [...document.querySelectorAll<HTMLElement>('.hall-thing')].map((button) => {
      const frame = button.querySelector('.hall-thing__picture') as HTMLElement;
      const box = frame.getBoundingClientRect();
      const style = getComputedStyle(frame);
      const width = parseFloat(style.backgroundSize);
      const [bx = 0, by = 0] = style.backgroundPosition.split(' ').map(parseFloat);
      const whole = { left: box.left + bx, top: box.top + by, width, height: width * tall };
      const shown = {
        l: -bx / width,
        t: -by / whole.height,
        r: (-bx + box.width) / width,
        b: (-by + box.height) / whole.height,
      };
      const onPiece = (c: ReturnType<typeof at>) =>
        c.x - c.w / 2 < shown.r &&
        c.x + c.w / 2 > shown.l &&
        c.y - c.h / 2 < shown.b &&
        c.y + c.h / 2 > shown.t;
      return {
        id: button.getAttribute('data-station') ?? '',
        room: inRoom.filter(onPiece),
        thumb: [...frame.querySelectorAll('img')]
          .filter((e) => e.checkVisibility() && e.complete && e.naturalWidth > 0)
          .map((e) => at(e, whole))
          .filter(onPiece),
      };
    });
  });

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

const onPhoneOnly = () =>
  test.skip(test.info().project.name !== 'phone', 'upright phones: the phone runs it once');

// ---------------------------------------------------------------- the checks

test('check 10: a change of layout keeps the focus and the picture', async ({ page }) => {
  onPhoneOnly();
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 664 });
  const text = await textSizer(page);
  await text(16);
  await enter(page, 'Common room', null);
  const spot = page.locator('[data-station="innkeeper"]');
  const picture = page.locator('.hall-room img').first();
  const shelf = page.locator('.hall-shelf');
  await picture.evaluate((img) => (img.dataset.kept = 'yes'));
  await spot.focus();

  // Tags to shelf and back, then shelf to sideways.
  for (const [px, width, height, shelved] of [
    [24, 390, 664, 1],
    [16, 390, 664, 0],
    [24, 390, 664, 1],
    [16, 664, 390, 0],
  ] as const) {
    await text(px);
    // A pixel more first: the new text size is taken up with a change of the window.
    await size(page, width, height + 1);
    await size(page, width, height);
    const at = `${width}x${height}, text ${px}px`;
    await expect(shelf, at).toHaveCount(shelved);
    await expect(spot, at).toBeFocused();
    await expect(picture, at).toHaveAttribute('data-kept', 'yes');
  }

  // A locked station's panel, open across the change, still closes onto its station.
  await size(page, 390, 664);
  await spot.press('Enter');
  const panel = page.getByRole('dialog');
  await expect(panel).toBeVisible();
  await text(24);
  await size(page, 390, 665);
  await expect(shelf).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(spot).toBeFocused();
});

test('the hall’s figure wears the player’s own look', async ({ page }) => {
  onPhoneOnly();
  await page.setViewportSize({ width: 390, height: 664 });
  await enter(page, 'Courtyard', null, LESSON_ROWS, { avatar: { skin: 'ebony' } });
  // Ebony's light tone (avatar/looks.ts); the usual figure is sand.
  expect((await page.getByLabel('Your character').innerHTML()).toLowerCase()).toContain('#7e5238');
});

test('check 1: the room fills the screen, every tag whole and clear, on seven phones', async ({
  page,
}) => {
  onPhoneOnly();
  test.setTimeout(180_000);
  const found = faults();
  for (const hall of ['inn', 'tower'] as const)
    for (const [who, state] of Object.entries(PLAYERS[hall]()))
      for (const room of HALLS[hall].rooms) {
        await enter(page, room, state, WORD_ROWS);
        for (const [width, height] of UPRIGHT) {
          await size(page, width, height);
          if (height <= 570 && width > 400) await threeLines(page);
          const at = `${room}, ${who}, ${width}x${height}`;
          const seen = await look(page);
          const bad = (fault: string) => found.add(at, fault);
          const onScreen = (b: Box) =>
            b.l >= -0.5 && b.t >= -0.5 && b.r <= width + 0.5 && b.b <= height + 0.5;
          if (seen.high > height || seen.wide > width || seen.scrolls.length) bad('it scrolls');
          if (seen.open < 70) bad(`${room}: under 70% of the screen is open room (${seen.open}%)`);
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
          expect(seen.stations.length, at).toBeGreaterThanOrEqual(2);
          for (const [i, s] of seen.stations.entries()) {
            if (!s.tag) {
              bad(`${s.title}: no name tag`);
              continue;
            }
            const { box, words, cut, uncovered } = s.tag;
            if (!s.title.endsWith(words) || !words) bad(`${s.title}: its tag says “${words}”`);
            if (!onScreen(box)) bad(`${s.title}: tag off the screen`);
            if (cut) bad(`${s.title}: tag cut`);
            if (!uncovered) bad(`${s.title}: something lies over its tag`);
            for (const b of seen.bars)
              if (overlap(box, b.box)) bad(`${s.title}: tag under ${b.name}`);
            for (const o of seen.stations.slice(i + 1))
              if (o.tag && overlap(box, o.tag.box)) bad(`${s.title}: tag on ${o.title}’s`);
            if (seen.figure && overlap(box, seen.figure)) bad(`${s.title}: tag on your figure`);
            const thing = thingOn(seen, s.title);
            if (thing && (middle(box)[1] <= middle(thing)[1] || box.l > thing.r || box.r < thing.l))
              bad(`${s.title}: tag not under its thing`);
          }
        }
      }
  expect(found.all()).toEqual([]);
});

interface Way {
  room: Room;
  title: string;
  state: object | null;
  opens: (page: Page) => Locator;
  rows?: ContentRow[];
  extras?: Extras;
}
const heading = (name: string) => (page: Page) => page.getByRole('heading', { name, exact: true });
const inn = (room: Room, title: string, state: object, opens: string, rows = LESSON_ROWS) => ({
  room,
  title,
  state,
  opens: heading(opens),
  rows,
});
const WAYS: Way[] = [
  {
    ...inn('Courtyard', 'The scribe’s table', AT_DOOR, ''),
    opens: (page) => page.getByText('The scribe’s table · lesson 1 of'),
  },
  inn('Courtyard', 'The slate', AT_DOOR, 'Trace the letter'),
  inn('Courtyard', 'The fountain', AT_DOOR, 'Which letter?'),
  inn('Courtyard', 'The echo well', AT_DOOR, 'ḥ or h', ECHO_ROWS),
  inn('Common room', 'Coffee corner', NOT_MET, 'At the door', GREETINGS),
  inn('Common room', 'The storyteller', NOT_MET, 'Short words'),
  inn('Common room', 'The innkeeper’s table', GUEST, 'Hello, me and you', WORD_ROWS),
  {
    ...inn('Common room', 'The singer’s corner', SINGER, 'Your songbook', []),
    extras: { song: { songbook: [], songbook_lines: [], songs: [], song_fixes: [] } },
  },
  { room: 'Ground floor', title: 'Lessons', state: AT_THE_KEY, opens: heading('Add S') },
  {
    room: 'Ground floor',
    title: 'Instant Recognition',
    state: AT_THE_KEY,
    opens: heading('Instant Recognition'),
  },
  { room: 'Lamp room', title: 'Codebook', state: OPERATOR, opens: heading('The Codebook') },
  { room: 'Lamp room', title: 'Sending', state: null, opens: heading('Send with your own hand') },
  { room: 'Lamp room', title: 'Radio Room', state: OPERATOR, opens: heading('On the air') },
];

test('check 2: each station opens by its thing, its tag and the keyboard; 44 px, none over another', async ({
  page,
}) => {
  onPhoneOnly();
  test.setTimeout(150_000);
  const found: string[] = [];

  // The tap areas, with every station there.
  const areas = faults();
  for (const hall of ['inn', 'tower'] as const)
    for (const [who, state] of Object.entries(PLAYERS[hall]()))
      for (const room of HALLS[hall].rooms) {
        await enter(page, room, state, WORD_ROWS);
        for (const [width, height] of UPRIGHT) {
          await size(page, width, height);
          const at = `${room}, ${who}, ${width}x${height}`;
          const { stations } = await look(page);
          for (const [i, s] of stations.entries()) {
            if (s.box.r - s.box.l < 43.5 || s.box.b - s.box.t < 43.5)
              areas.add(at, `${s.title}: under 44 px`);
            for (const o of stations.slice(i + 1))
              if (overlap(s.box, o.box)) areas.add(at, `${s.title} overlaps ${o.title}`);
          }
        }
      }
  found.push(...areas.all());

  await size(page, 390, 664);
  for (const way of WAYS) {
    await enter(page, way.room, way.state, way.rows, way.extras);
    const button = station(page, way.title);
    await expect(button).toBeVisible();
    if (!(await button.getAttribute('data-station')))
      found.push(`${way.title}: its button has no data-station`);
    const signal = way.opens(page);

    if (await tapThing(page, way.title))
      await opened(page, signal, `${way.title}: a tap on the thing`, found);
    else found.push(`${way.title}: no picture to tap`);
    if (await tapTag(page, button))
      await opened(page, signal, `${way.title}: a tap on its tag`, found);
    else found.push(`${way.title}: no name tag to tap`);

    // Tab reaches it, Enter opens it.
    let reached = false;
    for (let i = 0; i < 16 && !reached; i++) {
      await page.keyboard.press('Tab');
      reached = await button.evaluate((b) => b === document.activeElement);
    }
    if (!reached) found.push(`${way.title}: Tab never reaches it`);
    await button.press('Enter');
    await opened(page, signal, `${way.title}: Enter`, found);
  }

  // From the square and back, and the rank as today.
  for (const [hall, door] of [
    ['inn', page.getByRole('link', { name: /^Caravanserai: / })],
    ['tower', page.getByRole('heading', { name: 'Signal Tower' })],
  ] as const) {
    await signedIn(page);
    await page.goto('/');
    await door.click();
    await expect(rooms(page)).toBeVisible();
    await rank(page).tap();
    await expect(page.getByRole('dialog')).toContainText('Your rank');
    await page.keyboard.press('Escape');
    await expect(rank(page), hall).toBeFocused();
    await page.getByRole('link', { name: '← Square' }).tap();
    await expect(page).toHaveURL(/\/$/);
  }

  // The pictures never come: the tags still open.
  await page.route('**/*.avif', (route) => route.abort());
  await enter(page, 'Courtyard', null);
  if (await tapTag(page, station(page, 'The scribe’s table')))
    await opened(
      page,
      page.getByText('The scribe’s table · lesson 1 of'),
      'without pictures',
      found,
    );
  else found.push('without pictures: no name tag to tap');
  expect(found).toEqual([]);
});

test('check 3: a locked thing’s tap says what opens it, and Escape brings the focus back', async ({
  page,
}) => {
  onPhoneOnly();
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 664 });
  const found: string[] = [];
  for (const [room, title, why] of [
    ['Common room', 'The innkeeper’s table', /Opens at step 25\s· The Innkeeper’s Table/],
    ['Common room', 'The singer’s corner', /chapter\s5/i],
    ['Lamp room', 'Codebook', /Opens at step 11\s· The Logbook’s Words/],
    ['Lamp room', 'Radio Room', /Opens at step\s\d+/],
  ] as const) {
    await enter(page, room, null);
    const button = station(page, title);
    const panel = page.getByRole('dialog', { name: title });
    // The padlock is in its tag.
    if (!(await button.locator('.hall-tag svg:visible').count()))
      found.push(`${title}: no padlock in a name tag`);

    for (const how of ['thing', 'tag', 'thing'] as const) {
      const tapped = how === 'tag' ? await tapTag(page, button) : await tapThing(page, title);
      if (!tapped || !(await appears(panel))) {
        found.push(`${title}: a tap on its ${how} says nothing`);
        continue;
      }
      await expect(panel).toContainText('Not open yet');
      await expect(panel).toContainText(why);
      await page.keyboard.press('Escape');
      await expect(panel).toHaveCount(0);
      await expect(button, `${title}: the focus after its ${how}`).toBeFocused();
    }

    // A double tap leaves the panel open, and nothing was opened behind it.
    const thing = thingOn(await look(page), title);
    if (thing) {
      await tap(page, thing);
      await tap(page, thing);
      if (!(await appears(panel))) found.push(`${title}: a double tap says nothing`);
      else await page.keyboard.press('Escape');
    }
    await expect(rooms(page)).toBeVisible();
  }
  expect(found).toEqual([]);
});

/** How light a tag is drawn: the middle of its pixels, as WCAG counts light. */
async function lightness(page: Page, tag: Locator) {
  const png = (await tag.screenshot()).toString('base64');
  return page.evaluate(async (png) => {
    const img = new Image();
    img.src = `data:image/png;base64,${png}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [img.width, img.height];
    const paint = canvas.getContext('2d') as CanvasRenderingContext2D;
    paint.drawImage(img, 0, 0);
    const data = paint.getImageData(0, 0, img.width, img.height).data;
    const all: number[] = [];
    const lin = (v: number) => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    for (let i = 0; i < data.length; i += 4)
      all.push(
        0.2126 * lin(data[i] ?? 0) +
          0.7152 * lin(data[i + 1] ?? 0) +
          0.0722 * lin(data[i + 2] ?? 0),
      );
    all.sort((a, b) => a - b);
    return all[all.length >> 1] ?? 0;
  }, png);
}
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

test('check 4: a waiting trial and the finale open by the gate’s gold tag and by its arch', async ({
  page,
}) => {
  onPhoneOnly();
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 664 });
  const found: string[] = [];
  const button = (name: string) => (page: Page) => page.getByRole('button', { name, exact: true });
  for (const [room, state, title, plain, opens, arch] of [
    [
      'Courtyard',
      atStep('trial:1'),
      'The Painted Sign',
      'The slate',
      button('Read the sign'),
      true,
    ],
    [
      'Courtyard',
      atStep('stranger-at-the-gate'),
      'The Stranger at the Gate',
      'The slate',
      button('Go to the gate'),
      true,
    ],
    [
      'Ground floor',
      morseSeed(9) as object,
      'Face The Gatekeeper',
      'Instant Recognition',
      heading('The Gatekeeper'),
      true,
    ],
    // The table's trial has no arch: its tag only.
    [
      'Common room',
      atStep('trial:2'),
      'The Carter’s Roll Call',
      'Coffee corner',
      button('Begin the trial'),
      false,
    ],
  ] as const) {
    await enter(page, room, state, WORD_ROWS);
    const gate = page.getByRole('tabpanel').getByRole('button', { name: new RegExp(title) });
    await expect(gate).toBeVisible();
    const signal = opens(page);
    const tag = gate.locator('.hall-tag');
    if (!(await tag.count())) found.push(`${title}: no name tag`);
    else {
      // “The trial’s name”: a shorter one may drop “Read” or “Face”.
      await expect(tag).toContainText(title.replace(/^Face /, ''));
      const other = station(page, plain).locator('.hall-tag');
      const ratio = contrast(await lightness(page, tag), await lightness(page, other));
      if (ratio < 3) found.push(`${title}: its tag is not gold among the others`);
      await tapTag(page, gate);
      await opened(page, signal, `${title}: a tap on its tag`, found);
    }
    if (!arch) continue;
    const at = (await look(page)).stations.find((s) => s.title.endsWith(title))?.title ?? title;
    await tapThing(page, at);
    await opened(page, signal, `${title}: a tap on the arch`, found);
  }
  expect(found).toEqual([]);
});

test('check 5: larger text and the smallest windows get the shelf, every station whole and tappable', async ({
  page,
}) => {
  onPhoneOnly();
  test.setTimeout(150_000);
  const views = () =>
    [
      ['Courtyard', atStep('stranger-at-the-gate')],
      ['Common room', null],
      ['Ground floor', morseSeed(9) as object],
      ['Lamp room', null],
    ] as const;
  const found = faults();
  const text = await textSizer(page);

  for (const [room, state] of views()) {
    await enter(page, room, state, WORD_ROWS);
    for (const [width, height, px] of SHELF) {
      await text(px);
      await size(page, width, height);
      const at = `${room}, ${width}x${height}, text ${px}px`;
      const seen = await look(page);
      const bad = (fault: string) => found.add(at, fault);
      if (!seen.shelf) {
        bad('no shelf');
        continue;
      }
      if (seen.wide > width) bad('it scrolls sideways');
      // A name breaks where it reads: two lines, three at most, and never a lone “at”.
      if (px <= 24)
        for (const name of await page.locator('.hall-thing__name').all()) {
          const lines = await drawnLines(name);
          if (lines.length > 3 || lines.includes('at')) bad(`name on lines ${lines.join(' / ')}`);
        }
      const shelved = seen.stations.filter((s) => s.onShelf);
      if (shelved.length !== seen.stations.length) bad('a station is still on the picture');
      expect(shelved.length, at).toBeGreaterThanOrEqual(2);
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
      // The top: the rank at the end of the way back's row, then the message icon (#1555), the two
      // rooms across the width below.
      const [back, tabs, flag] = seen.bars.map((b) => b.box) as [Box, Box, Box];
      if (Math.abs(middle(flag)[1] - middle(back)[1]) > 3 || flag.r < width - 70)
        bad('the rank is not at the end of the way back’s row');
      if (tabs.t < back.b - 1 || tabs.r - tabs.l < width - 24)
        bad('the rooms are not across the width under it');
      // Your figure is whole in the room's picture, or not drawn.
      const cut = await page.evaluate(() => {
        const you = document.querySelector('.hall-you svg')?.getBoundingClientRect();
        const room = document.querySelector('.hall-room')?.getBoundingClientRect();
        return !!you && !!room && (you.top < room.top - 1 || you.bottom > room.bottom + 1);
      });
      if (cut) bad('your figure is cut');
      // At usual text it is one screen: the room above, the stations in one row under it.
      if (px === 16) {
        if (seen.high > height) bad('it scrolls at usual text size');
        if (new Set(shelved.map((s) => Math.round(s.box.t))).size > 1) bad('not one row');
        if (seen.shelf.t < height * 0.4) bad('the shelf is not under the room');
      }
      await chapter(page).scrollIntoViewIfNeeded();
      await chapter(page).tap();
      await expect(page.getByRole('dialog'), at).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
  }
  expect(found.all()).toEqual([]);

  // The narrowest, at the largest text: a tap on the middle of every station.
  const missed: string[] = [];
  await text(32);
  await page.setViewportSize({ width: 320, height: 568 });
  for (const [room, state] of views()) {
    await enter(page, room, state, WORD_ROWS);
    const titles = (await look(page)).stations.map((s) => s.title);
    for (const title of titles) {
      const button = station(page, title);
      const locked = ((await button.textContent()) ?? '').includes('not open yet');
      await button.scrollIntoViewIfNeeded();
      const b = await button.boundingBox();
      if (b) await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
      await opened(
        page,
        locked ? page.getByRole('dialog', { name: title }) : wayBack(page),
        `${room}: ${title}`,
        missed,
      );
    }
  }
  expect(missed).toEqual([]);
});

test('check 5, the small pictures: what the room has laid on a thing is on them', async ({
  page,
}) => {
  onPhoneOnly();
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 320, height: 568 });
  // `opened`: the station whose thing the room now draws open, or none while it is shut.
  for (const [room, state, station, opened] of [
    ['Courtyard', PLAYERS.inn().finale, 'gate', 'court-open'],
    ['Courtyard', null, 'scribe', null],
    ['Lamp room', PLAYERS.tower()['far along'], 'radio', 'lamp-open'],
    ['Lamp room', null, 'radio', null],
  ] as const) {
    const at = `${room}, ${opened ?? 'shut'}`;
    await enter(page, room, state, WORD_ROWS);
    await expect(page.locator('.hall-shelf'), at).toBeVisible();
    await settled(page);
    const things = await laidOn(page);
    for (const thing of things) {
      expect(thing.thumb.map((c) => c.src).sort(), `${at}: ${thing.id}`).toEqual(
        thing.room.map((c) => c.src).sort(),
      );
      for (const c of thing.room) {
        const near = thing.thumb.filter(
          (t) => t.src === c.src && Math.hypot(t.x - c.x, t.y - c.y, t.w - c.w) < 0.01,
        );
        expect(near, `${at}: ${c.src} on ${thing.id}`).toHaveLength(1);
      }
    }
    const open = things
      .find((t) => t.id === station)
      ?.thumb.filter((c) => c.src.includes('-open-'));
    expect(open?.map((c) => c.src.split('-780')[0]) ?? [], at).toEqual(opened ? [opened] : []);
  }
});

test('check 5, the small pictures: nothing is laid on them before the picture is in', async ({
  page,
}) => {
  onPhoneOnly();
  await page.setViewportSize({ width: 320, height: 568 });
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  // The courtyard’s own picture, not its cut-outs (`court-open-…`).
  await page.route(/\/court-\d+[-.][^/]*avif/, async (route) => {
    await held;
    await route.fallback();
  });
  await enter(page, 'Courtyard', PLAYERS.inn().finale, WORD_ROWS);
  const cut = page.locator('.hall-thing__picture img').first();
  // Its own file is here, so only the rule can be hiding it.
  await expect.poll(() => cut.evaluate((e: HTMLImageElement) => e.naturalWidth)).toBeGreaterThan(0);
  await expect(cut).toHaveCSS('opacity', '0');
  release();
  await expect(cut).toHaveCSS('opacity', '1');
});

test('check 6, larger text: the first-visit card’s words never lie over each other', async ({
  page,
}) => {
  onPhoneOnly();
  test.setTimeout(120_000);
  const found = faults();
  const text = await textSizer(page);
  for (const [hall, title] of [
    ['inn', 'The Caravanserai'],
    ['tower', 'The Signal Tower'],
  ] as const)
    for (const px of [16, 24, 32]) {
      await text(px);
      await page.setViewportSize({ width: 390, height: 664 });
      await signedIn(page, [], [], null, LESSON_ROWS, { guideSeen: ['welcome'] });
      await page.goto(HALLS[hall].path);
      const card = page.getByRole('region', { name: `About ${title}` });
      await expect(card).toBeVisible();
      for (const [width, height] of [
        [320, 568],
        [375, 553],
        [390, 664],
        [430, 932],
      ] as const) {
        await size(page, width, height);
        const bad = (fault: string) => found.add(`${title}, ${width}x${height}, ${px}px`, fault);
        const parts = await card.evaluate((c) => {
          const outer = c.getBoundingClientRect();
          // By name, not as the card’s children: “Got it” sits in a box of its own (#1700).
          const named = '__title, __text, __who, __done'.replaceAll('__', '.first-visit__');
          return [...c.querySelectorAll(named)].map((e) => {
            // Where the words are drawn, not the box they may be given.
            const range = document.createRange();
            range.selectNodeContents(e);
            const r = e.matches('button')
              ? e.getBoundingClientRect()
              : range.getBoundingClientRect();
            return {
              name: e.className.replace(/.*first-visit__(\w+).*/, '$1'),
              box: { l: r.left, t: r.top, r: r.right, b: r.bottom },
              out: r.left < outer.left - 1 || r.right > outer.right + 1,
            };
          });
        });
        for (const [i, a] of parts.entries()) {
          if (a.out) bad(`${a.name} runs off the card`);
          for (const b of parts.slice(i + 1))
            if (overlap(a.box, b.box)) bad(`${a.name} lies over ${b.name}`);
        }
        const button = card.getByRole('button', { name: 'Got it' });
        if ((await drawnLines(button)).length !== 1) bad('“Got it” is broken');
        // At the usual size there is room for both: the card keeps its button beside the words.
        const words = parts.find((p) => p.name === 'text')?.box;
        const got = parts.find((p) => p.name === 'done')?.box;
        if (!words || !got) bad('the words or “Got it” weren’t found');
        else if (px === 16 && got.t >= words.b) bad('“Got it” dropped below the words');
      }
    }
  expect(found.all()).toEqual([]);
});

test('check 6: the first-visit card stands in the next step’s place, over no tag and no thing', async ({
  page,
}) => {
  onPhoneOnly();
  test.setTimeout(60_000);
  const found = faults();
  for (const [hall, title, room] of [
    ['inn', 'The Caravanserai', 'Courtyard'],
    ['tower', 'The Signal Tower', 'Ground floor'],
  ] as const)
    // The last is the shelf, where the card has no foot of a picture to lie over.
    for (const [width, height] of [
      [375, 553],
      [390, 664],
      [320, 568],
    ] as const) {
      const at = `${room}, ${width}x${height}`;
      await page.setViewportSize({ width, height });
      await signedIn(page, [], [], null, LESSON_ROWS, { guideSeen: ['welcome'] });
      await page.goto(HALLS[hall].path);
      const card = page.getByRole('region', { name: `About ${title}` });
      await expect(card).toBeVisible();
      await expect(tab(page, room)).toHaveAttribute('aria-selected', 'true');
      await settled(page);
      const seen = await look(page);
      const bad = (fault: string) => found.add(at, fault);
      const c = seen.card;
      expect(c, at).not.toBeNull();
      if (!c) return;
      if (seen.bars.some((b) => b.name === 'the next step’s bar'))
        bad('the next step’s bar shows beside the card');
      if (c.l < 0 || c.r > width || c.b > height || c.t < height / 2)
        bad('the card is not whole in the next step’s place');
      if (seen.high > height) bad('it scrolls');
      // The innkeeper signs his card; the Tower's has no speaker.
      for (const who of await card.locator('.first-visit__who').all()) {
        const name = await who.boundingBox();
        if (!name || name.y < c.t || name.y + name.height > c.b) bad('the speaker is off the card');
      }
      for (const s of seen.stations) {
        if (s.onShelf) {
          if (overlap(c, s.box)) bad(`the card covers ${s.title}`);
          continue;
        }
        const thing = thingOn(seen, s.title);
        if (!s.tag) bad(`${s.title}: no name tag`);
        else if (overlap(c, s.tag.box)) bad(`the card covers ${s.title}’s tag`);
        if (thing && overlap(c, thing)) bad(`the card covers ${s.title}`);
      }
      await card.getByRole('button', { name: 'Got it' }).tap();
      await expect(card).toHaveCount(0);
      await expect(go(page)).toBeInViewport({ ratio: 1 });
    }
  expect(found.all()).toEqual([]);
});

/** What a new player's stations are called, to a screen reader. */
const NAMES: [Room, [title: string, name: RegExp][]][] = [
  [
    'Courtyard',
    [
      ['The scribe’s table', /^The scribe’s table\s*\.\s*Lesson 1\b.*,\s*your next step$/],
      ['The slate', /^The slate\s*\.\s*Write the letters you know$/],
      ['The fountain', /^The fountain\s*\.\s*Listen: which letter\?$/],
      ['The echo well', /^The echo well\s*\.\s*Hear the difference\s·\sḥ or h$/],
    ],
  ],
  [
    'Common room',
    [
      [
        'The innkeeper’s table',
        /^The innkeeper’s table\s*\.\s*Opens at step 25\s· The Innkeeper’s Table\s*,\s*not open yet$/,
      ],
      [
        'The singer’s corner',
        /^The singer’s corner\s*\.\s*Opens after chapter\s5\s*,\s*not open yet$/,
      ],
      ['Coffee corner', /^Coffee corner\s*\.\s*Phrases\s·\sAt the door$/],
      ['The storyteller', /^The storyteller\s*\.\s*Read short words$/],
    ],
  ],
  [
    'Ground floor',
    [
      ['Lessons', /^Lessons\s*\.\s*Lesson 1\s· Hear K and M\s*,\s*your next step$/],
      ['Instant Recognition', /^Instant Recognition\s*\.\s*Name the letter before the lamp fades$/],
    ],
  ],
  [
    'Lamp room',
    [
      ['Codebook', /^Codebook\s*\.\s*Opens at step 11\s· The Logbook’s Words\s*,\s*not open yet$/],
      ['Sending', /^Sending\s*\.\s*Key letters with the straight key$/],
      ['Radio Room', /^Radio Room\s*\.\s*Opens at step\s\d+.*,\s*not open yet$/],
    ],
  ],
];

/** The lines a tag is drawn with: what is left to tell two apart once colors are gone. */
const lines = (tag: Locator) =>
  tag.evaluate((t) =>
    [t, ...t.querySelectorAll('*')]
      .map((e) => {
        const s = getComputedStyle(e);
        return `${s.borderTopStyle} ${s.borderTopWidth} ${s.outlineStyle} ${s.textDecorationLine} ${s.fontWeight}`;
      })
      .join('|'),
  );

test('check 7: names say it all, axe passes, high contrast shows it, nothing by color alone', async ({
  page,
}) => {
  onPhoneOnly();
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 664 });
  const found: string[] = [];
  for (const [room, names] of NAMES) {
    await enter(page, room, null);
    const panel = page.getByRole('tabpanel');
    for (const [title, name] of names)
      await expect(station(page, title)).toHaveAccessibleName(name);
    // The second lines are gone from the picture, not from the names above.
    for (const s of (await look(page)).stations)
      if (s.words !== s.title) found.push(`${s.title}: the picture says “${s.words}”`);
    await expect(rank(page)).toHaveAccessibleName(/^Your rank:\s*(Stranger|Initiate)$/);
    if (room === 'Courtyard') {
      const count = panel.getByText(/\b0 of 8 milestones\b/i);
      await expect(count, 'a screen reader still hears the count').toHaveCount(1);
      await expect(count).toBeVisible();
      const drawn = await count.evaluate((el) => {
        for (let up: Element | null = el; up; up = up.parentElement)
          if (getComputedStyle(up).clip !== 'auto') return false;
        return el.getBoundingClientRect().width > 2;
      });
      if (drawn) found.push('the milestone count is still on the picture');
    }

    await expect(panel.locator('img').first()).toHaveCSS('opacity', '1');
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`)),
      room,
    ).toEqual([]);

    // The next step: gold that is also lighter by far, or a line or mark of its own.
    const tags = names.map(
      ([title]) => [title, station(page, title).locator('.hall-tag')] as const,
    );
    const next = names.findIndex(([, name]) => name.source.includes('your next step'));
    const has = await Promise.all(tags.map(([, t]) => t.count()));
    if (has.includes(0)) {
      found.push(`${room}: no name tags to tell apart`);
      continue;
    }
    const marked = tags[next]?.[1];
    const plain = tags[next === 0 ? 1 : 0]?.[1];
    if (marked && plain) {
      const ratio = contrast(await lightness(page, marked), await lightness(page, plain));
      if (ratio < 3 && (await lines(marked)) === (await lines(plain)))
        found.push(`${room}: the next step is told by color alone`);
    }

    await page.emulateMedia({ forcedColors: 'active' });
    await settled(page);
    for (const [title, tag] of tags) {
      await expect(tag).toBeVisible();
      const framed = await tag.evaluate((t) =>
        [t, ...t.querySelectorAll('*')].some((e) => {
          const s = getComputedStyle(e);
          return s.borderTopStyle !== 'none' && parseFloat(s.borderTopWidth) > 0;
        }),
      );
      if (!framed) found.push(`${title}: its tag has no edge in high contrast`);
      // The arrowhead is cut to shape: see-through borders are painted here, and made it a block.
      const block = await tag.evaluate((t) => {
        const s = getComputedStyle(t, '::before');
        return s.content !== 'none' && s.clipPath === 'none';
      });
      if (block) found.push(`${title}: its arrowhead is a block in high contrast`);
      const locked = ((await station(page, title).textContent()) ?? '').includes('not open yet');
      if (locked && !(await tag.locator('svg:visible').count()))
        found.push(`${title}: no padlock in high contrast`);
      await page.keyboard.press('Tab');
      const button = station(page, title);
      await button.focus();
      const ringed = await button.evaluate((b) =>
        [b, ...b.querySelectorAll('*')].some((e) => {
          const s = getComputedStyle(e);
          return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2;
        }),
      );
      if (!ringed) found.push(`${title}: no focus ring in high contrast`);
      await button.blur();
    }
    if (marked && plain && (await lines(marked)) === (await lines(plain)))
      found.push(`${room}: the next step doesn’t show in high contrast`);
    await page.emulateMedia({ forcedColors: 'none' });
  }
  expect(found).toEqual([]);
});

test('check 9: no text under 12 px, with the tags and with the shelf', async ({ page }) => {
  onPhoneOnly();
  test.setTimeout(150_000);
  const found = faults();
  const text = await textSizer(page);
  for (const hall of ['inn', 'tower'] as const)
    for (const [who, state] of Object.entries(PLAYERS[hall]()))
      for (const room of HALLS[hall].rooms) {
        await enter(page, room, state, WORD_ROWS);
        for (const [width, height, px] of [
          ...UPRIGHT.map(([w, h]) => [w, h, 16] as const),
          ...SHELF,
        ]) {
          await text(px);
          await size(page, width, height);
          const at = `${room}, ${who}, ${width}x${height}, text ${px}px`;
          const seen = await look(page);
          for (const words of seen.small) found.add(at, words);
          if (!seen.shelf && seen.stations.some((s) => !s.tag))
            found.add(at, 'neither a name tag nor the shelf to read');
        }
      }
  expect(found.all()).toEqual([]);
});

// ---------------------------------------------------------------- check 8

type At = [x: number, y: number, width: number, height: number];
/** Where the signs and the bar stood before this change (#1295), in CSS px. */
// The message icon (#1555) took the end of the top row, so the rank stands that much to the left.
const BEFORE: Record<string, Record<string, At>> = {
  'Courtyard, 600x900': {
    'The Stranger at the Gate': [185, 138, 230, 106],
    'The scribe’s table': [5, 635, 230, 106],
    'The slate': [5, 386, 230, 106],
    'The fountain': [365, 352, 230, 106],
    'The echo well': [365, 635, 230, 106],
    Square: [12, 12, 111, 46],
    'the room switch': [185, 12, 231, 54],
    'the rank': [423, 12, 117, 46],
    'the message icon': [544, 12, 44, 46],
    'the next step’s bar': [8, 806, 584, 82],
  },
  'Courtyard, 1280x720': {
    'The Stranger at the Gate': [532, 203, 215, 106],
    'The scribe’s table': [98, 509, 215, 106],
    'The slate': [319, 356, 215, 106],
    'The fountain': [736, 401, 215, 106],
    'The echo well': [952, 509, 215, 106],
    Square: [12, 12, 111, 46],
    'the room switch': [506, 12, 267, 54],
    'the rank': [1048, 12, 164, 46],
    'the message icon': [1220, 12, 48, 46],
    'the next step’s bar': [250, 643, 780, 65],
  },
  'Courtyard, 844x390': {
    'The Stranger at the Gate': [8, 497, 201, 106],
    'The scribe’s table': [217, 497, 201, 106],
    'The slate': [426, 497, 201, 106],
    'The fountain': [635, 497, 201, 106],
    'The echo well': [8, 611, 201, 106],
    Square: [8, 8, 111, 46],
    'the room switch': [8, 62, 828, 54],
    'the rank': [644, 8, 136, 46],
    'the message icon': [788, 8, 48, 46],
    'the next step’s bar': [32, 124, 780, 64],
  },
  'Common room, 600x900': {
    'The innkeeper’s table': [39, 398, 230, 106],
    'The singer’s corner': [339, 412, 230, 106],
    'Coffee corner': [35, 634, 230, 106],
    'The storyteller': [339, 631, 230, 106],
    Square: [12, 12, 111, 46],
    'the room switch': [175, 12, 250, 54],
    'the rank': [433, 12, 107, 46],
    'the message icon': [544, 12, 44, 46],
    'the next step’s bar': [8, 806, 584, 82],
  },
  'Common room, 1280x720': {
    'The innkeeper’s table': [356, 446, 215, 106],
    'The singer’s corner': [746, 360, 215, 106],
    'Coffee corner': [124, 508, 215, 106],
    'The storyteller': [932, 508, 215, 106],
    Square: [12, 12, 111, 46],
    'the room switch': [497, 12, 286, 54],
    'the rank': [1048, 12, 164, 46],
    'the message icon': [1220, 12, 48, 46],
    'the next step’s bar': [250, 643, 780, 65],
  },
  'Common room, 844x390': {
    'The innkeeper’s table': [8, 497, 201, 106],
    'The singer’s corner': [217, 497, 201, 106],
    'Coffee corner': [426, 497, 201, 106],
    'The storyteller': [635, 497, 201, 106],
    Square: [8, 8, 111, 46],
    'the room switch': [8, 62, 828, 54],
    'the rank': [644, 8, 136, 46],
    'the message icon': [788, 8, 48, 46],
    'the next step’s bar': [32, 124, 780, 64],
  },
  'Ground floor, 600x900': {
    Lessons: [39, 631, 230, 106],
    'Instant Recognition': [347, 631, 230, 106],
    Square: [12, 12, 111, 46],
    'the room switch': [187, 12, 225, 54],
    'the rank': [431, 12, 109, 46],
    'the message icon': [544, 12, 44, 46],
    'the next step’s bar': [8, 824, 584, 64],
  },
  'Ground floor, 1280x720': {
    Lessons: [179, 509, 215, 106],
    'Instant Recognition': [892, 509, 215, 106],
    Square: [12, 12, 111, 46],
    'the room switch': [510, 12, 261, 54],
    'the rank': [1060, 12, 152, 46],
    'the message icon': [1220, 12, 48, 46],
    'the next step’s bar': [250, 643, 780, 65],
  },
  'Ground floor, 844x390': {
    Lessons: [8, 497, 201, 106],
    'Instant Recognition': [217, 497, 201, 106],
    Square: [8, 8, 111, 46],
    'the room switch': [8, 62, 828, 54],
    'the rank': [655, 8, 125, 46],
    'the message icon': [788, 8, 48, 46],
    'the next step’s bar': [32, 124, 780, 64],
  },
  'Lamp room, 600x900': {
    Codebook: [20, 493, 230, 106],
    Sending: [325, 631, 230, 106],
    'Radio Room': [365, 354, 230, 106],
    Square: [12, 12, 111, 46],
    'the room switch': [178, 12, 244, 54],
    'the rank': [431, 12, 109, 46],
    'the message icon': [544, 12, 44, 46],
    'the next step’s bar': [8, 824, 584, 64],
  },
  'Lamp room, 1280x720': {
    Codebook: [226, 489, 215, 106],
    Sending: [549, 508, 215, 106],
    'Radio Room': [1009, 409, 215, 106],
    Square: [12, 12, 111, 46],
    'the room switch': [500, 12, 280, 54],
    'the rank': [1060, 12, 152, 46],
    'the message icon': [1220, 12, 48, 46],
    'the next step’s bar': [250, 643, 780, 65],
  },
  'Lamp room, 844x390': {
    Codebook: [8, 497, 201, 106],
    Sending: [217, 497, 201, 106],
    'Radio Room': [426, 497, 201, 106],
    Square: [8, 8, 111, 46],
    'the room switch': [8, 62, 828, 54],
    'the rank': [655, 8, 125, 46],
    'the message icon': [788, 8, 48, 46],
    'the next step’s bar': [32, 124, 780, 64],
  },
};

test('check 8: at 600 px and wider and sideways, the signs, their lines and the bar stay', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'desktop', 'wide and sideways: the desktop runs it once');
  test.setTimeout(60_000);
  const now: Record<string, Record<string, At>> = {};
  for (const [room, state] of [
    ['Courtyard', atStep('stranger-at-the-gate')],
    ['Common room', atStep('stranger-at-the-gate')],
    ['Ground floor', OPERATOR],
    ['Lamp room', OPERATOR],
  ] as const) {
    await enter(page, room, state);
    for (const [width, height] of [
      [600, 900],
      [1280, 720],
      [844, 390],
    ] as const) {
      await size(page, width, height);
      const at = `${room}, ${width}x${height}`;
      const seen = await look(page);
      const round = (b: Box) => [b.l, b.t, b.r - b.l, b.b - b.t].map((v) => Math.round(v)) as At;
      now[at] = Object.fromEntries([
        ...seen.stations.map((s) => [s.title, round(s.box)]),
        ...seen.bars.map((b) => [b.name, round(b.box)]),
      ]);
      for (const s of seen.stations) {
        expect(s.words.length, `${at}: ${s.title}’s second line`).toBeGreaterThan(s.title.length);
        expect(s.tag, `${at}: ${s.title}`).toBeNull();
      }
      expect(seen.shelf, at).toBeNull();
      expect(seen.rankWords, `${at}: the rank’s name`).not.toBe('');
      expect(seen.badge, `${at}: the bar’s round icon`).toBe(true);
      if (room === 'Courtyard') await expect(page.getByText(/of 8 milestones/i)).toBeVisible();
    }
  }
  for (const [at, things] of Object.entries(now)) {
    expect(Object.keys(things).sort(), at).toEqual(Object.keys(BEFORE[at] ?? {}).sort());
    for (const [name, box] of Object.entries(things))
      for (const [i, v] of box.entries())
        expect(
          Math.abs(v - (BEFORE[at]?.[name]?.[i] ?? NaN)),
          `${at}: ${name}`,
        ).toBeLessThanOrEqual(3);
  }
});
