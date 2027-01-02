import type { Page } from '@playwright/test';
import { expect, pastDoubleTap } from './fixtures.ts';
import {
  deckWord,
  emailLinkFragment,
  fakeSupabase,
  friendCard,
  GREETINGS,
  lessonWord,
  NUMBER_ROWS,
  pathWord,
  signedIn,
  TODAY,
  type ContentRow,
  type Extras,
} from './fake-supabase.ts';
import { keeperAnswers } from './keeper.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };
import guide from '../../content/core/guide.json' with { type: 'json' };
import { ACHIEVEMENTS } from '../../src/core/achievements/achievements.ts';
import { ROOF_STARTER, STARTER } from '../../src/core/home/layout.ts';
import { SLATE_IDS } from '../../src/subjects/arabic/ranks.ts';

// Every screen and state the full check looks at (#979, sweep.spec.ts): one line each in the
// table at the bottom. `ready` is what only that screen shows, so a picture is never of another.
// A new screen or state adds a line. The first block is also what accessibility.spec.ts lists,
// kept here so it can import it.

export const MORSE = { unlocked: 24, met: [...'KMURESNAPTLWI.JZ=FOY,VG5'], trials: [1, 2] };
export const BASMA = '00000000-0000-0000-0000-0000000000b2';

export const LESSON_ROWS = [
  'بيت',
  'تين',
  'أنا',
  'بنت',
  'نبي',
  'يابا',
  'بنّ',
  'تبن',
  'باب',
  'بابا',
].map((arabic, i) => lessonWord(i + 1, arabic, `word ${i + 1}`));
const ARABIC = ['نعم', 'لا', 'شكرا', 'عفوا', 'آسف', 'مرحبا', 'صباح', 'أهلا'];
export const WORD_ROWS = (pack.items[0]?.data.words ?? []).slice(0, 8).map((w, i) => ({
  ...deckWord(i + 1, ARABIC[i] ?? 'كلمة', w.gloss),
  item_id: w.deck,
}));
export const ECHO_ROWS = ['حسك', 'حشك', 'حسن', 'حكم', 'حشم', 'هسك', 'هشك', 'هسن', 'هكم', 'هشم'].map(
  (arabic, i) => ({
    ...pathWord(i + 1, arabic, `word ${i + 1}`),
    data: {
      ...pathWord(i + 1, arabic, `word ${i + 1}`).data,
      pronunciation: i < 5 ? 'ɧask' : 'hask',
    },
  }),
);
// The echo well’s Shadowing: two words of the first chapter, each with its sentence.
const SHADOW_ROWS = (pack.items[0]?.data.words ?? [])
  .filter((w) => w.sentence)
  .slice(0, 2)
  .flatMap((w, i) => [
    { ...deckWord(i + 1, ARABIC[i] ?? 'كلمة', w.gloss), item_id: w.deck },
    { ...deckWord(i + 11, 'أيوه أنا جاهز', `sentence ${i + 1}`), item_id: w.sentence ?? '' },
  ]);
