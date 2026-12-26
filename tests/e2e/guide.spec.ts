import { readFileSync } from 'node:fs';
import { expect, expectCrash, pastDoubleTap, press, test } from './fixtures.ts';
import {
  FAKE_SUPABASE_URL,
  fakeSupabase,
  friendCard,
  GUIDE_SAID,
  PASSWORD,
  signedIn,
  TODAY,
  WALLET,
} from './fake-supabase.ts';
import { doublePress, heldEnter } from './second-tap.ts';
import { cardId, GUIDE_IDS } from '../../src/core/guide/seen.ts';
import { PLACE_CARDS } from '../../src/core/guide/words.ts';
import { CARD_KEYS as MORSE_CARDS } from '../../src/subjects/morse/guide.ts';
import { CARD_KEYS as ARABIC_CARDS } from '../../src/subjects/arabic/guide.ts';

/** What a first welcome saves (#1600): itself, and the release the player started with. */
const NEWEST = (
  JSON.parse(readFileSync('content/core/news.json', 'utf8')) as { releases: { version: string }[] }
).releases[0]?.version;
const WELCOMED = [`news:${NEWEST?.replaceAll('.', '-')}`, 'welcome'];

/** The narrowest phone, or a laptop. */
const smallest = (page: import('@playwright/test').Page, project: string) =>
  page.setViewportSize(
    project === 'phone' ? { width: 360, height: 640 } : { width: 1280, height: 800 },
  );

// Nour's welcome (docs/game/the-guide.md §3.2, R1–R5; #409).
const nour = (page: import('@playwright/test').Page) =>
  page.getByRole('region', { name: 'Nour, the lamplighter' });
const point = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.documentElement.dataset.guidePoint ?? null);
/** Nour in the square, by the compass. */
const keeper = (page: import('@playwright/test').Page) => page.locator('button.city__nour');
const compassLine = (page: import('@playwright/test').Page) => page.locator('.square-next');

// The welcome's four steps in order (#962): the words, what is ringed, and the button on.
const MEET =
  'I’m Nour. I light the lamps in Waymark, and I show new travelers around. Whenever you wonder what something is, tap me, here by the compass.';
const STEPS = [
  { text: MEET, point: 'nour', button: 'Show me around' },
  { text: 'This line always says what to do next.', point: 'compass', button: 'Next' },
  {
    text: 'Up top: your level, your gold and gems, and your streak, the days in a row you’ve met your daily goal.',
    point: 'top-bar',
    button: 'Next',
  },
  {
    text: 'Every building is a place you can go into. I’ll show you each one when it’s useful.',
    point: 'places',
    button: 'Got it',
  },
] as const;

/** Through all four steps, to the card's end. */
async function walk(page: import('@playwright/test').Page) {
  const card = nour(page);
  for (const step of STEPS) {
    await expect(card.getByRole('status')).toHaveText(step.text);
    expect(await point(page)).toBe(step.point);
    await press(card.getByRole('button', { name: step.button, exact: true }));
  }
  await expect(card).toHaveCount(0);
  expect(await point(page)).toBeNull();
}

/** A hand reads the page before it turns again; sooner than half a second is a double tap (#1458). */
const nextPress = (page: import('@playwright/test').Page) => page.waitForTimeout(600);

