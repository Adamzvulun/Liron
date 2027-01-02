import type { Page } from '@playwright/test';
import { checkLayout, type Layout } from '../../src/core/home/layout.ts';
import {
  aMoment,
  at,
  BARE,
  button,
  DEFS,
  piece,
  pointOn,
  press,
  saves,
  scene,
  tabTo,
} from './decorating.ts';
import { wireRelay } from './fake-realtime.ts';
import { friendCard, signedIn, type Extras } from './fake-supabase.ts';
import { expect, test } from './fixtures.ts';

// The rare things that answer a touch or a friend (#1959): railway, songbird, gramophone and
// telegraph. YouTube and the songbook are stood in, as in song.spec.ts. Names assumed: a piece
// says what it is doing in `data-state` on its picture ('running', 'singing', 'lit'); the train is
// `[data-train]`.

const RAILWAY = 'home-railway';
const BIRD = 'home-songbird';
const GRAMOPHONE = 'home-gramophone';
const TELEGRAPH = 'home-telegraph';
const ADAM = '00000000-0000-0000-0000-000000000001';
const BASMA = '00000000-0000-0000-0000-0000000000b2';

const ROUND = 'Little railway: send the train round';
const SING = 'Clockwork songbird: hear it sing';
const SONGS = 'Gramophone: choose a song';
const TAP = 'Telegraph table: tap';
const WENT_ROUND = 'The train went round.';
const NOBODY = 'Nobody is visiting.';
// The marks around a name keep one written right to left from reordering the sentence.
const TAPS_BASMA = /The telegraph taps \u2068?Basma\u2069?’s name\./;
const VIDEO = 'abcdefghijk';
const SONG = 'Made-up song';

const FAKE_YT = `
window.__yt = { calls: [] };
window.YT = { Player: class {
  constructor(el, o) {
    const f = document.createElement('iframe');
    f.src = 'about:blank';
    f.title = 'YouTube video player';
    el.replaceWith(f);
    this.f = f;
    setTimeout(o.events.onReady, 0);
  }
  setVolume() {}
  playVideo() { window.__yt.calls.push('play'); }
  pauseVideo() {}
  destroy() { this.f.remove(); }
} };
window.onYouTubeIframeAPIReady();
`;

const songbook = (): NonNullable<Extras['song']> => ({
  songbook: [{ video_id: VIDEO, opened_at: '2026-11-28T10:00:00Z', nudge: 0 }],
  songbook_lines: [],
  songs: [{ video_id: VIDEO, title: SONG, state: 'ready', lines: [] }],
  song_fixes: [],
});

const layout: Layout = {
  ...BARE,
  pieces: [
    ...BARE.pieces,
    at(RAILWAY, 2, 3),
    at(BIRD, 8, 4),
    at(GRAMOPHONE, 10, 4),
    at(TELEGRAPH, 12, 4),
  ],
};
const OWNED = [RAILWAY, BIRD, GRAMOPHONE, TELEGRAPH];

const said = (page: Page) => page.locator('.corner__said');
const listButton = (page: Page) => button(page, 'In this room');
const entry = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'In this room' }).getByRole('button', { name, exact: true });
const songs = (page: Page) => page.getByRole('dialog', { name: 'Gramophone' });
const video = (page: Page) => page.locator('iframe[title="YouTube video player"]');
const played = (page: Page) =>
  page.evaluate(() => (window as unknown as { __yt?: { calls: string[] } }).__yt?.calls ?? []);
/** The bird’s notes are high ones, which no press or chime of the house is. */
const chirps = (page: Page) =>
  page.evaluate(() => (window as unknown as { chirps: number }).chirps);
const countChirps = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { chirps: number };
    w.chirps = 0;
    const set = AudioParam.prototype.setValueAtTime;
    AudioParam.prototype.setValueAtTime = function (value: number, time: number) {
      if (value >= 1800) w.chirps += 1;
      return set.call(this, value, time);
    };
  });