export const GUEST = { lesson: 8, done: true, guest: true, ranks: ['guest'] };
const MET5 = ['letter:alef', 'letter:beh', 'letter:teh', 'letter:noon', 'letter:yeh'];
export const VIEWS = [
  { view: 'lesson', state: { sessions: 1 }, rows: LESSON_ROWS, ready: /^Meet a letter · 1 of 8$/ },
  { view: 'listen', state: { lesson: 4, met: [] }, rows: LESSON_ROWS, ready: 'Begin' },
  { view: 'read', state: { lesson: 4, met: [] }, rows: LESSON_ROWS, ready: 'Begin' },
  { view: 'write', state: { lesson: 1, met: MET5 }, rows: LESSON_ROWS, ready: 'Trace the letter' },
  { view: 'phrases', state: null, rows: GREETINGS, ready: 'At the door' },
  { view: 'words', state: GUEST, rows: WORD_ROWS, ready: 'Chapter 2' },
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

/** The addresses accessibility.spec.ts opens one by one. */
/** The Notice Board’s bet card (#1912): offered, short of gold, on, and lost. */
export const BETS: [string, Extras][] = (() => {
  const bet = (state: 'on' | 'lost') => ({
    state,
    goal: 20,
    first_day: '2026-11-02',
    today: '2026-11-02',
    days: [true, true, false, false, false, false, false],
  });
  return [
    ['', { gold: 200, bet: {} }],
    ['-short', { bet: {} }],
    ['-on', { bet: { bet: bet('on') } }],
    ['-lost', { gold: 200, bet: { bet: bet('lost') } }],
  ];
})();

export const SCREENS = [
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
  '/guidebook?page=market',
  '/guidebook?page=guild-arabic',
  '/whats-new',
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
  '/signal-tower?open=pairs',
  '/signal-tower?open=journey',
  '/caravanserai?open=journey',
  '/signal-tower?open=trial',
];

/** Every Guidebook page: the platform's from content, and one for each guild. */
const GUIDE_PAGES: [id: string, title: string][] = [
  ...guide.items.flatMap((item) =>
    (item.data.chapters ?? []).map((c): [string, string] => [c.id, c.title]),
  ),
  ['guild-morse', 'The Signal Tower'],
  ['guild-arabic', 'The Caravanserai'],
];

// Morse players along the road, as each station's own spec seeds them.
const KOCH = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
const EARLY = { unlocked: 9, met: [...'KMURESNAP'], trials: [1] };
const LISTENER = { unlocked: 41, met: [...KOCH], trials: [1, 2, 3, 4, 5], ranks: ['listener'] };
const KEYER = {
  ...LISTENER,
  sending: { drills: 20, ditMs: 80 },
  rankTrials: ['lamp-signal'],
  ranks: ['listener', 'keyer'],
};
const OPERATOR = {
  ...KEYER,
  rankTrials: ['lamp-signal', 'far-station'],
  ranks: ['listener', 'keyer', 'operator'],
};
const GHOST = {
  ...OPERATOR,
  ranks: ['listener', 'keyer', 'operator', 'telegraphist', 'signal-master', 'ghost'],
  rankTrials: ['lamp-signal', 'far-station', 'night-watch'],
  sending: { drills: 40, ditMs: 60, fastest: 40 },
  runs: 60,
};
const FAST = {
  unlocked: 41,
  met: [...KOCH],
  trials: [1],
  charWpm: 25,
  effWpm: 25,
  rungs: [22, 25],
};
const TOLD = {
  ...GUEST,
  words: { chapter: 2, met: [], sessions: 2, cards: ['grammar:no-is'], trials: [2] },
};
const SPELLER = { lesson: 8, done: true, met: SLATE_IDS, sessions: 9 };

const friends = () => ({ friends: [friendCard(BASMA, 'Basma')] });

type Open = (page: Page) => Promise<void>;
interface Seed extends Extras {
  state?: object | null;
  rows?: ContentRow[];
}

// `ready` must not already match before the last step, or while loading.
/** A string is a button's name (the whole of it) or words on the screen; a RegExp, part of either. */
const on = (page: Page, what: string | RegExp) =>
  page
    .getByRole('button', { name: what, exact: true })
    .or(page.getByRole('heading', { name: what }))
    .or(page.getByRole('dialog', { name: what }))
    .or(page.getByRole('region', { name: what }))
    .or(page.getByRole('group', { name: what }))
    .or(page.getByText(what))
    .filter({ visible: true })
    .first();
const see = (page: Page, what: string | RegExp) => expect(on(page, what)).toBeVisible();
const press = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: true }).first().click();

/** Quiet answers to what every screen asks and the fake database leaves out. */
async function quiet(page: Page, keeper: boolean) {
  await page.route('**/rest/v1/rpc/is_admin', (r) => r.fulfill({ json: keeper }));
  await page.route('**/rest/v1/rpc/admin_listed', (r) => r.fulfill({ json: keeper }));
  await page.route('**/rest/v1/announcements*', (r) => r.fulfill({ json: [] }));
  await page.route('**/api/join', (r) => r.fulfill({ json: { open: true } }));
  await page.route('**/api/services', (r) =>
    r.fulfill({ json: { talk: true, voice: true, speech: true, song: true } }),
  );
}