test.describe('Nour’s welcome', () => {
  test('after "Look around the square first", four steps meet Nour and point the way, then it is saved', async ({
    page,
  }) => {
    const updates: unknown[] = [];
    await signedIn(page, updates, [], null, [], { firstPage: true, guideSeen: [] });
    await page.goto('/');
    await page
      .getByRole('dialog', { name: 'Waymark' })
      .getByRole('button', { name: 'Look around the square first' })
      .click();
    const card = nour(page);
    const status = card.getByRole('status');
    const portrait = async () => (await card.locator('.guide__face').boundingBox())?.width;
    // The meeting: Nour's name and job, the big portrait, and Nour ringed, not the compass line.
    await expect(status).toHaveText(MEET);
    await expect(card.getByText('The lamplighter', { exact: true })).toBeVisible();
    expect(await portrait()).toBeCloseTo(92, 0);
    await expect(keeper(page)).toHaveCSS('outline-style', 'solid');
    await expect(compassLine(page)).toHaveCSS('outline-style', 'none');
    await expect(card.getByRole('button')).toHaveText(['Skip', 'Show me around']);
    // A screen reader hears each new line only if the live region stays the same element.
    await status.evaluate((e) => e.setAttribute('data-same', ''));
    await press(card.getByRole('button', { name: 'Show me around' }));
    // From here, today's card: no job under the name, the small portrait, Nour not ringed.
    await expect(status).toHaveText('This line always says what to do next.');
    await expect(status).toHaveAttribute('data-same', '');
    await expect(card.getByText('The lamplighter', { exact: true })).toHaveCount(0);
    expect(await portrait()).toBeLessThanOrEqual(64);
    await expect(keeper(page)).toHaveCSS('outline-style', 'none');
    await expect(compassLine(page)).toHaveCSS('outline-style', 'solid');
    await expect(card.getByRole('button')).toHaveText(['Skip', 'Next']);
    await press(card.getByRole('button', { name: 'Next' }));
    await expect(status).toHaveText(STEPS[2].text);
    expect(await point(page)).toBe('top-bar');
    await press(card.getByRole('button', { name: 'Next' }));
    await expect(status).toHaveText(STEPS[3].text);
    expect(await point(page)).toBe('places');
    // The last line has no Skip: there is nothing left to skip.
    await expect(card.getByRole('button', { name: 'Skip' })).toHaveCount(0);
    await card.getByRole('button', { name: 'Got it' }).click();
    await expect(card).toHaveCount(0);
    expect(await point(page)).toBeNull();
    await expect.poll(() => updates).toContainEqual({ guide_seen: WELCOMED });
    // Nothing more in this visit; saved on the account, so the next visit has no welcome, only
    // Nour's first introduction.
    await page.reload();
    await expect(nour(page).getByRole('status')).toHaveText(/The Notice Board has today’s quests/);
  });

  test('a player back from their first step meets Nour, and Skip on the meeting ends it for good', async ({
    page,
  }) => {
    const updates: unknown[] = [];
    await signedIn(page, updates, [], { unlocked: 3, runs: 2 }, [], { guideSeen: [] });
    await page.goto('/');
    const card = nour(page);
    await expect(card.getByRole('status')).toHaveText(MEET);
    // Not a dialog: the square stays usable around it.
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // They do as told and tap Nour: the meeting stays, and nothing else opens.
    await keeper(page).click();
    await expect(card.getByRole('status')).toHaveText(MEET);
    await expect(page).toHaveURL(/\/$/);
    await card.getByRole('button', { name: 'Skip' }).click();
    await expect(card).toHaveCount(0);
    expect(await point(page)).toBeNull();
    await expect(keeper(page)).toHaveCSS('outline-style', 'none');
    await expect.poll(() => updates).toContainEqual({ guide_seen: WELCOMED });
    await page.reload();
    await expect(card.getByRole('status')).toHaveText(/The Notice Board has today’s quests/);
  });

  test('a keyboard player reads all four steps without losing their place', async ({ page }) => {
    await signedIn(page, [], [], { unlocked: 3, runs: 2 }, [], { guideSeen: [] });
    await page.goto('/');
    const card = nour(page);
    const button = (name: string) => card.getByRole('button', { name, exact: true });
    await expect(card.getByRole('status')).toHaveText(MEET);
    await button('Show me around').focus();
    await page.keyboard.press('Shift+Tab');
    await expect(button('Skip')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(button('Show me around')).toBeFocused();
    // Nour is ringed already: the keyboard's own mark on Nour must still be told apart, in forced
    // colors too, where shadows go and every outline takes one color.
    await page.emulateMedia({ forcedColors: 'active' });
    // Only shape counts: the colors are the system's there.
    const look = () =>
      keeper(page).evaluate((e) => {
        const s = getComputedStyle(e);
        return [s.outlineStyle, s.outlineWidth].join(' ');
      });
    const unfocused = await look();
    await keeper(page).focus();
    expect(await look(), 'focus shows on the ringed Nour').not.toBe(unfocused);
    await button('Show me around').focus();
    for (const step of STEPS) {
      await expect(card.getByRole('status')).toHaveText(step.text);
      // The way on keeps the focus from step to step: Enter, Enter, Enter, Enter.
      await expect(button(step.button)).toBeFocused();
      await page.keyboard.press('Enter');
    }
    await expect(card).toHaveCount(0);
  });

  test('Nour’s ring holds still on a touch screen and with reduced motion, with no filter', async ({
    page,
  }, info) => {
    await signedIn(page, [], [], { unlocked: 3, runs: 2 }, [], { guideSeen: [] });
    await page.goto('/');
    await expect(nour(page).getByRole('status')).toHaveText(MEET);
    await expect(keeper(page)).toHaveCSS('outline-style', 'solid');
    const touch = info.project.name === 'phone';
    await expect(keeper(page)).toHaveCSS('animation-name', touch ? 'none' : 'guide-point');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(keeper(page)).toHaveCSS('animation-name', 'none');
    await expect(keeper(page)).toHaveCSS('outline-style', 'solid');
    // A filter or a will-change on the figure costs a phone a layer (the iPhone's memory, #958).
    const costly = await keeper(page).evaluate((el) =>
      [el, ...el.querySelectorAll('*')].flatMap((e) =>
        [null, '::before', '::after'].flatMap((pseudo) => {
          const s = getComputedStyle(e, pseudo);
          return s.filter === 'none' && s.willChange === 'auto' ? [] : [e.tagName + (pseudo ?? '')];
        }),
      ),
    );
    if (touch) expect(costly).toEqual([]);
    else await expect(keeper(page)).toHaveCSS('filter', 'none');
  });

  test('a brand-new player hears nothing from Nour before the first page or a first step', async ({
    page,
  }) => {
    await signedIn(page, [], [], null, [], { firstPage: true, guideSeen: [] });
    await page.goto('/');
    await expect(page.getByRole('dialog', { name: 'Waymark' })).toBeVisible();
    await expect(nour(page)).toHaveCount(0);
  });

  test('a player who has had the welcome is not greeted again', async ({ page }) => {
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.goto('/');
    await expect(page.getByText('Adam', { exact: true })).toBeVisible();
    await expect(nour(page)).toHaveCount(0);
    // Nothing new in the square either.
    await expect(keeper(page)).toHaveCSS('outline-style', 'none');
    expect(await point(page)).toBeNull();
  });
});

// Introductions, one at a time (the-guide.md §3.3, R6–R8; #410).
test.describe('Nour’s introductions', () => {
  /** Where the new mark is: the places whose link wears it (a phone has a plaque and a dock). */
  const marked = (page: import('@playwright/test').Page) =>
    page
      .locator('a:has(.city__new)')
      .evaluateAll((links) => [...new Set(links.map((a) => a.getAttribute('href')))]);

  test('one place at a time wears the new mark, and going in introduces it', async ({
    page,
  }, info) => {
    const updates: unknown[] = [];
    await signedIn(page, updates, [], { unlocked: 3, runs: 2 }, [], { guideSeen: ['welcome'] });
    await page.goto('/');
    const card = nour(page);
    await expect(card.getByRole('status')).toHaveText(/The Notice Board has today’s quests/);
    expect(await marked(page)).toEqual(['/notice-board']);
    const board =
      info.project.name === 'phone'
        ? page
            .getByRole('navigation', { name: 'Places' })
            .getByRole('link', { name: /Quests|Notice Board/ })
        : page.locator('a.city__place').filter({ hasText: 'Notice Board' });
    await expect(board.locator('.city__new')).toHaveText(', New');
    // A screen reader hears it too: on a wide screen the place's own label says so.
    await expect(board).toHaveAccessibleName(/, new\b/i);
    // Got it quiets Nour for this visit; the mark stays until the player goes in.
    await card.getByRole('button', { name: 'Got it' }).click();
    await expect(card).toHaveCount(0);
    expect(await marked(page)).toEqual(['/notice-board']);
    await (info.project.name === 'phone' ? board : board.locator('.city__plaque')).click();
    await expect(page).toHaveURL(/\/notice-board$/);
    await expect.poll(() => updates).toContainEqual({ guide_seen: ['intro:board', 'welcome'] });
    await page.getByRole('link', { name: 'Back to the square' }).click();
    await expect(page.locator('a.city__place').first()).toBeVisible();
    // Nothing else is due for this player, so no mark and no word.
    await expect(page.locator('.city__new')).toHaveCount(0);
    await expect(nour(page)).toHaveCount(0);
  });

  test('opening an introduced place straight from a link counts as going in', async ({ page }) => {
    const updates: unknown[] = [];
    await signedIn(page, updates, [], { unlocked: 3, runs: 2 }, [], { guideSeen: ['welcome'] });
    await page.goto('/notice-board');
    await expect.poll(() => updates).toContainEqual({ guide_seen: ['intro:board', 'welcome'] });
  });

  test('the Market is Nour’s to introduce now, not the compass’s', async ({ page }) => {
    await signedIn(page, [], [], { unlocked: 3, runs: 2 }, [], {
      guideSeen: ['welcome', 'intro:board'],
      gold: 120,
    });
    await page.goto('/');
    await expect(nour(page).getByRole('status')).toHaveText(/enough for something at the Market/);
    await expect(page.getByText('You have gold. The Market is open.')).toHaveCount(0);
  });

  test('a piece for the room bought, Nour points at Decorate in Your House (#445)', async ({
    page,
  }) => {
    const updates: unknown[] = [];
    await signedIn(page, updates, [], { unlocked: 3, runs: 2 }, [], {
      guideSeen: GUIDE_SAID.filter((id) => id !== 'intro:decorate'),
      owned: ['home-chair'],
    });
    await page.goto('/');
    await expect(nour(page).getByRole('status')).toHaveText(
      'You have something new for your room. In Your House, tap Decorate and set it wherever you like.',
    );
    expect(await marked(page)).toEqual(['/house']);
    await page.goto('/house');
    await expect(page.getByRole('button', { name: 'Decorate' })).toBeVisible();
    await expect
      .poll(() => updates)
      .toContainEqual({ guide_seen: expect.arrayContaining(['intro:decorate']) as unknown });
  });

  test('tapping Nour by the compass brings back the line they were quieted on', async ({
    page,
  }) => {
    await signedIn(page, [], [], { unlocked: 3, runs: 2 }, [], { guideSeen: ['welcome'] });
    await page.goto('/');
    const card = nour(page);
    await card.getByRole('button', { name: 'Got it' }).click();
    await expect(card).toHaveCount(0);
    await page.getByRole('button', { name: /^Nour, the lamplighter/ }).click();
    await expect(card.getByRole('status')).toHaveText(/The Notice Board has today’s quests/);
  });

  test('with nothing new, tapping Nour opens the Guidebook', async ({ page }) => {
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.goto('/');
    await expect(nour(page)).toHaveCount(0);
    await page.getByRole('button', { name: /^Nour, the lamplighter/ }).click();
    await expect(page).toHaveURL(/\/guidebook$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Guidebook' })).toBeVisible();
  });

  test('the fake’s old hand has heard every line Nour has, and seen every card', () => {
    const cards = [
      ...Object.keys(PLACE_CARDS).map((p) => cardId(p)),
      ...MORSE_CARDS.map((k) => cardId('morse', k)),
      ...ARABIC_CARDS.map((k) => cardId('arabic', k)),
    ];
    expect([...GUIDE_SAID].sort()).toEqual([...Object.values(GUIDE_IDS), ...cards].sort());
  });
});

// First-visit cards (the-guide.md §3.4, R11–R13; #411).
test.describe('first-visit cards', () => {
  const about = (page: import('@playwright/test').Page, title: string) =>
    page.getByRole('region', { name: `About ${title}` });

  test('a place says what it is for once, and Got it saves it', async ({ page }) => {
    const updates: unknown[] = [];
    const seen = GUIDE_SAID.filter((id) => id !== 'card:market');
    await signedIn(page, updates, [], null, [], { guideSeen: seen });
    await page.goto('/market');
    const card = about(page, 'The Market');
    await expect(card).toContainText('Five wares are set out each day');
    // Not a dialog: the Market works around it.
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await card.getByRole('button', { name: 'Got it' }).click();
    await expect(card).toHaveCount(0);
    await expect
      .poll(() => updates)
      .toContainEqual({ guide_seen: expect.arrayContaining(['card:market']) as unknown });
    await page.reload();
    await expect(page.getByRole('heading', { name: /Market/ }).first()).toBeVisible();
    await expect(about(page, 'The Market')).toHaveCount(0);
  });

  test('a card whose code won’t download is left out, and the place works', async ({ page }) => {
    expectCrash();
    const seen = GUIDE_SAID.filter((id) => id !== 'card:market');
    await signedIn(page, [], [], null, [], { guideSeen: seen });
    await page.route('**/assets/Welcome-*.js', (route) => route.abort());
    await page.goto('/market');
    await expect(page.getByRole('heading', { name: /Market/ }).first()).toBeVisible();
    await expect(page.getByText('Five wares are set out each day', { exact: false })).toHaveCount(
      0,
    );
    await expect(page.getByText('This place couldn’t open')).toHaveCount(0);
    await expect(page.getByText('Something went wrong')).toHaveCount(0);
  });

  test('in a hall the first action closes its card, and a station has its own', async ({
    page,
  }) => {
    const updates: unknown[] = [];
    const seen = GUIDE_SAID.filter((id) => !id.startsWith('card:morse:'));
    await signedIn(page, updates, [], { unlocked: 3, runs: 2 }, [], { guideSeen: seen });
    await page.goto('/signal-tower');
    await expect(about(page, 'The Signal Tower')).toContainText('Morse code by ear');
    await page.getByRole('button', { name: /Instant Recognition/ }).click();
    await expect(about(page, 'The Signal Tower')).toHaveCount(0);
    await expect(about(page, 'Instant Recognition')).toContainText('before its lamp fades');
    await expect
      .poll(() => updates)
      .toContainEqual({ guide_seen: expect.arrayContaining(['card:morse:hall']) as unknown });
  });
});

// The book's contents (#975), in the order it is read: page titles under their group.
const CONTENTS = {
  'The city': [
    'Finding your way',
    'The Notice Board',
    'The Market',
    'Your House',
    'The Fellowship',
    'The Arena',
  ],
  'The guilds': ['The Signal Tower', 'The Caravanserai'],
  'What you earn': [
    'XP and levels',
    'Gold and gems',
    'Your streak',
    'The daily goal',
    'Ranks and achievements',
  ],
  'Good to know': ['Songs', 'Your data, and leaving'],
};
const PAGES = Object.values(CONTENTS).flat();
// An entry may say more than its title (#976), so only its start is held.
const starts = (title: string) => new RegExp(`^${title}`);

function book(page: import('@playwright/test').Page) {
  const contents = page.getByRole('navigation', { name: 'Pages' });
  const shown = page.getByRole('article');
  return {
    contents,
    shown,
    entry: (name: string) => contents.getByRole('button', { name }),
    title: (name: string) => shown.getByRole('heading', { name, exact: true }),
    // The links at the foot of a page: the one before and the one after.
    turn: page.getByRole('navigation', { name: 'Before and after' }),
    all: page.getByRole('button', { name: '← All pages' }),
    keeper: page.getByText('Kept by Nour, the lamplighter'),
  };
}

// The Guidebook (the-guide.md §3.5, R14–R17; #412).
test.describe('the Guidebook', () => {
  test('opens from Settings, a page at a time, and Take me there goes to the place', async ({
    page,
  }, info) => {
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.goto('/');
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('link', { name: 'Guidebook' }).click();
    await expect(page).toHaveURL(/\/guidebook$/);
    const pages = page.getByRole('navigation', { name: 'Pages' });
    // On a phone the list comes first, and no page is current until one is chosen.
    if (info.project.name === 'phone') {
      await expect(pages.locator('[aria-current]')).toHaveCount(0);
    }
    // Each guild has its own chapter, with its stations.
    await pages.getByRole('button', { name: 'The Signal Tower' }).click();
    const shown = page.getByRole('article');
    await expect(shown.getByRole('heading', { name: 'The Signal Tower' })).toBeFocused();
    await expect(shown.getByRole('term').first()).toBeVisible();
    if (await page.getByRole('button', { name: '← All pages' }).isVisible()) {
      await page.getByRole('button', { name: '← All pages' }).click();
    }
    // A page in parts: an opening line, titled parts and facts (#973).
    await pages.getByRole('button', { name: 'Your House' }).click();
    await expect(shown.getByRole('term').filter({ hasText: 'Cupboard' })).toBeVisible();
    await expect(shown.getByRole('listitem').first()).toContainText(/up to \d+ pieces/);
    if (await page.getByRole('button', { name: '← All pages' }).isVisible()) {
      await page.getByRole('button', { name: '← All pages' }).click();
    }
    // Numbers are filled in from the code.
    await pages.getByRole('button', { name: 'Your streak' }).click();
    await expect(shown).toContainText(/costs \d+ gold/);
    await expect(shown).not.toContainText('{');
    if (await page.getByRole('button', { name: '← All pages' }).isVisible()) {
      await page.getByRole('button', { name: '← All pages' }).click();
    }
    await pages.getByRole('button', { name: 'The Market' }).click();
    await shown.getByRole('link', { name: 'Take me there' }).click();
    await expect(page).toHaveURL(/\/market$/);
  });

  test('Show me around again replays all four steps on the square', async ({ page }) => {
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.goto('/guidebook');
    await page.getByRole('button', { name: 'Show me around again' }).click();
    await expect(page).toHaveURL(/\/$/);
    await walk(page);
  });

  // The square comes under the finger: the second press landed on Skip, or on a place (#1457).
  for (const how of ['a double press on', 'three presses 250 ms apart on', 'Enter held on']) {
    test(`${how} “Show me around again” leaves the tour on its first step`, async ({
      page,
      hasTouch,
    }, info) => {
      await smallest(page, info.project.name);
      await signedIn(page, [], [], { unlocked: 3, runs: 2 });
      await page.goto('/guidebook');
      // The guilds' pages are in, so the button has stopped moving.
      await expect(page.getByRole('button', { name: 'The Signal Tower' })).toBeVisible();
      const again = page.getByRole('button', { name: 'Show me around again' });
      if (how === 'Enter held on') await heldEnter(page, again);
      else {
        const presses = how.startsWith('three') ? { times: 3, gap: 250 } : {};
        await doublePress(page, again, hasTouch, presses);
      }
      await expect(page).toHaveURL(/\/$/);
      const card = nour(page);
      await expect(card.getByRole('status')).toHaveText(MEET);
      await expect(card.getByRole('button')).toHaveText(['Skip', 'Show me around']);
      expect(await point(page)).toBe('nour');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      // And the next press, one of its own, goes on.
      await press(card.getByRole('button', { name: 'Show me around' }));
      await expect(card.getByRole('status')).toHaveText(STEPS[1].text);
    });
  }

  test('the contents: Nour keeps the book, and every page is under one of four headings', async ({
    page,
  }) => {
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.goto('/guidebook');
    const { contents, keeper } = book(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Guidebook' })).toBeVisible();
    await expect(keeper).toBeVisible();
    await expect(contents.getByRole('heading')).toHaveText(Object.keys(CONTENTS));
    for (const [group, titles] of Object.entries(CONTENTS)) {
      await expect(contents.getByRole('list', { name: group }).getByRole('button')).toHaveText(
        titles.map(starts),
      );
    }
  });

  test('the keyboard’s outline on the open tile stands clear of its gold ring', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'a phone marks no tile until a page is open');
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.goto('/guidebook');
    const { entry } = book(page);
    await page.getByRole('link', { name: '← Back to the square' }).focus();
    await page.keyboard.press('Tab'); // the message icon (#1555)
    await page.keyboard.press('Tab');
    const tile = entry('Finding your way');
    await expect(tile).toBeFocused();
    await expect(tile).toHaveAttribute('aria-current', 'page');
    const gap = await tile.evaluate((e) => {
      const { outlineOffset, boxShadow } = getComputedStyle(e);
      // Each shadow reads "color x y blur spread": the widest spread is the ring's edge.
      const spreads = [...boxShadow.matchAll(/0px 0px 0px ([\d.]+)px/g)].map((m) => Number(m[1]));
      return parseFloat(outlineOffset) - Math.max(...spreads);
    });
    expect(gap).toBeGreaterThanOrEqual(2);
  });

  test('a page, the one after, the one before and back: the focus follows the player', async ({
    page,
  }, info) => {
    const phone = info.project.name === 'phone';
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.goto('/guidebook');
    const { contents, shown, entry, title, turn, all, keeper } = book(page);
    await expect(contents.getByRole('heading', { name: 'The guilds' })).toBeVisible();
    // A phone opens at the contents; wide, the first page is there and has taken no focus.
    if (phone) await expect(shown).toBeHidden();
    else {
      await expect(title('Finding your way')).toBeVisible();
      await expect(title('Finding your way')).not.toBeFocused();
    }
    // The page's title has the focus and is on screen.
    const reading = async (name: string) => {
      await expect(title(name)).toBeFocused();
      await expect(title(name)).toBeInViewport();
    };
    await entry('Your House').click();
    await reading('Your House');
    // On a phone the page has the book to itself.
    if (phone) {
      await expect(contents).toBeHidden();
      await expect(keeper).toBeHidden();
    }
    await expect(turn.getByRole('button')).toHaveText([/The Market/, /The Fellowship/]);
    await nextPress(page);
    await turn.getByRole('button', { name: 'After: The Fellowship' }).click();
    await reading('The Fellowship');
    await nextPress(page);
    await turn.getByRole('button', { name: 'Before: Your House' }).click();
    await reading('Your House');
    await nextPress(page);
    await turn.getByRole('button', { name: 'Before: The Market' }).click();
    await reading('The Market');
    if (phone) {
      // Back at the contents, a keyboard player is on the entry of the page they were reading.
      await all.focus();
      await page.keyboard.press('Enter');
      await expect(shown).toBeHidden();
      await expect(entry('The Market')).toBeFocused();
      await expect(entry('The Market')).toBeInViewport();
      await page.keyboard.press('Enter');
    } else {
      // Wide, the contents never left, and they mark the page that is open.
      await expect(all).toBeHidden();
      await expect(entry('The Market')).toHaveAttribute('aria-current', 'page');
      await entry('The Market').click();
    }
    // The same page asked for again: its title takes the focus again.
    await reading('The Market');
    // Out to the square and in again: the book starts over.
    await page.getByRole('link', { name: '← Back to the square' }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goBack();
    await expect(keeper).toBeVisible();
    if (phone) await expect(shown).toBeHidden();
    else await expect(title('Finding your way')).toBeVisible();
  });

  test('“after” reads the whole book in the contents’ order, and both ends stop', async ({
    page,
  }, info) => {
    const phone = info.project.name === 'phone';
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.goto('/guidebook');
    const { contents, entry, title, turn, all } = book(page);
    await expect(contents.getByRole('heading', { name: 'The guilds' })).toBeVisible();
    await entry('Finding your way').click();
    for (const [i, name] of PAGES.entries()) {
      await expect(title(name)).toBeVisible();
      if (i > 0) await expect(title(name)).toBeFocused();
      const before = PAGES[i - 1];
      const after = PAGES[i + 1];
      // Nothing before the first page or after the last, not even a dead button.
      await expect(turn.getByRole('button')).toHaveText(
        [before, after].flatMap((t) => (t ? [new RegExp(t)] : [])),
      );
      if (before)
        await expect(
          turn.getByRole('button', { name: `Before: ${before}`, exact: true }),
        ).toBeVisible();
      if (!phone)
        await expect(contents.locator('[aria-current="page"]')).toHaveText([starts(name)]);
      await nextPress(page);
      if (after) await turn.getByRole('button', { name: `After: ${after}`, exact: true }).click();
    }
    // Finished: from the last page, back to the contents at its entry.
    if (phone) {
      await all.click();
      await expect(entry('Your data, and leaving')).toBeFocused();
      await expect(entry('Your data, and leaving')).toBeInViewport();
    }
  });

  test('no link to turn the page until every guild’s chapter is in, its room kept', async ({
    page,
  }) => {
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    let release = () => {};
    const line = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/assets/guide-*.js', async (route) => {
      await line;
      await route.continue();
    });
    await page.goto('/guidebook');
    const { entry, title, turn } = book(page);
    await entry('The Arena').click();
    await expect(title('The Arena')).toBeVisible();
    // Before the guilds are in, "after" would name a page past them.
    await expect(turn.getByRole('button')).toHaveCount(0);
    const room = async () => (await turn.boundingBox())?.height;
    const before = await room();
    expect(before).toBeGreaterThanOrEqual(44);
    release();
    await expect(turn.getByRole('button', { name: 'After: The Signal Tower' })).toBeVisible();
    expect(await room()).toBe(before);
  });

  test('at 320 px the room kept at the foot is the room the links take (#977)', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'sets its own size; one run is enough');
    await page.setViewportSize({ width: 320, height: 700 });
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    let release = () => {};
    const line = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/assets/guide-*.js', async (route) => {
      await line;
      await route.continue();
    });
    await page.goto('/guidebook?page=arena');
    const { turn } = book(page);
    await expect(turn).toBeAttached();
    await page.evaluate(() => document.fonts.ready);
    const room = async () => (await turn.boundingBox())?.height;
    const before = await room();
    release();
    await expect(turn.getByRole('button', { name: 'After: The Signal Tower' })).toBeVisible();
    expect(await room()).toBe(before);
  });

  test('a long name in a page’s title stays whole on a small phone at 200% text (#977)', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'sets its own sizes; one run is enough');
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    for (const [id, word] of [
      ['fellowship', 'Fellowship'],
      ['guild-arabic', 'Caravanserai'],
    ] as const) {
      for (const width of [320, 360, 367, 375, 390]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`/guidebook?page=${id}`);
        const title = page.locator('#guidebook-page-title');
        await expect(title).toBeVisible();
        await page.addStyleTag({ content: ':root { font-size: 225%; }' });
        await page.evaluate(() => document.fonts.ready);
        const lines = await title.evaluate((h, w) => {
          const range = document.createRange();
          const text = h.firstChild as Text;
          range.setStart(text, text.data.indexOf(w));
          range.setEnd(text, text.data.indexOf(w) + w.length);
          return range.getClientRects().length;
        }, word);
        expect(lines, `${word} at ${width} px`).toBe(1);
      }
    }
  });

  test('the book’s title wears the headings’ own outline when focus lands on it (#977)', async ({
    page,
  }) => {
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.goto('/guidebook');
    const name = page.getByRole('heading', { level: 1, name: 'Guidebook' });
    await expect(name).toBeVisible();
    // By keyboard, as a closing dialog leaves it.
    await page.keyboard.press('Tab');
    await name.focus();
    await expect(name).toHaveCSS('outline-style', 'solid');
    await expect(name).toHaveCSS('outline-offset', '3px');
    // And it stops short of the ribbon, on the smallest phone too.
    for (const width of [320, 412, 1280]) {
      await page.setViewportSize({ width, height: 700 });
      const clear = await name.evaluate((h) => {
        const book = h.closest('.guidebook__book') as HTMLElement;
        const ribbon = getComputedStyle(book, '::after');
        const px = parseFloat;
        const left =
          book.getBoundingClientRect().right -
          px(getComputedStyle(book).borderRightWidth) -
          px(ribbon.right) -
          px(ribbon.width) -
          px(ribbon.borderLeftWidth) -
          px(ribbon.borderRightWidth);
        const own = getComputedStyle(h);
        const ring = h.getBoundingClientRect().right + px(own.outlineOffset) + px(own.outlineWidth);
        return left - ring;
      });
      expect(clear, `at ${width} px`).toBeGreaterThanOrEqual(0);
    }
  });

  test('a guild’s chapter that won’t download is left out, heading and all', async ({ page }) => {
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    let missed = 0;
    await page.route('**/assets/guide-*.js', (route) => {
      missed++;
      return route.abort();
    });
    await page.goto('/guidebook');
    const { contents, entry, title, turn } = book(page);
    // Both guilds’ downloads have failed; before that, the book looks the same while it loads.
    await expect.poll(() => missed).toBe(2);
    await expect(contents.getByRole('heading')).toHaveText(
      Object.keys(CONTENTS).filter((g) => g !== 'The guilds'),
    );
    // The book is read straight past the missing pages.
    await entry('The Arena').click();
    await turn.getByRole('button', { name: 'After: XP and levels' }).click();
    await expect(title('XP and levels')).toBeFocused();
  });

  test('one page at a time below 720 px, two side by side from 720 px', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'sets its own sizes; one run is enough');
    await page.setViewportSize({ width: 719, height: 900 });
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.goto('/guidebook');
    const { contents, shown, entry, title, all, keeper } = book(page);
    await expect(contents.getByRole('heading', { name: 'The guilds' })).toBeVisible();
    await expect(shown).toBeHidden();
    // Widened at the contents, as when a phone is turned: the right-hand page is not left blank.
    await page.setViewportSize({ width: 720, height: 900 });
    await expect(title('Finding your way')).toBeVisible();
    await entry('Your House').click();
    const sideBySide = async () => {
      await expect(contents).toBeVisible();
      await expect(title('Your House')).toBeVisible();
      await expect(all).toBeHidden();
      const [left, right, name] = await Promise.all(
        [contents, shown, page.getByRole('heading', { level: 1 })].map((l) => l.boundingBox()),
      );
      if (!left || !right || !name) throw new Error('not on screen');
      expect(left.x + left.width).toBeLessThanOrEqual(right.x);
      expect(right.y).toBeLessThan(left.y + left.height);
      // The book's title is on the left-hand page, not across the top of both.
      expect(name.x + name.width).toBeLessThanOrEqual(right.x);
    };
    await sideBySide();
    await page.setViewportSize({ width: 719, height: 900 });
    await expect(title('Your House')).toBeVisible();
    await expect(contents).toBeHidden();
    await expect(keeper).toBeHidden();
    await all.click();
    await expect(contents).toBeVisible();
    await expect(shown).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 900 });
    await entry('Your House').click();
    await sideBySide();
  });

  // What is wider than the screen, or than its own box.
  const spills = (page: import('@playwright/test').Page) =>
    page.evaluate(() => {
      const edge = document.documentElement.clientWidth;
      return {
        sideways: document.documentElement.scrollWidth - edge,
        cut: [...document.querySelectorAll('main :is(h1, h2, h3, h4, p, li, dt, dd, button, a)')]
          .filter((e) => {
            if (!e.checkVisibility()) return false;
            const r = e.getBoundingClientRect();
            const inside = e.clientWidth > 1 && e.scrollWidth > e.clientWidth + 1;
            return r.right > edge + 0.5 || r.left < -0.5 || inside;
          })
          .map((e) => e.textContent),
      };
    });

  for (const { width, large } of [
    { width: 320, large: false },
    { width: 412, large: false },
    { width: 768, large: false },
    { width: 1280, large: false },
    { width: 320, large: true },
  ])
    test(`at ${width} px${large ? ' with 200% text' : ''} nothing scrolls sideways, on the contents or any page`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'desktop', 'sets its own sizes; one run is enough');
      await page.setViewportSize({ width, height: 800 });
      await signedIn(page, [], [], { unlocked: 3, runs: 2 });
      await page.goto('/guidebook');
      const { contents, entry, title, turn, all } = book(page);
      await expect(contents.getByRole('heading', { name: 'The guilds' })).toBeVisible();
      if (large) {
        const size = () => entry('Songs').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
        const usual = await size();
        // Twice the city's own 112.5%.
        await page.addStyleTag({ content: ':root { font-size: 225%; }' });
        expect(await size(), 'the book’s words grow with the player’s').toBeGreaterThan(
          usual * 1.9,
        );
      }
      expect(await spills(page), 'the contents').toEqual({ sideways: 0, cut: [] });
      for (const name of PAGES) {
        await entry(name).click();
        await expect(title(name)).toBeVisible();
        await expect(turn).toBeVisible();
        expect(await spills(page), name).toEqual({ sideways: 0, cut: [] });
        if (width < 720) await all.click();
      }
    });

  test('at 1280 px no line of a page is longer than 75 characters', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the wide screen');
    await page.setViewportSize({ width: 1280, height: 900 });
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.goto('/guidebook');
    const { contents, shown, entry, title, turn } = book(page);
    await expect(contents.getByRole('heading', { name: 'The guilds' })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // The longest line as drawn: each character's box says which line it landed on.
    const longest = () =>
      shown.evaluate((article) => {
        const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        let max = '';
        let line = '';
        let bottom = 0;
        let block: Element | null = null;
        for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text) {
          let box = node.parentElement;
          while (box && getComputedStyle(box).display === 'inline') box = box.parentElement;
          for (let i = 0; i < node.length; i++) {
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            const r = range.getClientRects()[0];
            if (!r?.width) continue;
            if (box !== block || r.top + r.height / 2 > bottom) {
              block = box;
              line = '';
              bottom = r.bottom;
            }
            line += node.data.charAt(i);
            if (line.trim().length > max.length) max = line.trim();
          }
        }
        return max;
      });
    for (const name of PAGES) {
      await entry(name).click();
      await expect(title(name)).toBeVisible();
      await expect(turn).toBeVisible();
      const line = await longest();
      expect(line.length, `${name}: “${line}”`).toBeLessThanOrEqual(75);
      // The measure sees real lines, not one letter each.
      expect(line.length, name).toBeGreaterThan(20);
    }
  });
});