/** Where the train is on its table: the view may move, the two together. */
async function train(page: Page) {
  const drawn = scene(page).locator('[data-train]');
  await expect(drawn).toBeVisible();
  return drawn.evaluate((el) => {
    const table = el.ownerDocument.querySelector('image[data-piece="home-railway"]') as Element;
    const [a, b] = [el.getBoundingClientRect(), table.getBoundingClientRect()];
    return `${Math.round(a.x - b.x)},${Math.round(a.y - b.y)}`;
  });
}

async function furnished(page: Page) {
  for (const p of layout.pieces) await expect(piece(page, p.id)).toBeVisible();
  await expect(page.locator('.corner__loading')).toHaveCount(0);
}

async function use(page: Page, name: string) {
  await listButton(page).click();
  await expect(entry(page, name)).toBeVisible();
  await entry(page, name).click();
}

test('a touch sends the train round and the bird singing, the gramophone plays a learned song, and the telegraph taps a visitor’s name (#1959)', async ({
  page,
  browser,
  isMobile,
}) => {
  test.setTimeout(90_000);
  expect(checkLayout(layout, DEFS)).toBeNull();
  const relay = wireRelay();
  await relay.connect(page);
  await countChirps(page);
  await signedIn(page, [], [], null, [], {
    owned: OWNED,
    home: layout,
    song: songbook(),
    fellowship: { friends: [friendCard(BASMA, 'Basma')] },
  });
  // The first try for YouTube’s player is lost.
  let asked = 0;
  await page.route('**/iframe_api', (route) =>
    asked++ ? route.fulfill({ contentType: 'text/javascript', body: FAKE_YT }) : route.abort(),
  );
  await page.goto('/house?view=corner');
  await furnished(page);

  await test.step('a touch on the railway: one round, then the station again', async () => {
    const station = await train(page);
    await press(page, isMobile, await pointOn(page, isMobile, layout, RAILWAY));
    await expect(piece(page, RAILWAY)).toHaveAttribute('data-state', 'running', {
      timeout: 10_000,
    });
    await expect.poll(() => train(page)).not.toBe(station);
    await expect(piece(page, RAILWAY)).not.toHaveAttribute('data-state', 'running', {
      timeout: 10_000,
    });
    expect(await train(page)).toBe(station);
  });

  await test.step('a touch on the bird: it sings, and stops by itself', async () => {
    expect(await chirps(page)).toBe(0);
    await aMoment(page);
    await press(page, isMobile, await pointOn(page, isMobile, layout, BIRD));
    await expect(piece(page, BIRD)).toHaveAttribute('data-state', 'singing', { timeout: 10_000 });
    await expect.poll(() => chirps(page)).toBeGreaterThan(0);
    await expect(piece(page, BIRD)).not.toHaveAttribute('data-state', 'singing', {
      timeout: 10_000,
    });
  });

  await test.step('the gramophone: a song that can’t load is said, then plays, and stops', async () => {
    await use(page, SONGS);
    await expect(songs(page)).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.room-panel--opening')).toHaveCount(0);
    await songs(page).getByRole('button', { name: SONG, exact: true }).click();
    await expect(songs(page).getByText('The video couldn’t load.')).toBeVisible();
    await songs(page).getByRole('button', { name: 'Try again' }).click();
    await expect(video(page)).toBeVisible();
    await expect.poll(() => played(page)).toContain('play');
    await aMoment(page);
    await songs(page).getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(video(page)).toHaveCount(0);
    // Closed while it plays: nothing plays on.
    await aMoment(page);
    await songs(page).getByRole('button', { name: SONG, exact: true }).click();
    await expect(video(page)).toBeVisible();
    await songs(page).getByRole('button', { name: '← Back to the room' }).click();
    await expect(songs(page)).toBeHidden();
    await expect(video(page)).toHaveCount(0);
  });

  await test.step('the telegraph: nobody, then a friend walks in and their name is tapped', async () => {
    await aMoment(page);
    await use(page, TAP);
    await expect(said(page)).toContainText(NOBODY, { timeout: 10_000 });
    // Each time the lamp lights, from before the friend comes.
    await page.evaluate(() => {
      const w = window as unknown as { lit: number };
      w.lit = 0;
      new MutationObserver((all) => {
        for (const { target } of all) {
          const el = target as Element;
          if (el.matches('[data-piece="home-telegraph"][data-state="lit"]')) w.lit += 1;
        }
      }).observe(document.querySelector('.corner__scene') as Element, {
        subtree: true,
        attributeFilter: ['data-state'],
      });
    });
    const friend = await (await browser.newContext()).newPage();
    await relay.connect(friend);
    await signedIn(friend, [], [], null, [], {
      me: { id: BASMA, name: 'Basma' },
      fellowship: { friends: [friendCard(ADAM, 'Adam')], homes: { [ADAM]: layout } },
    });
    await friend.goto(`/house/visit/${ADAM}`);
    await expect(said(page)).toContainText(TAPS_BASMA, { timeout: 15_000 });
    // It blinks, more than once.
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { lit: number }).lit))
      .toBeGreaterThan(1);
    // And ends dark.
    await expect(piece(page, TELEGRAPH)).not.toHaveAttribute('data-state', 'lit', {
      timeout: 20_000,
    });
    await friend.context().close();
  });
});