async function player(page: Page, { state = MORSE, rows = [], ...extras }: Seed = {}) {
  await signedIn(page, [], [], state, rows, { fellowship: friends(), ...extras });
  await quiet(page, false);
}

/** A signed-in player at `path`, then the steps, up to `ready`. */
const at =
  (path: string, ready: string | RegExp, seed: Seed = {}, ...steps: (string | RegExp)[]): Open =>
  async (page) => {
    await player(page, structuredClone(seed));
    await page.goto(path);
    for (const [i, step] of steps.entries()) {
      // The next button may sit where the last one was: a press there at once is a double tap.
      if (i) await pastDoubleTap(page);
      await press(page, step);
    }
    await see(page, ready);
  };

const signedOut =
  (path: string, ready: string | RegExp, ...steps: string[]): Open =>
  async (page) => {
    await fakeSupabase(page);
    await page.goto(path);
    for (const step of steps) await press(page, step);
    await see(page, ready);
  };

const join =
  (open: boolean, ready: string | RegExp): Open =>
  async (page) => {
    await page.route('**/api/join', (r) => r.fulfill({ json: { open } }));
    await signedOut(`/join#${'ab'.repeat(32)}`, ready)(page);
  };

/** The database answers nothing but errors, never answers, or the line is down. */
const broken =
  (path: string, ready: string | RegExp, how: 'failed' | 'loading' | 'offline'): Open =>
  async (page) => {
    await player(page);
    // Signing in still works; only the data is gone. Registered last, so it answers first.
    await page.route(
      '**/rest/v1/**',
      (r) =>
        how === 'failed'
          ? r.fulfill({ status: 500, body: '' })
          : how === 'offline'
            ? r.abort('internetdisconnected')
            : undefined, // never answered
    );
    await page.goto(path);
    // supabase-js tries a lost request again for some seconds before it gives up.
    await expect(on(page, ready)).toBeVisible({ timeout: 20_000 });
  };

/**
 * A place's own waiting line, as a player meets it: from the square, with its answer held back,
 * through its sign. By its address the opening drawing covers it until the answer comes.
 */
const waiting =
  (place: string, held: string, ready: string): Open =>
  async (page) => {
    await player(page);
    await page.goto('/');
    const sign = page.getByRole('link', { name: new RegExp(`^${place}: `) });
    await expect(sign).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.route(held, () => undefined);
    // An upright view hides a sign that isn’t wholly in it (#1011): bring it in first.
    await page
      .locator('.city__plaque', { hasText: place })
      .evaluate((el) => el.scrollIntoView({ block: 'nearest', inline: 'center' }));
    await sign.click();
    await see(page, ready);
  };

const chest = [{ id: 'c1', kind: 'daily', source: 'contracts', source_key: TODAY.day }];
const NEW: Seed = { state: null, guideSeen: [], firstPage: true, fellowship: {} };
const DONE: Seed = {
  state: GHOST,
  earned: ACHIEVEMENTS.map((a) => a.id),
  today: { minutes: 15, goal_reached: true, streak: 120 },
  gold: 99999,
  gems: 999,
  roof: ROOF_STARTER,
};
const ROOM: Seed = {
  owned: ['home-chair', 'wallpaper-zellige', 'home-plant'],
  held: ['home-chair'],
  home: {
    ...STARTER,
    pieces: [...STARTER.pieces, { id: 'home-chair', at: [6, 2], facing: 'away' }],
  },
};
const FRIEND: Seed = {
  fellowship: {
    friends: [friendCard(BASMA, 'Basma', { ranks: ['morse:rank-listener'], cozy: 7 })],
    roofs: { [BASMA]: ROOF_STARTER },
    notes: [{ id: 1, from: BASMA, name: 'Basma', note: 'tea', day: TODAY.day }],
    left: { [BASMA]: '73' },
  },
};
const ASKED: Seed = {
  fellowship: {
    ...friends(),
    requests: [{ id: '00000000-0000-0000-0000-0000000000c3', name: 'A friend with a long name' }],
  },
};
const CHALLENGED: Seed = {
  fellowship: {
    ...friends(),
    challenges: [
      {
        id: '00000000-0000-4000-8000-000000000001',
        kind: 'rush',
        mine: false,
        from: { id: BASMA, name: 'Basma', score: 12, best: 20 },
        to: { id: '00000000-0000-0000-0000-000000000001', name: 'Adam', score: null, best: 8 },
        state: 'open',
        sent: TODAY.day,
      },
    ],
  },
};

