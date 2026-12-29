import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures.ts';
import { fakeSupabase, GUIDE_SAID, PASSWORD, signedIn } from './fake-supabase.ts';

/** What a first welcome saves (#1600): itself, and the release the player started with. */
const NEWEST = (
  JSON.parse(readFileSync('content/core/news.json', 'utf8')) as { releases: { version: string }[] }
).releases[0]?.version;
const WELCOMED = [`news:${NEWEST?.replaceAll('.', '-')}`, 'welcome'];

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
const TOP_BAR =
  'Up top: your level, your gold and gems, and your streak, the days in a row you’ve met your daily goal.';
const PLACES =
  'Every building is a place you can go into. I’ll show you each one when it’s useful.';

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
    // By keyboard: Skip is a step back, and the way on keeps the focus from step to step.
    const button = (name: string) => card.getByRole('button', { name, exact: true });
    await button('Show me around').focus();
    await page.keyboard.press('Shift+Tab');
    await expect(button('Skip')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(button('Show me around')).toBeFocused();
    // A screen reader hears each new line only if the live region stays the same element.
    await status.evaluate((e) => e.setAttribute('data-same', ''));
    await page.keyboard.press('Enter');
    // From here, today's card: no job under the name, the small portrait, Nour not ringed.
    await expect(status).toHaveText('This line always says what to do next.');
    await expect(status).toHaveAttribute('data-same', '');
    await expect(card.getByText('The lamplighter', { exact: true })).toHaveCount(0);
    expect(await portrait()).toBeLessThanOrEqual(64);
    await expect(keeper(page)).toHaveCSS('outline-style', 'none');
    await expect(compassLine(page)).toHaveCSS('outline-style', 'solid');
    await expect(card.getByRole('button')).toHaveText(['Skip', 'Next']);
    await expect(button('Next')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(status).toHaveText(TOP_BAR);
    expect(await point(page)).toBe('top-bar');
    await expect(button('Next')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(status).toHaveText(PLACES);
    expect(await point(page)).toBe('places');
    // The last line has no Skip: there is nothing left to skip.
    await expect(card.getByRole('button', { name: 'Skip' })).toHaveCount(0);
    await expect(button('Got it')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(card).toHaveCount(0);
    expect(await point(page)).toBeNull();
    await expect.poll(() => updates).toContainEqual({ guide_seen: WELCOMED });
    // Nothing more in this visit; saved on the account, so the next visit has no welcome, only
    // Nour's first introduction.
    await page.reload();
    await expect(nour(page).getByRole('status')).toHaveText(/The Notice Board has today’s quests/);
  });
});

// Introductions, one at a time (the-guide.md §3.3, R6–R8; #410).
test.describe('Nour’s introductions', () => {
  /** Where the new mark is: the places whose link wears it (a phone has a plaque and a dock). */
  const marked = (page: import('@playwright/test').Page) =>
    page
      .locator('a:has(.city__new)')
      .evaluateAll((links) => [...new Set(links.map((a) => a.getAttribute('href')))]);

  test(
    'one place at a time wears the new mark, and going in introduces it',
    { tag: '@phone' },
    async ({ page }, info) => {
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
    },
  );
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
    // Nour keeps the book, and every page is under one of four headings (#975).
    await expect(book(page).keeper).toBeVisible();
    await expect(pages.getByRole('heading')).toHaveText(Object.keys(CONTENTS));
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
    // The welcome's four steps can be had again from the book.
    await page.goto('/guidebook');
    await page.getByRole('button', { name: 'Show me around again' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(nour(page).getByRole('status')).toHaveText(MEET);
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

  test('at 320 px with 200% text nothing scrolls sideways, on the contents or any page', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await signedIn(page, [], [], { unlocked: 3, runs: 2 });
    await page.goto('/guidebook');
    const { contents, entry, title, turn, all } = book(page);
    await expect(contents.getByRole('heading', { name: 'The guilds' })).toBeVisible();
    const size = () => entry('Songs').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    const usual = await size();
    // Twice the city’s own 112.5%.
    await page.addStyleTag({ content: ':root { font-size: 225%; }' });
    expect(await size(), 'the book’s words grow with the player’s').toBeGreaterThan(usual * 1.9);
    expect(await spills(page), 'the contents').toEqual({ sideways: 0, cut: [] });
    for (const name of PAGES) {
      await entry(name).click();
      await expect(title(name)).toBeVisible();
      await expect(turn).toBeVisible();
      expect(await spills(page), name).toEqual({ sideways: 0, cut: [] });
      await all.click();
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

  test(
    'an open page is in the address; Back returns to the contents as left, then leaves',
    { tag: '@phone' },
    async ({ page }, info) => {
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
      // Page after page as Safari has it (#981): the tapped link takes no focus, so the title
      // keeps it, and every new page must still start with its title in view. A short screen.
      await page.setViewportSize({ width: 390, height: 500 });
      await entry('The Market').click();
      await onPage(page, 'market', 'The Market');
      const next = book(page).turn.getByRole('button', { name: /^After:/ });
      for (let turns = 0; turns < 2; turns++) {
        const to = (await next.getAttribute('aria-label'))?.replace('After: ', '') ?? '';
        await next.scrollIntoViewIfNeeded();
        await next.dispatchEvent('click');
        await expect(title(to)).toBeFocused();
        await expect(title(to)).toBeInViewport({ ratio: 1 });
        // Room above it for its focus ring: 3 px, 3 px out.
        expect((await title(to).boundingBox())?.y).toBeGreaterThanOrEqual(6);
      }
      await page.goBack();
      await atContents(page, true);
      await page.goBack();
      await outOfTheBook(page);
    },
  );

  test('a friend’s link, opened signed out, shows its page after signing in', async ({ page }) => {
    await fakeSupabase(page);
    await page.goto(link('market'));
    await page.getByLabel('Email').fill('adam@example.com');
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await onPage(page, 'market', 'The Market');
  });
});

// The meeting (#963): Nour's big card, with Nour in sight, on every size.
test.describe('Nour’s meeting card', () => {
  type Page = import('@playwright/test').Page;
  const newcomer = (page: Page, guideSeen: string[] = []) =>
    signedIn(page, [], [], { unlocked: 3, runs: 2 }, [], { guideSeen });

  // Very large text on a small phone: the card may scroll, and everything on it can still be read
  // and pressed.
  test('with very large text the card stays on screen, and both buttons can be reached', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 320, height: 568 });
    await newcomer(page);
    await page.goto('/');
    const card = nour(page);
    await expect(card.getByRole('status')).toHaveText(MEET);
    await page.addStyleTag({ content: ':root { font-size: 225% }' });
    await page.evaluate(() => document.fonts.ready);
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
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          if (!b.contains(hit)) bad.push(`${b.textContent} cannot be reached`);
          if (b.scrollWidth > b.clientWidth) bad.push(`${b.textContent} spills`);
          if (box.left < r.left - 0.5 || box.right > r.right + 0.5)
            bad.push(`${b.textContent} sticks out of the card`);
        }
        return bad;
      });
    await expect.poll(wrong, { message: '320x568' }).toEqual([]);
    // By keyboard: from a button, the arrows bring the card's first words back.
    await card.getByRole('button', { name: 'Show me around' }).focus();
    for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowUp');
    await expect.poll(() => card.evaluate((c) => c.scrollTop), { message: '320x568' }).toBe(0);
  });
});
