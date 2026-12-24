import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import {
  deckWord,
  emailLinkFragment,
  fakeSupabase,
  friendCard,
  GREETINGS,
  lessonWord,
  pathWord,
  signedIn,
} from './fake-supabase.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };
import { ROOF_STARTER, STARTER } from '../../src/core/home/layout.ts';

// Every screen (the Caravanserai's views each with their own content, below) against WCAG 2.2 A and AA (2.2 since #691), with axe-core (ADR 0051). Adam, 2026-11-19: "not
// automatically every CI, once we push a major release". So it runs on a release PR into `main`
// and on every local run, like the phone's full set (playwright.config.ts), and is skipped on a
// PR into `dev`.
const release = !process.env.CI || process.env.PHONE_ALL === '1';

const MORSE = { unlocked: 24, met: [...'KMURESNAPTLWI.JZ=FOY,VG5'], trials: [1, 2] };
const BASMA = '00000000-0000-0000-0000-0000000000b2';

// The Caravanserai's views need a deck, or each shows only "the deck's words haven't been loaded".
// Seeds as in each feature's own spec; `ready` is a control only the real view has.
const LESSON_ROWS = ['بيت', 'تين', 'أنا', 'بنت', 'نبي', 'يابا', 'بنّ', 'تبن', 'باب', 'بابا'].map(
  (arabic, i) => lessonWord(i + 1, arabic, `word ${i + 1}`),
);
const ARABIC = ['نعم', 'لا', 'شكرا', 'عفوا', 'آسف', 'مرحبا', 'صباح', 'أهلا'];
const WORD_ROWS = (pack.items[0]?.data.words ?? []).slice(0, 8).map((w, i) => ({
  ...deckWord(i + 1, ARABIC[i] ?? 'كلمة', w.gloss),
  item_id: w.deck,
}));
const ECHO_ROWS = ['حسك', 'حشك', 'حسن', 'حكم', 'حشم', 'هسك', 'هشك', 'هسن', 'هكم', 'هشم'].map(
  (arabic, i) => ({
    ...pathWord(i + 1, arabic, `word ${i + 1}`),
    data: {
      ...pathWord(i + 1, arabic, `word ${i + 1}`).data,
      pronunciation: i < 5 ? 'ɧask' : 'hask',
    },
  }),
);
const GUEST = { lesson: 8, done: true, guest: true, ranks: ['guest'] };
const MET5 = ['letter:alef', 'letter:beh', 'letter:teh', 'letter:noon', 'letter:yeh'];
const VIEWS = [
  { view: 'lesson', state: null, rows: LESSON_ROWS, ready: /^Meet a letter · 1 of 8$/ },
  { view: 'listen', state: { lesson: 4, met: [] }, rows: LESSON_ROWS, ready: 'Begin' },
  { view: 'read', state: { lesson: 4, met: [] }, rows: LESSON_ROWS, ready: 'Begin' },
  { view: 'write', state: { lesson: 1, met: MET5 }, rows: LESSON_ROWS, ready: 'Trace the letter' },
  { view: 'phrases', state: null, rows: GREETINGS, ready: 'At the door' },
  { view: 'words', state: GUEST, rows: WORD_ROWS, ready: 'Chapter 1' },
  {
    view: 'trial',
    state: { lesson: 8, done: true, sessions: 20 },
    rows: LESSON_ROWS,
    ready: 'Read the sign',
  },
  {
    view: 'regular',
    state: { ...GUEST, words: { chapter: 2 } },
    rows: WORD_ROWS,
    ready: 'Begin the trial',
  },
  {
    view: 'chat',
    state: { ...GUEST, chat: { hebrew: false } },
    rows: [],
    ready: 'Who will you sit with?',
  },
  { view: 'echo', state: { lesson: 2 }, rows: ECHO_ROWS, ready: 'ḥ or h' },
  {
    view: 'gate',
    state: { ...GUEST, ranks: ['guest', 'storyteller'] },
    rows: [],
    // The gate's button, not its title: the title shows on the locked gate too.
    ready: 'Go to the gate',
  },
];