const guidePage =
  (id: string, title: string): Open =>
  async (page) => {
    await player(page);
    await page.goto(`/guidebook?page=${id}`);
    await expect(
      page.getByRole('article').getByRole('heading', { name: title, exact: true }),
    ).toBeVisible();
  };

const corner =
  (seed: Seed): Open =>
  async (page) => {
    await player(page, structuredClone(seed));
    await page.goto('/house?view=corner');
    await expect(page.locator('.corner__scene')).toHaveAttribute('data-at', '0,4');
  };

const settings =
  (every: boolean): Open =>
  async (page) => {
    await player(page, { invites: { inviter: true } });
    await page.goto('/settings');
    await see(page, 'Invite a friend');
    if (!every) return;
    const closed = page.locator('main [aria-expanded="false"]');
    for (let left = await closed.count(); left > 0; left--) await closed.first().click();
    await press(page, 'Create invite link');
    await expect(page.getByLabel('Invite link')).toBeVisible();
  };

/** The keeper's room, with made-up numbers in each section. */
const keeper =
  (tab: string, ready: string | RegExp, ...steps: (string | RegExp)[]): Open =>
  async (page) => {
    await signedIn(page);
    await quiet(page, true);
    const days = Array.from({ length: 30 }, (_, i) => ({
      day: `2027-03-${String(i + 1).padStart(2, '0')}`,
      active: i % 5,
      minutes: i * 3,
      joined: i % 2,
      errors: i % 3,
    }));
    const who = { name: 'Dana', email: 'dana@example.com', created_at: '2027-03-01T10:00:00Z' };
    const answers = keeperAnswers(days, who);
    for (const [fn, json] of Object.entries(answers))
      await page.route(`**/rest/v1/rpc/${fn}`, (r) => r.fulfill({ json }));
    await page.goto('/admin');
    await page.getByRole('tab', { name: new RegExp(`^${tab}`) }).click();
    for (const step of steps) await press(page, step);
    await see(page, ready);
  };

/** Its five views with content, as accessibility.spec.ts reaches them, then a step inside some. */
const arabic = (view: string, ready: string | RegExp, seed: Seed, ...steps: (string | RegExp)[]) =>
  at(`/caravanserai?open=${view}`, ready, seed, ...steps);
const morse = (
  open: string,
  ready: string | RegExp,
  state: object,
  ...steps: (string | RegExp)[]
) => at(`/signal-tower?open=${open}&run=short`, ready, { state }, ...steps);

/** A game of Pairs played out: the cards are turned two by two until every pair has been tried. */
const pairsResult =
  (seed: Seed = {}): Open =>
  async (page) => {
    await at(
      '/signal-tower?open=pairs',
      /^Pairs$/,
      { state: { unlocked: 4, met: [...'KMUR'] }, ...seed },
      'Deal the cards',
    )(page);
    const card = (n: number) => page.getByRole('button', { name: new RegExp(`^Card ${n},`) });
    const done = page.getByRole('heading', { name: 'All pairs found' });
    const cards = Array.from({ length: 8 }, (_, i) => i + 1);
    for (const a of cards)
      for (const b of cards.filter((n) => n > a)) {
        const name = (n: number) => card(n).getAttribute('aria-label');
        if ((await done.count()) > 0) return;
        if (/found/.test((await name(a)) ?? '') || /found/.test((await name(b)) ?? '')) continue;
        await card(a).click();
        await card(b).click();
        // Found, or turned back by themselves.
        await expect(card(b)).toHaveAccessibleName(/closed|found/);
      }
    await expect(done).toBeVisible();
  };

/** A place in two rooms, on the one named: it opens on the room of the next step. */
const inRoom =
  (path: string, room: string, ready: string | RegExp, seed: Seed = {}): Open =>
  async (page) => {
    await at(path, 'Go', seed)(page);
    await page.getByRole('tab', { name: new RegExp(`^${room}`) }).click();
    await expect(page.getByRole('tabpanel', { name: room, exact: true })).toBeVisible();
    await see(page, ready);
  };