// A page's own address, and the browser's Back through the book (#1202). One step in, one step
// out: the contents, then one page, however many pages are turned there.
test.describe('the Guidebook’s addresses and the browser’s Back', () => {
  type Page = import('@playwright/test').Page;
  const link = (id: string) => `/guidebook?page=${id}`;
  const contentsAddress = /\/guidebook$/;
  const addressOf = (id: string) => new RegExp(`/guidebook\\?page=${id}$`);

  /** In by the player's own steps: the square, Settings, the Guidebook. */
  async function fromSettings(page: Page) {
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.goto('/');
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('link', { name: 'Guidebook' }).click();
    await expect(page).toHaveURL(contentsAddress);
    await expect(book(page).contents.getByRole('heading', { name: 'The guilds' })).toBeVisible();
  }

  async function outOfTheBook(page: Page) {
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole('link', { name: 'Guidebook' })).toBeVisible();
  }

  async function onPage(page: Page, id: string, name: string) {
    await expect(page).toHaveURL(addressOf(id));
    await expect(book(page).title(name)).toBeInViewport();
  }

  /** The book as it opened: on a phone the contents alone, wide the first page beside them. */
  async function atContents(page: Page, phone: boolean) {
    const { contents, shown, title } = book(page);
    await expect(page).toHaveURL(contentsAddress);
    await expect(contents).toBeVisible();
    if (phone) await expect(shown).toBeHidden();
    else await expect(title('Finding your way')).toBeVisible();
  }

  /** The browser's Back from a page: the contents, on the entry of the page just read. */
  async function backToContents(page: Page, phone: boolean, read: string) {
    await page.goBack();
    await atContents(page, phone);
    await expect(page).toHaveTitle('Guidebook – Waymark');
    await expect(book(page).entry(read)).toBeFocused();
    await expect(book(page).entry(read)).toBeInViewport();
  }

  test('an open page is in the address; Back returns to the contents as left, then leaves', async ({
    page,
  }, info) => {
    const phone = info.project.name === 'phone';
    await fromSettings(page);
    const { entry, title } = book(page);
    const chosen = entry('XP and levels');
    // Read this far down the contents: Back returns to the same spot, not just somewhere near.
    await chosen.evaluate((e) => e.scrollIntoView({ block: 'start' }));
    const left = (await chosen.boundingBox())?.y ?? NaN;
    await chosen.click();
    await onPage(page, 'xp', 'XP and levels');
    await expect(title('XP and levels')).toBeFocused();
    await backToContents(page, phone, 'XP and levels');
    await expect
      .poll(async () => Math.abs(((await chosen.boundingBox())?.y ?? NaN) - left))
      .toBeLessThan(2);
    await page.goBack();
    await outOfTheBook(page);
  });

  test('a reload stays on the page, and Back still goes to the contents, then out', async ({
    page,
  }, info) => {
    const phone = info.project.name === 'phone';
    await fromSettings(page);
    await book(page).entry('The Market').click();
    await onPage(page, 'market', 'The Market');
    await page.reload();
    await onPage(page, 'market', 'The Market');
    await backToContents(page, phone, 'The Market');
    await page.goBack();
    await outOfTheBook(page);
  });

  test('“All pages” leaves no step behind, however often, and after a reload too', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'phone', 'wide, the contents never leave');
    await fromSettings(page);
    const { entry, all } = book(page);
    for (const [id, name] of [
      ['market', 'The Market'],
      ['songs', 'Songs'],
    ] as const) {
      await entry(name).click();
      await onPage(page, id, name);
      await all.click();
      await atContents(page, true);
      await expect(entry(name)).toBeFocused();
    }
    // What the book knows of the way here must outlast a reload.
    await entry('Your House').click();
    await onPage(page, 'house', 'Your House');
    await page.reload();
    await onPage(page, 'house', 'Your House');
    await all.click();
    await atContents(page, true);
    await page.goBack();
    await outOfTheBook(page);
  });

  test('turning page after page is still one Back from the contents', async ({ page }, info) => {
    const phone = info.project.name === 'phone';
    await fromSettings(page);
    const { entry, title, turn } = book(page);
    // Not the first page, which a wide screen shows already: choosing it is a case of its own.
    await entry('The Notice Board').click();
    await onPage(page, 'board', 'The Notice Board');
    for (const [id, name] of [
      ['market', 'The Market'],
      ['house', 'Your House'],
      ['fellowship', 'The Fellowship'],
      ['arena', 'The Arena'],
      ['guild-morse', 'The Signal Tower'],
    ] as const) {
      await nextPress(page);
      await turn.getByRole('button', { name: `After: ${name}`, exact: true }).click();
      await onPage(page, id, name);
      await expect(title(name)).toBeFocused();
    }
    await nextPress(page);
    await turn.getByRole('button', { name: 'Before: The Arena' }).click();
    await onPage(page, 'arena', 'The Arena');
    // Wide, the contents beside the page turn it too.
    let last = 'The Arena';
    if (!phone) {
      await entry('Songs').click();
      await onPage(page, 'songs', 'Songs');
      await entry('Your streak').click();
      await onPage(page, 'streak', 'Your streak');
      last = 'Your streak';
    }
    await backToContents(page, phone, last);
    await page.goBack();
    await outOfTheBook(page);
  });

  test('turned far from the entry chosen, Back shows the entry of the page just read', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'phone', 'wide, the contents never leave');
    await fromSettings(page);
    const { entry, title, turn } = book(page);
    // Chosen at the foot of the contents, read back to a page listed well above it.
    // A moment, as a player: the entry can lie where Settings had the Guidebook’s row (#1487),
    // and a tap on that spot at once is the second of a double tap.
    await pastDoubleTap(page);
    await entry('Your data, and leaving').click();
    for (const name of PAGES.slice(PAGES.indexOf('The Market'), -1).reverse()) {
      await nextPress(page);
      await turn.getByRole('button', { name: `Before: ${name}`, exact: true }).click();
      await expect(title(name)).toBeFocused();
    }
    await backToContents(page, true, 'The Market');
    await page.goBack();
    await outOfTheBook(page);
  });

  test('wide, choosing the page that is already showing costs no Back', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'a phone shows no page until one is chosen');
    await fromSettings(page);
    const { entry, title } = book(page);
    await entry('Finding your way').click();
    await expect(title('Finding your way')).toBeFocused();
    await page.goBack();
    await outOfTheBook(page);
  });

  /** The book opened by a page’s link, all its pages in. */
  async function opened(page: Page, project: string, id: string) {
    await smallest(page, project);
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.goto(link(id));
    await expect(page.locator('#guidebook-entry-guild-arabic')).toBeAttached();
    await expect(page.locator('#guidebook-page-title')).toBeVisible();
  }

  // The contents, or the next page, come under the finger that is still tapping (#1463).
  for (const [id, name] of [
    ['xp', 'XP and levels'],
    ['goal', 'The daily goal'],
  ] as const)
    test(`a double tap on “All pages” from ${name} stays on the contents`, async ({
      page,
      hasTouch,
    }, info) => {
      test.skip(info.project.name !== 'phone', 'wide, the contents never leave');
      await opened(page, info.project.name, id);
      await doublePress(page, book(page).all, hasTouch);
      await atContents(page, true);
    });

  for (const { from, turnTo, to, only } of [
    { from: 'ranks', turnTo: 'Before: The daily goal', to: 'goal' },
    { from: 'fellowship', turnTo: 'After: The Arena', to: 'arena', only: 'phone' },
    { from: 'way', turnTo: 'After: The Notice Board', to: 'board', only: 'desktop' },
  ])
    test(`a double press on “${turnTo}” turns one page`, async ({ page, hasTouch }, info) => {
      test.skip(!!only && info.project.name !== only, 'the next button is elsewhere there');
      await opened(page, info.project.name, from);
      await doublePress(page, book(page).turn.getByRole('button', { name: turnTo }), hasTouch);
      await expect(page).toHaveURL(addressOf(to));
    });

  test('leafing at an ordinary pace, a press every 700 ms, turns a page each time', async ({
    page,
    hasTouch,
  }, info) => {
    await opened(page, info.project.name, 'way');
    const { turn } = book(page);
    for (const [name, id] of [
      ['After: The Notice Board', 'board'],
      ['After: The Market', 'market'],
      ['After: Your House', 'house'],
      ['Before: The Market', 'market'],
      ['Before: The Notice Board', 'board'],
    ] as const) {
      // The pace under test.
      await page.waitForTimeout(700);
      const next = turn.getByRole('button', { name, exact: true });
      await (hasTouch ? next.tap() : next.click());
      await expect(page).toHaveURL(addressOf(id));
    }
  });

  test('a double tap on Nour in the square opens the book on its contents', async ({
    page,
    hasTouch,
  }, info) => {
    test.skip(info.project.name !== 'phone', 'wide, nothing of the book is under Nour');
    await smallest(page, info.project.name);
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.goto('/');
    await expect(page.getByText('Adam', { exact: true })).toBeVisible();
    await doublePress(page, keeper(page), hasTouch);
    await atContents(page, true);
  });

  test('a double tap on an entry is one step', async ({ page }, info) => {
    const phone = info.project.name === 'phone';
    await fromSettings(page);
    // Two real taps in one place: a phone's second one lands on whatever the page put there.
    await book(page).entry('The Market').dblclick();
    await onPage(page, 'market', 'The Market');
    await backToContents(page, phone, 'The Market');
    await page.goBack();
    await outOfTheBook(page);
  });

  test('Forward after Back opens the page again, its title focused', async ({ page }, info) => {
    const phone = info.project.name === 'phone';
    await fromSettings(page);
    const { entry, title } = book(page);
    await entry('The Arena').click();
    await onPage(page, 'arena', 'The Arena');
    await backToContents(page, phone, 'The Arena');
    await page.goForward();
    await onPage(page, 'arena', 'The Arena');
    await expect(title('The Arena')).toBeFocused();
    await backToContents(page, phone, 'The Arena');
    await page.goBack();
    await outOfTheBook(page);
  });

  test('“Take me there” and then Back returns to the page it was read on', async ({
    page,
  }, info) => {
    const phone = info.project.name === 'phone';
    await fromSettings(page);
    const { shown, entry, all } = book(page);
    await entry('The Market').click();
    await shown.getByRole('link', { name: 'Take me there' }).click();
    await expect(page).toHaveURL(/\/market$/);
    await page.goBack();
    // Where they left it: with its picture the page is taller than a laptop's screen (#976).
    await expect(page).toHaveURL(addressOf('market'));
    await expect(book(page).title('The Market')).toBeVisible();
    await expect(shown.getByRole('link', { name: 'Take me there' })).toBeInViewport();
    // The book's own way back still knows the contents are behind it.
    if (phone) {
      await all.click();
      await atContents(page, true);
    } else await backToContents(page, false, 'The Market');
    await page.goBack();
    await outOfTheBook(page);
  });

  // Holds today: the book starts over after “Back to the square” (the focus test above).
  test('“Back to the square” from a page leaves no page to go back through', async ({
    page,
  }, info) => {
    const phone = info.project.name === 'phone';
    await fromSettings(page);
    const { entry, title, turn } = book(page);
    await entry('The Market').click();
    await turn.getByRole('button', { name: 'After: Your House' }).click();
    await expect(title('Your House')).toBeFocused();
    await page.getByRole('link', { name: '← Back to the square' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('a.city__place').first()).toBeVisible();
    await page.goBack();
    await atContents(page, phone);
    await page.goBack();
    await outOfTheBook(page);
  });

  test('“Show me around again” after reading a page leaves no page to go back through', async ({
    page,
  }, info) => {
    const phone = info.project.name === 'phone';
    await fromSettings(page);
    const { entry, title, all } = book(page);
    await entry('The Market').click();
    await expect(title('The Market')).toBeFocused();
    if (phone) await all.click();
    await page.getByRole('button', { name: 'Show me around again' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(nour(page).getByRole('status')).toHaveText(MEET);
    await page.goBack();
    await atContents(page, phone);
    await page.goBack();
    await outOfTheBook(page);
  });

  for (const [id, name] of [
    ['market', 'The Market'],
    ['guild-morse', 'The Signal Tower'],
  ] as const)
    test(`a link to ${name}’s page opens it, and its ways back stay in the app`, async ({
      page,
    }, info) => {
      const phone = info.project.name === 'phone';
      await signedIn(page, [], [], { unlocked: 3, runs: 2 });
      // The link is followed from another site: nothing of Waymark's is behind it.
      const elsewhere = 'http://elsewhere.test/';
      await page.route(elsewhere, (route) =>
        route.fulfill({ contentType: 'text/html', body: '<title>A message</title>' }),
      );
      await page.goto(elsewhere);
      await page.goto(link(id));
      await onPage(page, id, name);
      await expect(page).toHaveTitle(`${name} – Guidebook – Waymark`);
      const { contents, entry, all } = book(page);
      if (phone) {
        await expect(contents).toBeHidden();
        await all.click();
        await atContents(page, true);
        await expect(entry(name)).toBeFocused();
      } else await expect(entry(name)).toHaveAttribute('aria-current', 'page');
      // That left no step behind either: one Back is out of the app, to where they were.
      await page.goBack();
      await expect(page).toHaveURL(elsewhere);
    });

  /** The guilds' chapters on a slow line: they arrive when the test lets them. */
  async function slowGuilds(page: Page) {
    let release = () => {};
    const line = new Promise<void>((resolve) => (release = resolve));
    let asked = 0;
    await page.route('**/assets/guide-*.js', async (route) => {
      asked++;
      await line;
      await route.continue();
    });
    return { asked: () => asked, release: () => release() };
  }
  const coming = (page: Page) => page.getByRole('status').filter({ hasText: 'Opening the doors…' });

  /** After ten seconds the waiting line says it is late and offers a reload. */
  const late = (page: Page) => page.getByRole('button', { name: 'Try again' });

  /** The ribbon is drawn on the book, over whatever is under it: the waiting line isn't. */
  async function clearOfRibbon(page: Page) {
    const [line, ribbon] = await Promise.all([
      coming(page).boundingBox(),
      page.locator('.guidebook__book').evaluate((e) => {
        const box = e.getBoundingClientRect();
        const it = getComputedStyle(e, '::after');
        const px = (v: string) => parseFloat(v);
        const width = px(it.width) + px(it.borderLeftWidth) + px(it.borderRightWidth);
        const right = box.right - px(getComputedStyle(e).borderRightWidth) - px(it.right);
        const bottom = box.top + px(it.top) + px(it.height) + px(it.borderTopWidth) * 3;
        return { left: right - width, right, bottom };
      }),
    ]);
    if (!line) throw new Error('the line is not on screen');
    expect(
      line.x >= ribbon.right || line.x + line.width <= ribbon.left || line.y >= ribbon.bottom,
      `line ${JSON.stringify(line)}, ribbon ${JSON.stringify(ribbon)}`,
    ).toBe(true);
  }

  /** A link to a guild's page, waiting so long that the line says it is late. */
  async function waitingLate(page: Page) {
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.clock.install();
    const slow = await slowGuilds(page);
    await page.goto(link('guild-morse'));
    await expect.poll(slow.asked).toBe(2);
    await page.clock.fastForward(11_000);
    await expect(late(page)).toBeVisible();
  }

  test('at 320 px with 200% text the late line has room to be read', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'sets its own sizes; one run is enough');
    await page.setViewportSize({ width: 320, height: 800 });
    await waitingLate(page);
    await page.addStyleTag({ content: ':root { font-size: 225%; }' });
    const [line, button, leaf] = await Promise.all(
      [coming(page), late(page), page.locator('.guidebook__waiting')].map((l) => l.boundingBox()),
    );
    if (!line || !button || !leaf) throw new Error('not on screen');
    expect(line.width).toBeGreaterThanOrEqual(150);
    expect(button.x).toBeGreaterThanOrEqual(leaf.x);
    expect(button.x + button.width).toBeLessThanOrEqual(leaf.x + leaf.width);
    await clearOfRibbon(page);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBe(0);
  });

  test('turned during a late wait, the line and “Try again” stay', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'sets its own sizes; one run is enough');
    await page.setViewportSize({ width: 390, height: 844 });
    await waitingLate(page);
    for (const width of [844, 390]) {
      await page.setViewportSize({ width, height: 844 });
      // At once: a wait that started again would take another ten seconds to say it is late.
      await expect(late(page)).toBeVisible({ timeout: 1000 });
    }
  });

  test('a link to a guild’s page waits for the guild’s chapter, then shows it', async ({
    page,
  }, info) => {
    const phone = info.project.name === 'phone';
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.clock.install();
    const slow = await slowGuilds(page);
    await page.goto(link('guild-morse'));
    await expect.poll(slow.asked).toBe(2);
    // It says the page is coming, in view, and no other page stands in for it.
    await expect(coming(page)).toBeInViewport();
    await expect(book(page).shown).toHaveCount(0);
    await page.clock.fastForward(11_000);
    await expect(late(page)).toBeVisible();
    // The late line is longer: the ribbon covers none of it.
    await clearOfRibbon(page);
    // The keyboard meets things as the eye does: a phone shows the wait first, wide the contents.
    await page.getByRole('link', { name: '← Back to the square' }).focus();
    await page.keyboard.press('Tab'); // the message icon, across from the way back (#1555)
    await page.keyboard.press('Tab');
    await expect(phone ? late(page) : book(page).entry('Finding your way')).toBeFocused();
    await page.getByRole('link', { name: '← Back to the square' }).focus();
    slow.release();
    await onPage(page, 'guild-morse', 'The Signal Tower');
    await expect(coming(page)).toHaveCount(0);
    await expect(book(page).title('The Signal Tower')).not.toBeFocused();
  });

  for (const held of ['“Try again”', 'the contents'])
    test(`the page arrives while the keyboard is on ${held}: focus is not lost`, async ({
      page,
    }, info) => {
      const phone = info.project.name === 'phone';
      await signedIn(page, [], [], { unlocked: 3, runs: 2 });
      await page.clock.install();
      const slow = await slowGuilds(page);
      await page.goto(link('guild-morse'));
      await expect.poll(slow.asked).toBe(2);
      await page.clock.fastForward(11_000);
      const at = held === 'the contents' ? book(page).entry('Songs') : late(page);
      await at.focus();
      await expect(at).toBeFocused();
      slow.release();
      await expect(coming(page)).toHaveCount(0);
      // A phone hides what was held, so the page's title takes it; wide, the contents stay.
      if (phone) await expect(book(page).title('The Signal Tower')).toBeFocused();
      else if (held === 'the contents') await expect(at).toBeFocused();
      else await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    });

  test('scrolled down during the wait, the page still arrives with its top in view', async ({
    page,
  }) => {
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    const slow = await slowGuilds(page);
    await page.goto(link('guild-morse'));
    await expect.poll(slow.asked).toBe(2);
    await book(page).entry('Your data, and leaving').scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    slow.release();
    await expect(book(page).title('The Signal Tower')).toBeInViewport({ ratio: 1 });
  });

  test('a page chosen during the wait is one step: Back gives the contents', async ({
    page,
  }, info) => {
    const phone = info.project.name === 'phone';
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    const elsewhere = 'http://elsewhere.test/';
    await page.route(elsewhere, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<title>A message</title>' }),
    );
    const slow = await slowGuilds(page);
    await page.goto(elsewhere);
    await page.goto(link('guild-morse'));
    await expect.poll(slow.asked).toBe(2);
    await book(page).entry('Songs').click();
    await onPage(page, 'songs', 'Songs');
    await backToContents(page, phone, 'Songs');
    await page.goBack();
    await expect(page).toHaveURL(elsewhere);
    slow.release();
  });

  test('“Back to the square” from a page opened by its link leaves no extra step', async ({
    page,
  }, info) => {
    const phone = info.project.name === 'phone';
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    const elsewhere = 'http://elsewhere.test/';
    await page.route(elsewhere, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<title>A message</title>' }),
    );
    await page.goto(elsewhere);
    await page.goto(link('market'));
    await onPage(page, 'market', 'The Market');
    await page.getByRole('link', { name: '← Back to the square' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('a.city__place').first()).toBeVisible();
    await page.goBack();
    await atContents(page, phone);
    await page.goBack();
    await expect(page).toHaveURL(elsewhere);
  });

  test('a friend’s link, opened signed out, shows its page after signing in', async ({ page }) => {
    await fakeSupabase(page);
    await page.goto(link('market'));
    await page.getByLabel('Email').fill('adam@example.com');
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await onPage(page, 'market', 'The Market');
  });

  // No such page: a made-up one, a guild that isn't there, and an empty name.
  const NOWHERE = ['nowhere', 'guild-nowhere', ''];

  test('a link to a page that doesn’t exist shows the contents', async ({ page }, info) => {
    const phone = info.project.name === 'phone';
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    for (const id of NOWHERE) {
      await page.goto(link(id));
      const { contents, shown, title, keeper } = book(page);
      await expect(contents.getByRole('heading', { name: 'The guilds' })).toBeVisible();
      await expect(keeper).toBeVisible();
      if (phone) await expect(shown).toBeHidden();
      else await expect(title('Finding your way')).toBeVisible();
      await expect(page.getByText('Something went wrong')).toHaveCount(0);
    }
  });

  test('from the contents a dead link showed, a page opens and Back returns to them', async ({
    page,
  }, info) => {
    const phone = info.project.name === 'phone';
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.goto(link('guild-nowhere'));
    const { contents, shown, entry, title } = book(page);
    await expect(contents.getByRole('heading', { name: 'The guilds' })).toBeVisible();
    await entry('Songs').click();
    await onPage(page, 'songs', 'Songs');
    await page.goBack();
    // Whatever the address says now, it is the contents again, and still in the book.
    await expect(entry('Songs')).toBeFocused();
    await expect(contents).toBeVisible();
    if (phone) await expect(shown).toBeHidden();
    else await expect(title('Finding your way')).toBeVisible();
  });

  test('a link to a guild’s page whose chapter won’t download shows the contents', async ({
    page,
  }, info) => {
    const phone = info.project.name === 'phone';
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.route('**/assets/guide-*.js', (route) => route.abort());
    await page.goto(link('guild-morse'));
    const { contents, shown, title } = book(page);
    // The guilds' heading is gone only once both downloads have failed, unlike while they load.
    await expect(contents.getByRole('button', { name: 'Songs' })).toBeVisible();
    await expect(contents.getByRole('heading')).toHaveText(
      Object.keys(CONTENTS).filter((g) => g !== 'The guilds'),
    );
    if (phone) await expect(shown).toBeHidden();
    else await expect(title('Finding your way')).toBeVisible();
  });
});