const SCREENS = [
  '/',
  '/signal-tower',
  '/caravanserai',
  '/notice-board',
  '/house',
  '/house#wardrobe',
  '/house#trophies',
  '/house#ledger',
  '/house#fellowship',
  '/house?view=corner',
  '/market',
  '/arena',
  '/guidebook',
  '/nowhere',
  '/signal-tower?open=koch',
  '/signal-tower?open=sending',
  '/signal-tower?open=words',
  '/signal-tower?open=lamp',
  '/signal-tower?open=watch',
  '/signal-tower?open=rush',
  '/signal-tower?open=radio',
  '/signal-tower?open=far',
  '/signal-tower?open=wire',
  '/signal-tower?open=beacon',
  '/signal-tower?open=trial',
];

/** What axe finds on the page as it stands, one line per problem and element. */
async function problems(page: Page): Promise<string[]> {
  // Let the screen settle: paintings fade in, and a door opens after its data arrives.
  await page.waitForLoadState('networkidle');
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')}`),
  );
}

test.describe('accessibility (ADR 0051)', () => {
  test.skip(!release, 'runs on a release PR into main, and locally');

  test('the sign-in screens', async ({ page }) => {
    await fakeSupabase(page);
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
    await page.getByRole('button', { name: 'Forgot your password?' }).click();
    await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  test('choosing a password from an email link', async ({ page }) => {
    await fakeSupabase(page);
    await page.goto(`/${emailLinkFragment('invite')}`);
    await expect(page.getByRole('heading', { name: 'Set your password' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  test('creating an account from an invite link', async ({ page }) => {
    await fakeSupabase(page);
    await page.route('**/api/join', (route) => route.fulfill({ json: { open: true } }));
    await page.goto(`/join#${'ab'.repeat(32)}`);
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create account' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  test('Settings', async ({ page }) => {
    await signedIn(page, [], [], MORSE, [], { invites: { inviter: true } });
    await page.goto('/');
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByRole('button', { name: 'Invite a friend' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
    // Every row that opens, open at once: each stays open while the next one is pressed.
    const closed = page.locator('main [aria-expanded="false"]');
    const count = await closed.count();
    expect(count).toBe(5); // Name, Invite a friend, Credits, Password, Another account
    for (let left = count; left > 0; left--) await closed.first().click();
    await page.getByRole('button', { name: 'Create invite link' }).click();
    await expect(page.getByLabel('Invite link')).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  test('Nour’s welcome, and a first-visit card', async ({ page }) => {
    await signedIn(page, [], [], null, [], { firstPage: true, guideSeen: [] });
    await page.goto('/');
    await page.getByRole('button', { name: 'Look around the square first' }).click();
    const meeting = page.getByRole('region', { name: 'Nour, the lamplighter' });
    // The meeting card itself, not an older first line.
    await expect(meeting.getByText('The lamplighter', { exact: true })).toBeVisible();
    await expect(meeting.getByRole('button', { name: 'Show me around' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
    await page.goto('/market');
    await expect(page.getByRole('region', { name: 'About The Market' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  test('the home: decorating, a friend’s room and their shelf (v1.4)', async ({ page }) => {
    await signedIn(page, [], [], MORSE, [], {
      owned: ['home-chair', 'wallpaper-zellige'],
      fellowship: {
        friends: [friendCard(BASMA, 'Basma', { ranks: ['morse:rank-listener'] })],
      },
    });
    await page.goto('/house');
    await page.getByRole('button', { name: 'Decorate' }).click();
    await page.getByRole('button', { name: 'Pick up the chair' }).click();
    await expect(page.getByRole('region', { name: 'Decorate' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
    await page.goto(`/house/visit/${BASMA}`);
    await expect(page.getByRole('group', { name: /^Basma’s room/ })).toBeVisible();
    expect(await problems(page)).toEqual([]);
    await page.getByRole('button', { name: 'Shelf: see their trophies' }).click();
    await expect(page.getByRole('dialog', { name: 'Basma’s trophies' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  test('the home lived in: notes, coziness and Turn (v1.5)', async ({ page }) => {
    await signedIn(page, [], [], MORSE, [], {
      owned: ['home-chair'],
      held: ['home-chair'],
      home: {
        ...STARTER,
        pieces: [...STARTER.pieces, { id: 'home-chair', at: [6, 2], facing: 'away' }],
      },
      fellowship: {
        friends: [friendCard(BASMA, 'Basma', { cozy: 7 })],
        notes: [{ id: 1, from: BASMA, name: 'Basma', note: 'tea', day: '2026-11-02' }],
        left: { [BASMA]: '73' },
      },
    });
    await page.goto('/house');
    await expect(page.locator('.room-cozy__line')).toBeVisible();
    await page.getByRole('button', { name: 'Decorate' }).click();
    await page.getByRole('group', { name: /decorating/ }).waitFor();
    expect(await problems(page)).toEqual([]);
    // Away and back, so the room opens afresh with the Fellowship open.
    await page.goto('/notice-board');
    await page.goto('/house#fellowship');
    await expect(page.getByRole('heading', { name: 'Notes in your letterbox' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
    await page.goto(`/house/visit/${BASMA}`);
    await page.getByRole('button', { name: 'Letterbox: leave a note' }).click();
    await expect(page.getByRole('dialog', { name: 'Basma’s letterbox' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  test('the roof: the offer, your roof decorating, a friend’s roof (v1.6)', async ({ page }) => {
    await signedIn(page, [], [], MORSE, [], { gems: 4 });
    await page.goto('/house');
    await page.getByRole('button', { name: 'The roof…' }).click();
    await expect(page.getByRole('group', { name: 'Open the roof' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
    const roof = { ...ROOF_STARTER, pieces: [{ id: 'home-chair', at: [6, 2], facing: 'away' }] };
    await signedIn(page, [], [], MORSE, [], {
      owned: ['home-chair', 'home-plant'],
      roof,
      fellowship: { friends: [friendCard(BASMA, 'Basma')], roofs: { [BASMA]: roof } },
    });
    await page.goto('/notice-board');
    await page.goto('/house#roof');
    await page.getByRole('button', { name: 'Decorate' }).click();
    await page.getByRole('group', { name: /^Your roof, decorating/ }).waitFor();
    expect(await problems(page)).toEqual([]);
    await page.goto(`/house/visit/${BASMA}`);
    await page.getByRole('button', { name: 'Up to their roof' }).click();
    await expect(page.getByRole('group', { name: /^Basma’s roof/ })).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  test('the singer’s corner (15.7)', async ({ page }) => {
    const road = {
      lesson: 8,
      done: true,
      guest: true,
      ranks: ['guest'],
      words: { chapter: 6, trials: [2, 3, 4, 5] },
    };
    const song = { songbook: [], songbook_lines: [], songs: [], song_fixes: [] };
    await signedIn(page, [], [], road, [], { song });
    await page.goto('/caravanserai?open=song');
    await expect(page.getByRole('heading', { name: 'Your songbook' })).toBeVisible();
    expect(await problems(page)).toEqual([]);
  });

  for (const { view, state, rows, ready } of VIEWS) {
    test(`/caravanserai?open=${view}, with its content`, async ({ page }) => {
      await signedIn(page, [], [], state, rows);
      await page.goto(`/caravanserai?open=${view}`);
      await expect(
        page
          .getByText(ready)
          .or(page.getByRole('button', { name: ready, exact: true }))
          .first(),
      ).toBeVisible();
      expect(await problems(page)).toEqual([]);
    });
  }

  for (const path of SCREENS) {
    test(`${path}`, async ({ page }) => {
      await signedIn(page, [], [], MORSE, [], {
        fellowship: { friends: [friendCard(BASMA, 'Basma')] },
      });
      await page.goto(path);
      expect(await problems(page)).toEqual([]);
    });
  }
});