const table: [name: string, open: Open][] = [
  // Signed out.
  [
    'front-page',
    async (page) => {
      await page.goto('/welcome/');
      await see(page, 'Request an invitation');
    },
  ],
  [
    'front-page-faq-open',
    async (page) => {
      await page.goto('/welcome/');
      await press(page, 'Open all');
      await see(page, 'Close all');
    },
  ],
  ['sign-in', signedOut('/login', 'Sign in')],
  ['reset', signedOut('/login', 'Reset your password', 'Forgot your password?')],
  ['set-password', signedOut(`/${emailLinkFragment('invite')}`, 'Set your password')],
  ['join', join(true, 'Create account')],
  ['join-closed', join(false, 'Invite link expired')],
  [
    'goodbye',
    async (page) => {
      await page.addInitScript(() => sessionStorage.setItem('waymark:goodbye', '1'));
      await signedOut('/login', 'Back to the gates')(page);
    },
  ],

  // The square, a new player's first visit, one mid-road, one near the end.
  ['square-first-page', at('/', 'Look around the square first', NEW)],
  ['square-nour-welcome', at('/', /I’m Nour/, NEW, 'Look around the square first')],
  ['square-nour-card', at('/', /I’m Nour/, { state: { unlocked: 3, runs: 2 }, guideSeen: [] })],
  ['square', at('/', /^Basma$/)],
  [
    'square-friends',
    at('/', /^Chen$/, {
      fellowship: {
        friends: ['Basma', 'Chen', 'A friend with a long name', 'Dana'].map((name, i) =>
          friendCard(`00000000-0000-0000-0000-0000000000b${i + 2}`, name),
        ),
      },
    }),
  ],
  ['square-done', at('/', /Goal done/, DONE)],
  // Not every size says a chest is waiting on the square (none on a phone on its side), so ready is the loaded square.
  ['square-chest', at('/', /^Basma$/, { chests: chest })],

  // The places.
  ['notice-board', at('/notice-board', 'Word in the square')],
  ['notice-board-chest', at('/notice-board', /three contracts/, { chests: chest })],
  ['notice-board-done', at('/notice-board', /Daily goal done!/, DONE)],
  ...BETS.map(([name, extras]): [string, Open] => [
    `notice-board-bet${name}`,
    at('/notice-board', 'A bet on yourself', extras),
  ]),
  ['house', at('/house', 'In this room', ROOM)],
  ['house-new', at('/house', 'In this room', { state: null, fellowship: {} })],
  ['corner', corner(ROOM)],
  ['corner-new', corner({ state: null, fellowship: {} })],
  ['house-decorate', at('/house', 'Store the plant', ROOM, 'Decorate', 'Pick up the plant')],
  ['house-roof-offer', at('/house', /^Stairs lead up/, { gems: 4 }, 'The roof…')],
  ['roof', at('/house#roof', 'Down to your room', { roof: ROOF_STARTER })],
  [
    'roof-decorate',
    at('/house#roof', /^Your roof, decorating/, { ...ROOM, roof: ROOF_STARTER }, 'Decorate'),
  ],
  [
    'wardrobe',
    at('/house#wardrobe', 'Save my look', { owned: ['tarboosh', 'robe', 'indigo-dye'] }),
  ],
  ['trophies', at('/house#trophies', /\d+ of \d+ earned/)],
  ['trophies-done', at('/house#trophies', /\d+ of \d+ earned/, DONE)],
  ['ledger', at('/house#ledger', /^Ledger$/)],
  ['ledger-empty', at('/house#ledger', /Step 1 of \d+/, { state: null })],
  ['ledger-check', at('/house#ledger', /can you\?/, {}, 'Take the check')],
  ['fellowship', at('/house#fellowship', 'Notes in your letterbox', FRIEND)],
  ['fellowship-request', at('/house#fellowship', /long name/, ASKED)],
  ['fellowship-empty', at('/house#fellowship', /No friends here yet/, { fellowship: {} })],
  ['friend-house', at(`/house/visit/${BASMA}`, 'In this room', FRIEND)],
  [
    'friend-shelf',
    at(
      `/house/visit/${BASMA}`,
      'Basma’s trophies',
      FRIEND,
      'In this room',
      'Shelf: see their trophies',
    ),
  ],
  [
    'friend-letterbox',
    at(
      `/house/visit/${BASMA}`,
      'Basma’s letterbox',
      FRIEND,
      'In this room',
      'Letterbox: leave a note',
    ),
  ],
  ['friend-roof', at(`/house/visit/${BASMA}`, 'Down to their room', FRIEND, 'Up to their roof')],
  ['market', at('/market', 'Today’s wares')],
  ['market-rare', at('/market', 'Rare things', { rareShop: true, gold: 1060 })],
  ['market-first-visit', at('/market', /About The Market/, { guideSeen: [] })],
  ['market-rich', at('/market', /99,999 gold/, { ...DONE, chestShop: { left: 3 } })],
  [
    'market-haggle',
    at(
      '/market',
      /^Hear (it )?again$/,
      {
        state: { words: { chapter: 4, met: NUMBER_ROWS.map((r) => r.item_id) } },
        rows: NUMBER_ROWS,
        haggle: {},
      },
      /^Haggle\b/,
    ),
  ],
  ['arena', at('/arena', /both scores/i)],
  ['arena-challenged', at('/arena', /^For you$/, CHALLENGED)],
  [
    'arena-challenge-locked',
    at('/arena', /Gatekeeper/, {
      state: { unlocked: 8, met: [...'KMURESNA'], trials: [] },
      fellowship: {
        ...CHALLENGED.fellowship,
        challenges: CHALLENGED.fellowship?.challenges?.map((c) => ({ ...c, kind: 'words' })),
      },
    }),
  ],
  ['arena-empty', at('/arena', /send them your friend code/, { fellowship: {} })],
  ['guidebook', at('/guidebook', /Guidebook/)],
  ...GUIDE_PAGES.map(([id, title]): [string, Open] => [`guidebook-${id}`, guidePage(id, title)]),
  ['settings', settings(false)],
  ['settings-all-open', settings(true)],
  ['whats-new', at('/whats-new', 'What’s planned')],
  ['lost', at('/nowhere', /Lost/)],
  ['keeper-home', keeper('Home', 'Needs you')],
  ['keeper-people', keeper('People', 'dana@example.com')],
  ['keeper-player', keeper('People', /Level 3/, /^(DA\s*)?Dana\b/)],
  ['keeper-health', keeper('Health', /Database size/)],
  ['keeper-tools', keeper('Tools', 'Unlock everything')],
  ['keeper-log', keeper('Log', 'Showing the latest 100')],

  // The Signal Tower: the hall, each floor, each station's first screen, then a step inside.
  ['tower', inRoom('/signal-tower', 'Ground floor', /^Instant Recognition/)],
  ['tower-new', inRoom('/signal-tower', 'Ground floor', /^Instant Recognition/, { state: null })],
  ['tower-done', inRoom('/signal-tower', 'Ground floor', /^Instant Recognition/, DONE)],
  ['tower-lamp-room', inRoom('/signal-tower', 'Lamp room', /^Radio Room/)],
  ['koch', at('/signal-tower?open=koch&run=short', 'Hear K and M', { state: null })],
  ['koch-meet', morse('koch', 'This is K.', {}, 'Start from the beginning')],
  [
    'koch-which',
    morse('koch', /Which one was it\? 1 \/ 10/, {}, 'Start from the beginning', 'I’ve got it'),
  ],
  [
    'koch-run',
    morse('koch', /Listening… copy/, { unlocked: 2, met: ['K', 'M'] }, 'Start from the beginning'),
  ],
  [
    'koch-result',
    async (page) => {
      await morse(
        'koch',
        /Listening… copy/,
        { unlocked: 2, met: ['K', 'M'] },
        'Start from the beginning',
      )(page);
      await expect(page.locator('.lesson__pct')).toBeVisible({ timeout: 30_000 });
    },
  ],
  ['recognition', at('/signal-tower?run=short', 'Start round', {}, /Instant Recognition/)],
  [
    'recognition-round',
    at('/signal-tower?run=short', /Which letter/, {}, /Instant Recognition/, 'Start round'),
  ],
  ['entrance', morse('entrance', 'Start the test', {})],
  ['pairs', morse('pairs', 'Deal the cards', EARLY)],
  ['pairs-table', morse('pairs', /^Pairs$/, EARLY, 'Deal the cards')],
  ['pairs-result', pairsResult()],
  ['pairs-lost', pairsResult({ lose: ['finish_pairs'] })],
  ['sending', morse('sending', 'Sit at the key', MORSE)],
  ['sending-key', morse('sending', /Done/, MORSE, 'Sit at the key')],
  ['codebook', morse('words', 'Start a round', EARLY)],
  ['codebook-round', morse('words', /Word 1 of/, EARLY, 'Start a round')],
  ['long-copy', at('/signal-tower?open=words', /listening…/, { state: FAST }, 'Start a Long Copy')],
  ['lamp-locked', morse('lamp', /Opens once you’ve learned/, { unlocked: 20 })],
  ['lamp', morse('lamp', 'Work the lamp', LISTENER)],
  ['lamp-working', morse('lamp', /Done/, LISTENER, 'Work the lamp')],
  ['watch-locked', morse('watch', /Opens once/, EARLY)],
  ['watch', morse('watch', 'Keep the watch', KEYER)],
  ['watch-word', morse('watch', /The Night Watch · Word 1/, KEYER, 'Keep the watch')],
  ['rush', morse('rush', /Call 1 of/, MORSE)],
  ['radio-station-setup', morse('radio', 'Get my callsign', OPERATOR)],
  ['far-station', morse('far', 'Tune in', KEYER)],
  ['far-tuned', morse('far', /hear it again/, KEYER, 'Tune in')],
  ['wire', morse('wire', /Open a line to Basma/, MORSE)],
  ['beacon', morse('beacon', 'Listen', GHOST)],
  ['journey-tower', morse('journey', 'You are here', MORSE)],
  ['morse-trial', morse('trial', 'Face the trial', MORSE)],

  // The Caravanserai: the courtyard, every view in VIEWS with its content, then a step inside.
  ['courtyard', at('/caravanserai', /scribe’s table/, { state: null })],
  ['courtyard-done', at('/caravanserai', /Every letter learned/, { state: GUEST })],
  ['courtyard-no-deck', at('/caravanserai', /scribe’s table/, { state: null, licensee: false })],
  [
    'lesson-new',
    at('/caravanserai?open=lesson', 'I already know some', { state: null, rows: LESSON_ROWS }),
  ],
  [
    'arabic-entrance',
    at('/caravanserai?open=entrance', 'Start the test', { state: null, rows: LESSON_ROWS }),
  ],
  ['journey-courtyard', at('/caravanserai?open=journey', 'You are here', { state: GUEST })],
  [
    'courtyard-common-room',
    inRoom('/caravanserai', 'Common room', /innkeeper’s table/, { state: GUEST }),
  ],
  ...VIEWS.map(({ view, state, rows, ready }): [string, Open] => [
    `arabic-${view}`,
    arabic(view, ready, { state, rows }),
  ]),
  [
    'arabic-skipped',
    arabic('skipped', 'Read the sign', {
      state: { lesson: 8, done: true, placed: 8 },
      rows: LESSON_ROWS,
    }),
  ],
  [
    'arabic-listen-question',
    arabic('listen', /Which letter/, { state: { lesson: 4, met: [] }, rows: LESSON_ROWS }, 'Begin'),
  ],
  [
    'arabic-read-question',
    arabic('read', /^Read · 1 of/, { state: { lesson: 4, met: [] }, rows: LESSON_ROWS }, 'Begin'),
  ],
  ['arabic-spell', arabic('write', 'Check', { state: SPELLER, rows: LESSON_ROWS }, 'Spell it')],
  [
    'arabic-phrases-meet',
    arabic(
      'phrases',
      /^Meet a phrase · 1 of/,
      { state: null, rows: GREETINGS },
      'Meet the phrases',
    ),
  ],
  [
    'arabic-words-grammar',
    arabic('words', 'Got it', { state: GUEST, rows: WORD_ROWS }, 'Start a session'),
  ],
  [
    'arabic-words-session',
    arabic('words', 'Next word', { state: GUEST, rows: WORD_ROWS }, 'Start a session', 'Got it'),
  ],
  [
    'arabic-tales',
    arabic('words', 'Tales at the table', { state: TOLD, rows: WORD_ROWS }, /^Tales · \d+$/),
  ],
  [
    'arabic-echo-listen',
    arabic('echo', /Which sound/, { state: { lesson: 2 }, rows: ECHO_ROWS }, 'Listen'),
  ],
  [
    'arabic-echo-shadow',
    arabic(
      'echo',
      /^Shadowing · 1 of/,
      { state: { words: { chapter: 3 } }, rows: SHADOW_ROWS },
      'Shadow sentences',
    ),
  ],
  [
    'arabic-song',
    arabic('song', 'Your songbook', {
      state: { ...GUEST, words: { chapter: 6, trials: [2, 3, 4, 5] } },
    }),
  ],

  [
    'arabic-no-deck',
    arabic('words', /deck this account can’t read/, { state: GUEST, licensee: false }),
  ],

  // Loading, failed and offline.
  [
    'boot-loading',
    async (page) => {
      await player(page);
      await page.route('**/assets/placeViews*', () => undefined);
      await page.goto('/market');
      // The opening drawing covers the address, and says after 10 seconds that it is late.
      await expect(on(page, 'This is taking longer than it should.')).toBeVisible({
        timeout: 20_000,
      });
    },
  ],
  ['square-loading', broken('/', /Level …/, 'loading')],
  ['square-failed', broken('/', /couldn’t/i, 'failed')],
  ['square-offline', broken('/', /couldn’t/i, 'offline')],
  ['notice-board-failed', broken('/notice-board', /couldn’t/i, 'failed')],
  ['house-failed', broken('/house', /couldn’t/i, 'failed')],
  ['ledger-failed', broken('/house#ledger', /couldn’t/i, 'failed')],
  ['fellowship-failed', broken('/house#fellowship', /couldn’t/i, 'failed')],
  ['market-failed', broken('/market', /couldn’t/i, 'failed')],
  ['market-loading', waiting('Market', '**/rest/v1/rpc/market_today', 'Setting out the wares…')],
  ['arena-failed', broken('/arena', /couldn’t/i, 'failed')],
  ['tower-failed', broken('/signal-tower', /couldn’t/i, 'failed')],
  ['courtyard-failed', broken('/caravanserai', /couldn’t/i, 'failed')],
  ['courtyard-loading', waiting('Caravanserai', '**/rest/v1/**', 'Lighting the lamps…')],
  ['courtyard-offline', broken('/caravanserai', /couldn’t/i, 'offline')],
];