// A newcomer's first day, end to end, on a phone (the-guide.md §9; #414): an invited friend
// with nothing seen meets the first page, the welcome, an introduction, a place's card, the
// next introduction and the Guidebook.
test('an invited friend finds their way on a phone, start to finish', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'the newcomer arrives on a phone');
  const updates: unknown[] = [];
  await signedIn(page, updates, [], null, [], {
    firstPage: true,
    guideSeen: [],
    gold: 0,
    fellowship: { friends: [friendCard('00000000-0000-0000-0000-0000000000a1', 'Adam')] },
  });
  await page.goto('/');
  // The first page, as before the guide: nothing from Nour over it.
  const first = page.getByRole('dialog', { name: 'Waymark' });
  await expect(nour(page)).toHaveCount(0);
  await first.getByRole('button', { name: 'Look around the square first' }).click();
  // The welcome, four steps.
  const card = nour(page);
  await walk(page);
  // The next visit: the Notice Board's introduction, then its card inside.
  await page.reload();
  await expect(card.getByRole('status')).toHaveText(/The Notice Board has today’s quests/);
  await card.getByRole('button', { name: 'Got it' }).click();
  await page
    .getByRole('navigation', { name: 'Places' })
    .getByRole('link', { name: /Quests|Notice Board/ })
    .click();
  await expect(page).toHaveURL(/\/notice-board$/);
  const about = page.getByRole('region', { name: 'About The Notice Board' });
  await expect(about).toContainText('Today’s quests');
  await about.getByRole('button', { name: 'Got it' }).click();
  await page.getByRole('link', { name: 'Back to the square' }).click();
  // Then the friend who invited them.
  await page.reload();
  await expect(card.getByRole('status')).toHaveText(/Your friend is in town/);
  // And the Guidebook, from Settings, says what each place is for.
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('link', { name: 'Guidebook' }).click();
  await page.getByRole('button', { name: 'Your House' }).click();
  await expect(page.getByRole('article')).toContainText('The cupboard dresses your traveler');
  // All of it is kept on the account.
  await expect
    .poll(() => updates)
    .toContainEqual({
      guide_seen: expect.arrayContaining(['card:board', 'intro:board', 'welcome']) as unknown,
    });
});

