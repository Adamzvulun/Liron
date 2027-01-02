import type { Locator, Page } from '@playwright/test';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { friendCard, pathWord, signedIn, TODAY, type Extras } from './fake-supabase.ts';
import { ROWS as SENTENCES } from './hear.ts';
import { storyteller } from './writing-pad.ts';
import { SLATE_IDS } from '../../src/subjects/arabic/ranks.ts';

// Inside a station, Back goes to the station’s menu first, then to the hall (#1680). The sign at
// the top and the browser’s Back (a phone’s Back) lead to the same screen.

const ASKS = /go back again to leave/i;

const main = (page: Page) => page.getByRole('main');
const button = (page: Page, name: string | RegExp) =>
  main(page).getByRole('button', { name, exact: typeof name === 'string' });
const rooms = (page: Page) => page.getByRole('tablist', { name: 'Rooms' });
/** The sign at the top left: the first “← ” of the screen. */
const sign = (page: Page) => main(page).getByText(/^← /).filter({ visible: true }).first();
/** Every control that says it leads back: one way back at a time (#996). */
const waysBack = (page: Page) =>
  main(page)
    .getByRole('button', { name: /^(← |Back to )/ })
    .or(main(page).getByRole('link', { name: /^(← |Back to )/ }))
    .filter({ visible: true });

/** By keyboard, as a player’s next press. */
async function enter(target: Locator) {
  await expect(target).toBeEnabled();
  await pastDoubleTap(target.page());
  await target.press('Enter');
}

async function inHall(page: Page) {
  await expect(rooms(page)).toBeVisible();
  await expect(main(page).getByRole('button', { name: /^← / })).toHaveCount(0);
}

interface Row {
  /** The station’s room and its sign in the hall. */
  room: string;
  station: RegExp;
  /** What is pressed on the way to the menu, after the sign. */
  through?: (string | RegExp)[];
  /** The menu’s control that opens the screen inside. */
  opener: string | RegExp;
  /** Only there on the screen inside. */
  inside: (page: Page) => Locator;
  /** The menu, as the sign names it. */
  named: RegExp;
  /** A menu under this menu: what has the focus there, one Back further. */
  under?: string;
}

const heading = (name: string) => (page: Page) =>
  main(page).getByRole('heading', { name, exact: true });
const text = (words: RegExp) => (page: Page) => main(page).getByText(words).first();

/**
 * For each: in, Back, the menu with the focus on what was opened; in again, the sign, the same;
 * then Back is the hall, so neither way left a step behind.
 */
async function goThrough(page: Page, row: Row) {
  await pastDoubleTap(page);
  await page.getByRole('tab', { name: new RegExp(`^${row.room}`) }).click();
  await enter(page.getByRole('tabpanel').getByRole('button', { name: row.station }));
  for (const name of row.through ?? []) await enter(button(page, name).first());
  const opener = button(page, row.opener).first();
  const inside = row.inside(page);

  await enter(opener);
  await expect(inside).toBeVisible();
  await page.goBack();
  await expect(opener).toBeFocused();
  await expect(inside).toHaveCount(0);

  await enter(opener);
  await expect(inside).toBeVisible();
  await expect(sign(page)).toHaveText(row.named);
  await expect(waysBack(page)).toHaveCount(1);
  await enter(sign(page));
  await expect(opener).toBeFocused();
  await expect(inside).toHaveCount(0);

  if (row.under) {
    await pastDoubleTap(page);
    await page.goBack();
    await expect(button(page, row.under)).toBeFocused();
  }
  await pastDoubleTap(page);
  await page.goBack();
  await inHall(page);
}

// Made-up words for the echo well’s round, as in echo-well.spec.ts.
const ECHO = (
  [
    ['حسك', 'ɧask'],
    ['حشك', 'ɧašk'],
    ['حسن', 'ɧasan'],
    ['حكم', 'ɧukum'],
    ['حشم', 'ɧašam'],
    ['هسك', 'hask'],
    ['هشك', 'hašk'],
    ['هسن', 'hasan'],
    ['هكم', 'hukum'],
    ['هشم', 'hašam'],
  ] as const
).map(([arabic, latin], i) => {
  const row = pathWord(i + 1, arabic, `word ${i + 1}`);
  return { ...row, data: { ...row.data, pronunciation: latin } };
});