export const SCREENS_AND_STATES = table.map(([name, open]) => ({ name, open }));

/** Known to be left out, by name, so nobody takes them as looked at. The sweep prints them. */
export const NOT_REACHED = [
  'Morse: a finished round, watch, lamp, far-station or Forty Winters result (only Koch’s result is reached)',
  'Morse: a radio contact under way, the long copy itself, a live line on the wire, Forty Winters after Listen',
  'Arabic: results and pass or fail at any table; tracing feedback; recording and shadowing',
  'Arabic: a chat at a regular’s table (and the Coach), a regular’s trial under way, the stranger’s later stages',
  'Arabic: the stranger at the gate past its first screen (the guest book, the name, the story)',
  'Arabic: a song under way, lines explained, fixing a word',
  'Level up, goal reached, a chest being opened, the achievement award, the streak shield',
  'Buying in the Market, giving a gift, visiting a friend live',
  'Settings’ delete-account and switch-account steps; keeper confirmations, sign-in code and setup',
  'Form errors (wrong password, taken email, refused gift), and the crash screens',
  'Offline and failed states of the stations, the Guidebook, Settings, the keeper and signed out',
  'The square’s Next bar (#1218) and sitting down in the corner room (#1239): not built yet',
  'Safari, a real phone and its keyboard',
  'The two halls’ rank, story and locked-sign panels',
];