// One voice at a time (the-guide.md R5, R9; #408): a level-up and Nour never show together, and
// once a celebration has had the square, Nour waits for the next visit.
test('a level-up has the square to itself, and Nour waits for the next visit', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'phone', 'the phone is where they would stack');
  test.setTimeout(60_000);
  await signedIn(page, [], [], null, [], { guideSeen: ['welcome'] });
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/save_session`, (route) =>
    route.fulfill({
      json: {
        duplicate: false,
        award: {
          ...WALLET,
          xp: 140,
          xp_earned: 12,
          gold_earned: 0,
          gems_earned: 0,
          level_before: 4,
          level: 5,
          today: { ...TODAY, minutes: TODAY.minutes + 1 },
        },
      },
    }),
  );
  // From the square into the tower, the way a player goes, so Back returns there.
  await page.goto('/');
  await page.evaluate(() => {
    history.pushState(null, '', '/signal-tower?run=short');
    dispatchEvent(new Event('wm:navigate'));
  });
  await page.getByRole('button', { name: /Instant Recognition/ }).click();
  await page.getByRole('button', { name: 'Start round' }).click();
  await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
  await page
    .getByRole('group', { name: 'Letter keys' })
    .or(page.getByLabel('Letter keys'))
    .getByRole('button', { name: 'K', exact: true })
    .click();
  const levelUp = page.getByRole('dialog', { name: 'Level 5' });
  await expect(levelUp).toBeVisible({ timeout: 20_000 });
  // Back to the square with the celebration still open: it keeps the square, and Nour is quiet.
  for (let i = 0; i < 3 && new URL(page.url()).pathname !== '/'; i++) await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(levelUp).toBeVisible();
  await expect(nour(page)).toHaveCount(0);
  await levelUp.getByRole('button', { name: 'Continue' }).click();
  await expect(levelUp).toHaveCount(0);
  await expect(nour(page)).toHaveCount(0);
  // The next visit to the square is Nour's.
  await page.getByRole('navigation', { name: 'Places' }).getByRole('link').first().click();
  await page.getByRole('link', { name: '← Square' }).click();
  await expect(nour(page).getByRole('status')).toHaveText(/The Notice Board has today’s quests/);
});

// The card never covers the place it talks about (the-guide.md §3.2): on a phone it sits under
// the HUD, over the sky; on a wide screen it moves away from the House's corner.
test.describe('Nour’s card leaves the place in view', () => {
  const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  test('the Notice Board, on a small phone', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'sets its own small screen');
    await page.setViewportSize({ width: 375, height: 667 });
    await signedIn(page, [], [], { unlocked: 3, runs: 2 }, [], { guideSeen: ['welcome'] });
    await page.goto('/');
    const card = nour(page);
    await expect(card.getByRole('status')).toHaveText(/The Notice Board has today’s quests/);
    const sign = page.locator('.city__plaque', { hasText: 'Notice Board' });
    // An upright view shows a sign once it is wholly in it (#1011).
    await sign.evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));
    await expect(sign).toBeVisible();
    const [a, b] = [await card.boundingBox(), await sign.boundingBox()];
    expect(a && b && !overlap(a, b)).toBe(true);
  });

  test('the House, on a wide screen', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'the wide screen');
    await signedIn(page, [], [], { unlocked: 3, runs: 2 }, [], {
      guideSeen: ['welcome', 'intro:board'],
      gold: 0,
      fellowship: { friends: [friendCard('00000000-0000-0000-0000-0000000000a1', 'Adam')] },
    });
    await page.goto('/');
    const card = nour(page);
    await expect(card.getByRole('status')).toHaveText(/Fellowship/);
    const sign = page.locator('.city__plaque', { hasText: /Your House|House/ });
    const [a, b] = [await card.boundingBox(), await sign.boundingBox()];
    expect(a && b && !overlap(a, b)).toBe(true);
  });
});

// A phone on its side (#1472): the card never hides the place it speaks of.
const without = (id: string) => GUIDE_SAID.filter((said) => said !== id);
// The Arena is introduced at five steps of a road done: a run, a listening round, 8 sending drills.
const fiveSteps = { unlocked: 6, runs: 2, recognition: { rounds: 1 }, sending: { drills: 8 } };
const friend = { friends: [friendCard('00000000-0000-0000-0000-0000000000a1', 'Adam')] };
for (const [place, morse, more] of [
  ['board', { unlocked: 3, runs: 2 }, { guideSeen: ['welcome'] }],
  [
    'house',
    { unlocked: 3, runs: 2 },
    { guideSeen: ['welcome', 'intro:board'], fellowship: friend },
  ],
  ['market', { unlocked: 3, runs: 2 }, { guideSeen: ['welcome', 'intro:board'], gold: 120 }],
  [
    'caravanserai or tower',
    { unlocked: 5, runs: 2 },
    { guideSeen: without('intro:other-hall'), gold: 0 },
  ],
  ['arena', fiveSteps, { guideSeen: without('intro:arena'), gold: 0, fellowship: friend }],
] as const) {
  for (const [width, height] of [
    [568, 320],
    [844, 390],
  ] as const) {
    test(`at ${width}x${height} Nour’s card leaves the new ${place} in sight`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'phone', 'a phone on its side');
      await page.setViewportSize({ width, height });
      await signedIn(page, [], [], morse, [], {
        ...more,
        guideSeen: [...more.guideSeen],
      });
      await page.goto('/');
      const card = nour(page);
      await expect(card.getByRole('status')).not.toBeEmpty();
      await expect(page.locator('.city__new')).toHaveCount(1);
      await page.evaluate(() => document.fonts.ready);
      const hidden = () =>
        page.locator('.city__plaque:has(.city__new)').evaluate((sign) => {
          const c = (document.querySelector('.guide') as Element).getBoundingClientRect();
          return [...sign.querySelectorAll('.city__badge, .city__new, .city__board')]
            .filter((part) => {
              const r = part.getBoundingClientRect();
              return (
                Math.min(r.right, c.right) - Math.max(r.left, c.left) > 0.5 &&
                Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top) > 0.5
              );
            })
            .map((part) => part.getAttribute('class'));
        });
      await expect.poll(hidden).toEqual([]);
    });
  }
}

// The meeting (#963): Nour's big card, with Nour in sight, on every size.
test.describe('Nour’s meeting card', () => {
  type Page = import('@playwright/test').Page;
  const newcomer = (page: Page, guideSeen: string[] = []) =>
    signedIn(page, [], [], { unlocked: 3, runs: 2 }, [], { guideSeen });

  /** What is wrong with the meeting as drawn, and the signs whose name the card lies on. */
  const look = (page: Page, room = 0) =>
    page.evaluate(async (room) => {
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const bad: string[] = [];
      const signs: string[] = [];
      const card = document.querySelector('.guide');
      const figure = document.querySelector('.city__nour');
      if (!card || !figure) return { bad: ['no card or no Nour'], signs };
      const seen = (e: Element) => e.checkVisibility({ visibilityProperty: true });
      type Box = { left: number; top: number; right: number; bottom: number };
      const meet = (a: Box, b: Box) =>
        Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
        Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
      const onScreen = (r: Box) =>
        r.left >= -0.5 &&
        r.top >= -0.5 &&
        r.right <= innerWidth + 0.5 &&
        r.bottom <= innerHeight + 0.5;
      // Pressed at (x, y) of its box, does the press land on it?
      const hit = (e: Element, x: number, y: number) => {
        const r = e.getBoundingClientRect();
        return e.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y));
      };
      const c = card.getBoundingClientRect();
      const n = figure.getBoundingClientRect();
      const style = getComputedStyle(figure);
      const out = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
      const ring = {
        left: n.left - out,
        top: n.top - out,
        right: n.right + out,
        bottom: n.bottom + out,
      };
      if (!onScreen(c) || card.scrollHeight > card.clientHeight + 1) bad.push('card cut');
      if (meet(c, ring)) bad.push('the card lies on Nour or the ring');
      if (!onScreen(ring)) bad.push('Nour or the ring is off the screen');
      const dock = document.querySelector('.city__dock');
      if (dock && seen(dock) && meet(ring, dock.getBoundingClientRect()))
        bad.push('the ring is under the dock');
      if (![0.25, 0.5, 0.75].every((y) => hit(figure, 0.5, y))) bad.push('Nour is covered');
      const buttons = [...card.querySelectorAll('button')];
      if (buttons.length !== 2) bad.push(`${buttons.length} buttons`);
      for (const b of buttons) {
        const r = b.getBoundingClientRect();
        const whole =
          onScreen(r) && [0.15, 0.5, 0.85].every((x) => hit(b, x, 0.25) && hit(b, x, 0.75));
        if (!whole || r.width < 44 || r.height < 44) bad.push(`${b.textContent} is not whole`);
      }
      if (scrollX || scrollY) bad.push('the page scrolled');
      const wide = {
        left: c.left - room,
        top: c.top - room,
        right: c.right + room,
        bottom: c.bottom + room,
      };
      for (const sign of document.querySelectorAll('.city__plaque')) {
        if (seen(sign) && meet(wide, sign.getBoundingClientRect()))
          signs.push(sign.textContent ?? '');
      }
      return { bad, signs };
    }, room);

  test('on every size the card, Nour, the ring and both buttons are in sight', async ({
    page,
  }, info) => {
    const sizes: [[number, number], ...[number, number][]] =
      info.project.name === 'phone'
        ? [
            [390, 664],
            [320, 568],
            [360, 640],
            [344, 640],
            [412, 839],
            [375, 548],
            [360, 560],
            [360, 600],
            [740, 300],
            [667, 320],
          ]
        : [
            [1280, 720],
            [1280, 560],
            [1280, 520],
            [1093, 510],
            [1280, 640],
            [1920, 780],
            [1093, 720],
            [900, 720],
          ];
    // A computer’s fonts move a sign by a few px: the card keeps real room from each.
    const room = info.project.name === 'phone' ? 0 : 12;
    // Still, so the ring is measured at one size.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] });
    await newcomer(page);
    await page.goto('/');
    const card = nour(page);
    await expect(card.getByRole('status')).toHaveText(MEET);
    await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
    await expect(page.locator('.city__plaque')).toHaveCount(6);
    await page.evaluate(() => document.fonts.ready);
    const meeting: string[][] = [];
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(async () => (await look(page)).bad, { message: `at ${width}x${height}` })
        .toEqual([]);
      meeting.push((await look(page, room)).signs);
    }
    // No sign's name is covered that the step about the places, today's card, leaves clear.
    for (const step of STEPS.slice(0, -1))
      await press(card.getByRole('button', { name: step.button, exact: true }));
    await expect(card.getByRole('status')).toHaveText(STEPS[3].text);
    for (const [i, [width, height]] of sizes.entries()) {
      await page.setViewportSize({ width, height });
      const { signs } = await look(page);
      expect
        .soft(
          (meeting[i] ?? []).filter((s) => !signs.includes(s)),
          `signs under the meeting card at ${width}x${height}`,
        )
        .toEqual([]);
    }
  });

  // Where the card lies over the dock, the dock’s hidden links are out of the Tab order.
  test('a card over the dock keeps the keyboard out of it', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'phone sizes');
    await page.setViewportSize({ width: 320, height: 568 });
    await newcomer(page);
    await page.goto('/');
    const card = nour(page);
    await expect(card.getByRole('status')).toHaveText(MEET);
    const links = page.locator('.city__dock a');
    await expect(links).toHaveCount(5);
    for (const width of [320, 280]) {
      await page.setViewportSize({ width, height: 568 });
      await card.getByRole('button', { name: 'Show me around' }).focus();
      let inDock = 0;
      for (let i = 0; i < 30; i++) {
        await page.keyboard.press('Tab');
        if (await page.evaluate(() => !!document.activeElement?.closest('.city__dock'))) inDock++;
      }
      expect(inDock, `Tab stops in the covered dock at ${width}`).toBe(0);
    }
    // The next step leaves the dock as it was.
    await card.getByRole('button', { name: 'Show me around' }).click();
    for (const link of await links.all()) await expect(link).toBeVisible();
  });

  // The next card is smaller, or gone: a second press would land on what stood under the first.
  for (const [width, height, where] of [
    [320, 568, 0.5],
    [390, 664, 0.98],
    [1280, 720, 0.5],
  ] as const) {
    for (const name of ['Show me around', 'Skip']) {
      test(`a double press on ${name} at ${width}x${height} stays in the square`, async ({
        page,
      }, info) => {
        test.skip((info.project.name === 'phone') !== width < 700, 'its own sizes');
        await page.setViewportSize({ width, height });
        await newcomer(page);
        await page.goto('/');
        const card = nour(page);
        await expect(card.getByRole('status')).toHaveText(MEET);
        await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
        const box = await card.getByRole('button', { name }).boundingBox();
        if (!box) throw new Error('no button');
        const at = [box.x + box.width * where, box.y + box.height / 2] as const;
        await page.mouse.click(...at);
        await page.mouse.click(...at);
        await page.waitForTimeout(600);
        await expect(page).toHaveURL(/\/$/);
        if (name === 'Skip') return expect(card).toHaveCount(0);
        await expect(card.getByRole('status')).toHaveText(STEPS[1].text);
        // After the pause a press works again, and a key right after it is not held.
        await card.getByRole('button', { name: 'Next' }).click();
        await card.getByRole('button', { name: 'Next' }).press('Enter');
        await expect(card.getByRole('status')).toHaveText(STEPS[3].text);
      });
    }
  }

  // The compact card lies over the top bar: the bar steps aside, out of the Tab order too.
  for (const [width, height] of [
    [1366, 657],
    [667, 320],
  ] as const) {
    test(`at ${width}x${height} no Tab stop lies under the card`, async ({ page }, info) => {
      test.skip((info.project.name === 'phone') !== width < 700, 'its own sizes');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width, height });
      await newcomer(page);
      await page.goto('/');
      const card = nour(page);
      await expect(card.getByRole('status')).toHaveText(MEET);
      await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
      const bar = page.locator('.lobby__top');
      await card.getByRole('button', { name: 'Show me around' }).focus();
      const under: string[] = [];
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press('Tab');
        const hidden = await page.evaluate(() => {
          const e = document.activeElement;
          const c = document.querySelector('.guide');
          if (!c || !e || e === document.body || c.contains(e)) return null;
          const r = e.getBoundingClientRect();
          const o = c.getBoundingClientRect();
          const inside =
            r.left >= o.left && r.right <= o.right && r.top >= o.top && r.bottom <= o.bottom;
          return inside ? e.getAttribute('aria-label') || e.textContent : null;
        });
        if (hidden) under.push(hidden);
      }
      expect(under).toEqual([]);
      await expect(bar).toBeHidden();
      await press(card.getByRole('button', { name: 'Show me around' }));
      await expect(bar).toBeVisible();
    });
  }

  test('the meeting’s words are the size of the next step’s', async ({ page }, info) => {
    const phone = info.project.name === 'phone';
    await page.setViewportSize(phone ? { width: 390, height: 664 } : { width: 1366, height: 657 });
    await newcomer(page);
    await page.goto('/');
    const card = nour(page);
    const text = card.getByRole('status');
    await expect(text).toHaveText(MEET);
    const size = () => text.evaluate((e) => getComputedStyle(e).fontSize);
    const meeting = await size();
    await press(card.getByRole('button', { name: 'Show me around' }));
    await expect(text).toHaveText(STEPS[1].text);
    expect(meeting).toBe(await size());
  });

  test('with the browser’s text at 125% the card stays off Nour', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'phone sizes');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 360, height: 640 });
    // The browser's own setting, which the CSS's em media queries follow.
    const browser = await page.context().newCDPSession(page);
    await browser.send('Page.enable');
    await browser.send('Page.setFontSizes', { fontSizes: { standard: 20 } });
    await newcomer(page);
    await page.goto('/');
    await expect(nour(page).getByRole('status')).toHaveText(MEET);
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(async () => (await look(page)).bad).toEqual([]);
  });

  // Very large text, and windows smaller than the layout’s table counts (a phone zoomed in): the
  // card may scroll, and everything on it can still be read and pressed.
  for (const [what, css, sizes] of [
    [
      'with very large text',
      ':root { font-size: 225% }',
      [
        [320, 568],
        [390, 664],
        [667, 320],
      ],
    ],
    [
      'on a very small window',
      '',
      [
        [195, 332],
        [280, 600],
        [422, 195],
      ],
    ],
  ] as const) {
    test(`${what} the card stays on screen, and both buttons can be reached`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'phone', 'phone sizes');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 320, height: 568 });
      await newcomer(page);
      await page.goto('/');
      const card = nour(page);
      await expect(card.getByRole('status')).toHaveText(MEET);
      await page.addStyleTag({ content: css || '/* as it is */' });
      await page.evaluate(() => document.fonts.ready);
      for (const [width, height] of sizes) {
        const at = `at ${width}x${height}`;
        await page.setViewportSize({ width, height });
        const wrong = () =>
          card.evaluate((c) => {
            const bad: string[] = [];
            const r = c.getBoundingClientRect();
            if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5) bad.push('off screen');
            if (document.documentElement.scrollWidth > innerWidth) bad.push('the page is too wide');
            if (r.bottom > innerHeight + 0.5) bad.push('off the bottom');
            const scrolls = c.scrollHeight > c.clientHeight + 1;
            if (scrolls && !['auto', 'scroll'].includes(getComputedStyle(c).overflowY))
              bad.push('spills without scrolling');
            if (c.scrollWidth > c.clientWidth + 1) bad.push('too wide');
            for (const b of c.querySelectorAll('button')) {
              b.scrollIntoView({ block: 'nearest' });
              const box = b.getBoundingClientRect();
              const hit = document.elementFromPoint(
                box.left + box.width / 2,
                box.top + box.height / 2,
              );
              if (!b.contains(hit)) bad.push(`${b.textContent} cannot be reached`);
              if (b.scrollWidth > b.clientWidth) bad.push(`${b.textContent} spills`);
              if (box.left < r.left - 0.5 || box.right > r.right + 0.5)
                bad.push(`${b.textContent} sticks out of the card`);
            }
            return bad;
          });
        await expect.poll(wrong, { message: at }).toEqual([]);
        // By keyboard: from a button, the arrows bring the card's first words back.
        await card.getByRole('button', { name: 'Show me around' }).focus();
        for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowUp');
        await expect.poll(() => card.evaluate((c) => c.scrollTop), { message: at }).toBe(0);
      }
    });
  }

  // At 225% text on a small phone the view slides down as well as along (#1472).
  for (const larger of [false, true]) {
    test(`the upright view stands where Nour can be seen, wherever it was left${larger ? ', text at 225% on a small phone' : ''}`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'phone', 'wide, the whole square shows');
      if (larger) await page.setViewportSize({ width: 320, height: 568 });
      // The Notice Board's introduction waits too: it would take the view to the board.
      await newcomer(page, ['welcome']);
      await page.goto('/');
      if (larger) await page.addStyleTag({ content: ':root { font-size: 225% !important; }' });
      await expect(nour(page).getByRole('status')).toHaveText(
        /The Notice Board has today’s quests/,
      );
      const view = page.locator('.city__view');
      if (larger)
        await expect
          .poll(() => view.evaluate((e) => e.scrollHeight - e.clientHeight))
          .toBeGreaterThan(0);
      // From this far back Nour is in the view at either end of the pan (#1472).
      if (!larger)
        for (const end of [0, 1e6]) {
          await view.evaluate((e, x) => (e.scrollLeft = x), end);
          await expect(keeper(page)).toBeInViewport({ ratio: 0.99 });
        }
      // Twice at large text: the second time the card and the square appear at the same moment.
      for (let replay = 0; replay < (larger ? 2 : 1); replay++) {
        // Left at the far end of the square, as low as it goes, then into the book.
        await view.evaluate((e) => e.scrollTo(e.scrollWidth, e.scrollHeight));
        await page.getByRole('link', { name: 'Settings' }).click();
        await page.getByRole('link', { name: 'Guidebook' }).click();
        await page.getByRole('button', { name: 'Show me around again' }).click();
        await expect(nour(page).getByRole('status')).toHaveText(MEET);
        await expect(keeper(page), `replay ${replay}`).toBeInViewport({ ratio: 0.99 });
        // Whole: nothing lies over her head, middle or feet.
        await expect
          .poll(
            () =>
              keeper(page).evaluate((el) => {
                const r = el.getBoundingClientRect();
                // The air in her box takes no press (#1594): for this look, the whole box does, so
                // only what lies over it is found.
                const box = el as HTMLElement;
                box.style.pointerEvents = 'auto';
                const under = [0.1, 0.5, 0.9].filter(
                  (y) =>
                    !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height * y)),
                );
                box.style.pointerEvents = '';
                return under;
              }),
            `replay ${replay}`,
          )
          .toEqual([]);
      }
    });
  }
});