test(
  'in a friend’s house, by keyboard on a small phone with less motion: the train only says it went round, the bird sings, and the gramophone plays your own song (#1959)',
  { tag: '@phone' },
  async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const sent = saves(page);
    await signedIn(page, [], [], null, [], {
      song: songbook(),
      fellowship: { friends: [friendCard(BASMA, 'Basma')], homes: { [BASMA]: layout } },
    });
    await page.route('**/iframe_api', (route) =>
      route.fulfill({ contentType: 'text/javascript', body: FAKE_YT }),
    );
    await page.goto(`/house/visit/${BASMA}?view=corner`);
    await furnished(page);
    const gold = page.locator('.corner .btn--main');
    const pick = async (name: string) => {
      await tabTo(page, listButton(page));
      await page.keyboard.press('Enter');
      await tabTo(page, entry(page, name));
      await page.keyboard.press('Enter');
    };

    const station = await train(page);
    await pick(ROUND);
    await expect(said(page)).toContainText(WENT_ROUND);
    await expect(piece(page, RAILWAY)).not.toHaveAttribute('data-state', 'running');
    expect(await train(page)).toBe(station);
    // Again from the gold button, which keeps the focus.
    await expect(gold).toHaveText(ROUND);
    await aMoment(page);
    await tabTo(page, gold);
    await page.keyboard.press('Enter');
    await expect(said(page)).toContainText(WENT_ROUND);
    await expect(gold).toBeFocused();

    await aMoment(page);
    await pick(SING);
    await expect(piece(page, BIRD)).toHaveAttribute('data-state', 'singing');
    await expect(listButton(page)).toBeFocused();

    await aMoment(page);
    await pick(SONGS);
    await expect(songs(page)).toBeVisible();
    await expect(page.locator('.room-panel--opening')).toHaveCount(0);
    const song = songs(page).getByRole('button', { name: SONG, exact: true });
    await tabTo(page, song);
    await page.keyboard.press('Enter');
    await expect(video(page)).toBeVisible();
    await expect.poll(() => played(page)).toContain('play');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    await aMoment(page);
    await tabTo(page, songs(page).getByRole('button', { name: 'Stop', exact: true }));
    await page.keyboard.press('Enter');
    await expect(video(page)).toHaveCount(0);
    // The button that went hands the focus back to the song.
    await expect(song).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(songs(page)).toBeHidden();
    await expect(listButton(page)).toBeFocused();
    expect(sent).toEqual([]);
  },
);