const INN = {
  ...storyteller,
  words: { ...storyteller.words, cards: ['grammar:no-is'] },
  // Every letter met, so that the slate asks what to write.
  met: SLATE_IDS,
};

/** One song in the songbook with a line kept, so there is something to sing back. */
const songbook = (): NonNullable<Extras['song']> => ({
  songs: [
    {
      video_id: 'abcdefghijk',
      title: 'Made-up song',
      state: 'ready',
      source: 'lrclib',
      lines: [{ start: 0, end: 4, ar: 'قمر وشمس' }],
      explained: [],
      dialect: null,
    },
  ],
  songbook: [{ video_id: 'abcdefghijk', opened_at: '2026-11-28T10:00:00Z', nudge: 0 }],
  songbook_lines: [{ video_id: 'abcdefghijk', line: 0 }],
  song_fixes: [],
});

const table = { room: 'Common room', station: /^The innkeeper’s table\b/ };
const well = { room: 'Courtyard', station: /^The echo well\b/, named: /well/i };

const INN_ROWS: Row[] = [
  {
    ...table,
    // The chat’s menu is reached from the words’ table: one station for another, one step to the hall.
    through: ['Sit and talk'],
    // The newest regular, who is listed first.
    opener: /^Sabri, /,
    inside: (page) => main(page).getByRole('region', { name: /^Talking with / }),
    named: /table|sit and talk/i,
  },
  { ...table, opener: /^Grammar book · /, inside: heading('Grammar book'), named: /table/i },
  {
    ...table,
    through: [/^Grammar book · /],
    opener: /No word for “is”/,
    inside: heading('No word for “is”'),
    named: /book/i,
    under: 'Grammar book · 1',
  },
  { ...table, opener: /^Tales · /, inside: heading('Tales at the table'), named: /table/i },
  { ...well, opener: 'Listen', inside: text(/^Which sound\? · 1 of /) },
  { ...well, opener: 'Hear sentences', inside: text(/^Hear it · 1 of /) },
  {
    room: 'Courtyard',
    station: /^The slate\b/,
    opener: 'Trace the letters',
    inside: heading('Trace the letter'),
    named: /slate/i,
  },
  {
    room: 'Common room',
    station: /^The singer’s corner\b/,
    opener: 'Sing back your kept lines',
    inside: text(/^Sing it back/),
    named: /songbook|singer/i,
  },
  {
    room: 'Courtyard',
    station: /^The Stranger at the Gate\b/,
    opener: 'Go to the gate',
    inside: (page) => button(page, 'Read it to them'),
    named: /gate/i,
  },
];

const KOCH = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
/** Everything in the tower open, and a station on the air. */
const OPERATOR = {
  unlocked: 41,
  met: [...KOCH],
  trials: [1, 2, 3, 4, 5],
  sending: { drills: 20, ditMs: 80 },
  rankTrials: ['lamp-signal', 'far-station'],
  ranks: ['listener', 'keyer', 'operator'],
  radio: { call: 'MI2RK', name: 'ADAM', qth: 'HAIFA', contacts: 0, cleanFast: false, log: [] },
};

const codebook = { room: 'Lamp room', station: /^Codebook\b/, named: /Codebook/i };
const radio = { room: 'Lamp room', station: /^Radio Room\b/ };

const TOWER_ROWS: Row[] = [
  { ...codebook, opener: 'Start a round', inside: (page) => page.getByTestId('copied') },
  // Exact: the hall’s own Codebook sign can carry the same words.
  { ...codebook, opener: 'Trial · The Night Watch', inside: text(/All night the wire talks/) },
  { ...codebook, opener: 'Start a Long Copy', inside: text(/^The Long Copy · /) },
  {
    room: 'Lamp room',
    station: /^Sending\b/,
    opener: 'Sit at the key',
    inside: (page) => button(page, /Morse key/),
    named: /Sending/i,
  },
  {
    room: 'Lamp room',
    station: /^Sending\b/,
    opener: 'The Lamp Signal · passed',
    inside: (page) => button(page, 'Work the lamp'),
    named: /Sending/i,
  },
  { ...radio, opener: /^Answer /, inside: text(/Turn 1 of \d+/), named: /Radio Room/i },
  { ...radio, opener: 'Change name or town', inside: heading('On the air'), named: /Radio Room/i },
  {
    ...radio,
    through: ['The Far Station (trial)'],
    opener: 'Tune in',
    inside: text(/Turn 1 of \d+/),
    named: /Far Station/i,
  },
];

test('the Caravanserai: from inside a station, Back and the sign are its menu, then Back is the hall', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.route('**/api/partner', (route) =>
    route.fulfill({ json: { text: 'أهلا وسهلا!', left: 58 } }),
  );
  await signedIn(page, [], [], INN, [...ECHO, ...SENTENCES], { song: songbook() });
  await page.goto('/caravanserai');
  for (const row of INN_ROWS)
    await test.step(`${row.station.source} · ${row.opener}`, () => goThrough(page, row));
});

test('the Signal Tower: from inside a station, Back and the sign are its menu, then Back is the hall', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.route('**/api/partner', (route) =>
    route.fulfill({ json: { text: 'FB on ur news, GL 73', left: 58 } }),
  );
  await signedIn(page, [], [], OPERATOR);
  await page.goto('/signal-tower');
  for (const row of TOWER_ROWS)
    await test.step(`${row.station.source} · ${row.opener}`, () => goThrough(page, row));
});

test('a round under way in a station: Back asks first, the second leaves to the station’s menu', async ({
  page,
}) => {
  const saved: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/rpc/save_session')) saved.push(r.url());
  });
  await signedIn(page, [], [], OPERATOR);
  await page.goto('/signal-tower');
  await page.getByRole('tab', { name: /^Lamp room/ }).click();
  await enter(page.getByRole('tabpanel').getByRole('button', { name: codebook.station }));
  const start = button(page, 'Start a round');
  const copied = page.getByTestId('copied');
  const asks = page.getByText(ASKS);
  /** A round with one letter typed. */
  const underWay = async () => {
    await enter(start);
    await expect(copied).toContainText('Your copy appears here', { timeout: 15_000 });
    await page.keyboard.press('k');
    await expect(copied).toHaveText('K');
  };
  const back = [() => page.goBack(), () => sign(page).click()];

  for (const press of back) {
    await underWay();
    await pastDoubleTap(page);
    await press();
    await expect(asks).toBeVisible();
    await expect(copied).toHaveText('K');
    await pastDoubleTap(page);
    await press();
    await expect(start).toBeFocused();
    await expect(copied).toHaveCount(0);
    await expect(asks).toHaveCount(0);
  }
  await pastDoubleTap(page);
  await page.goBack();
  await inHall(page);
  expect(saved).toEqual([]);
});

test('a station opened from the Arena or the square: both ways back lead back there', async ({
  page,
}) => {
  const ME = '00000000-0000-0000-0000-000000000001';
  const BASMA = '00000000-0000-0000-0000-0000000000b2';
  const challenge = {
    id: '00000000-0000-4000-8000-0000000000c3',
    kind: 'words',
    mine: false,
    from: { id: BASMA, name: 'Basma', score: 8, best: 9 },
    to: { id: ME, name: 'Adam', score: null, best: null },
    state: 'open',
    sent: TODAY.day,
  };
  await signedIn(page, [], [], OPERATOR, [], {
    fellowship: { friends: [friendCard(BASMA, 'Basma')], challenges: [challenge] },
  });
  await page.goto('/');
  await page.goto('/arena');
  const arena = page.getByRole('heading', { level: 1, name: 'The Arena' });
  const square = () => expect(page).toHaveURL(/:\d+\/$/);
  const start = button(page, 'Start a round');

  // From the Arena, and into a round: the menu, then the Arena.
  await page.getByRole('button', { name: 'Take it on' }).click();
  await enter(start);
  await expect(page.getByTestId('copied')).toBeVisible();
  await pastDoubleTap(page);
  await page.goBack();
  await expect(start).toBeFocused();
  await pastDoubleTap(page);
  await page.goBack();
  await expect(arena).toBeVisible();

  // The sign says the same, and is a step back: Back after it doesn’t reopen the station.
  await page.goForward();
  await expect(start).toBeVisible();
  await expect(sign(page)).toHaveText('← Back to the Arena');
  await enter(sign(page));
  await expect(arena).toBeVisible();
  await page.goBack();
  await square();

  // The square’s next step.
  await page
    .getByRole('navigation', { name: 'Next on your road' })
    .getByRole('link', { name: 'Go' })
    .click();
  await expect(page).toHaveURL(/\?open=/);
  await expect(sign(page)).toHaveText('← Back to the square');
  await enter(sign(page));
  await square();
});
