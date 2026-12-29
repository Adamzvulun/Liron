import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { onChromium } from './engine.ts';
import { expect, test, fadesDone, pastDoubleTap } from './fixtures.ts';
import { GREETINGS, signedIn, type Extras } from './fake-supabase.ts';
import { openStation } from './inn.ts';
import { listed } from './keeper.ts';
import { doublePress } from './second-tap.ts';
import { understood, voice } from './say-it.ts';

// The keeper's switches for the paid services (#862): in Health, each of Songs, Say it and Sing it
// back is on or resting. A player who meets a resting one is told so, and goes on.
test.use({
  permissions: ['microphone'],
  launchOptions: onChromium({
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--disable-best-effort-tasks', // as in playwright.config.ts, which this replaces
    ],
  }),
});

type Service = 'songs' | 'say' | 'sing';
interface Flip {
  p_service: Service;
  p_resting: boolean;
}

/** The keeper's room, with the switches kept by a fake server: `true` is resting. */
async function keeper(page: Page, resting: Partial<Record<Service, boolean>> = {}) {
  const server: Record<Service, boolean> = { songs: false, say: false, sing: false, ...resting };
  const flips: Flip[] = [];
  await listed(page, true);
  await page.route('**/api/services', (r) =>
    r.fulfill({ json: { say: true, talk: true, radio: true, voice: true } }),
  );
  // Its own words for a failure, outside Services.
  await page.route('**/rest/v1/rpc/admin_usage', (r) => r.fulfill({ status: 500, json: {} }));
  await page.route('**/rest/v1/rpc/admin_service_switches', (r) =>
    r.fulfill({
      json: Object.entries(server).map(([service, off]) => ({
        service,
        resting: off,
        changed_at: '2027-03-05T10:00:00Z',
      })),
    }),
  );
  await page.route('**/rest/v1/rpc/admin_set_service', (r) => {
    const flip = r.request().postDataJSON() as Flip;
    flips.push(flip);
    server[flip.p_service] = flip.p_resting;
    return r.fulfill({ status: 204, body: '' });
  });
  return { server, flips };
}

async function health(page: Page) {
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Health' }).click();
  return page.getByRole('tabpanel', { name: 'Health' }).getByRole('region', { name: 'Services' });
}

const toggle = (services: ReturnType<Page['locator']>, name: string) =>
  services.getByRole('switch', { name, exact: true });

/** The switch, and the word beside it: the word is looked for in the switch's own row. */
async function shows(services: ReturnType<Page['locator']>, name: string, on: boolean) {
  const it = toggle(services, name);
  await expect(it).toBeChecked({ checked: on });
  const row = it.locator('xpath=ancestor::*[count(.//*[@role="switch"])=1][last()]');
  await expect(row.getByText(on ? 'On' : 'Resting', { exact: true })).toBeVisible();
  await expect(row.getByText(on ? 'Resting' : 'On', { exact: true })).toHaveCount(0);
}

test(
  'the keeper sees each service, rests one and wakes it, and a double tap is one flip',
  { tag: '@phone' },
  async ({ page, isMobile }) => {
    const { flips } = await keeper(page, { say: true });
    let services = await health(page);
    await shows(services, 'Songs', true);
    await shows(services, 'Say it', false);
    await shows(services, 'Sing it back', true);

    // Two presses, the first already answered when the second lands: it must not flip back.
    await doublePress(page, toggle(services, 'Songs'), isMobile);
    await shows(services, 'Songs', false);
    expect(flips).toEqual([{ p_service: 'songs', p_resting: true }]);

    await page.reload();
    services = await health(page);
    await shows(services, 'Songs', false);
    await shows(services, 'Say it', false);

    // Two presses on a slow connection: the first is still on its way.
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await page.route('**/rest/v1/rpc/admin_set_service', async (route) => {
      await held;
      await route.fallback();
    });
    let sent = 0;
    page.on('request', (r) => void (r.url().endsWith('/rpc/admin_set_service') && sent++));
    await doublePress(page, toggle(services, 'Songs'), isMobile);
    expect(sent).toBe(1);
    // On its way it says so, and claims neither state: the switch still shows the old one.
    const row = toggle(services, 'Songs').locator('xpath=..');
    await expect(row.getByText('Saving…')).toBeVisible();
    await expect(row.getByText(/^(On|Resting)$/)).toHaveCount(0);
    await expect(toggle(services, 'Songs')).not.toBeChecked();
    release();
    await expect.poll(() => flips.length).toBe(2);
    expect(flips[1]).toEqual({ p_service: 'songs', p_resting: false });
    await shows(services, 'Songs', true);
  },
);

test('the switches work by keyboard, and keep it where it was', async ({ page }) => {
  const { flips } = await keeper(page);
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Home' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  const services = page.getByRole('region', { name: 'Services' });
  const songs = toggle(services, 'Songs');
  // Here and not in admin.spec, which draws no switch.
  await expect(services.getByRole('switch')).toHaveCount(3);
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await expect(songs).toBeVisible();
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    if (await songs.evaluate((e) => e === document.activeElement)) break;
  }
  for (const [i, name] of ['Songs', 'Say it', 'Sing it back'].entries()) {
    if (i) await page.keyboard.press('Tab');
    await expect(toggle(services, name)).toBeFocused();
    await page.keyboard.press('Space');
    await shows(services, name, false);
    await expect(toggle(services, name)).toBeFocused();
  }
  await page.keyboard.press('Space');
  await shows(services, 'Sing it back', true);
  expect(flips.map((f) => [f.p_service, f.p_resting])).toEqual([
    ['songs', true],
    ['say', true],
    ['sing', true],
    ['sing', false],
  ]);
});

test('switches that can’t be read or flipped say so, and show what the server holds', async ({
  page,
}) => {
  const { server } = await keeper(page);
  let read: 'ok' | 'refused' | 'silent' | 'signed out' = 'refused';
  let flip: 'refused' | 'answer lost' | 'silent' | 'signed out' = 'refused';
  const answers = {
    refused: { status: 500, json: { message: 'boom' } },
    'signed out': { status: 401, json: { message: 'JWT expired' } },
  };
  await page.route('**/rest/v1/rpc/admin_service_switches', (r) => {
    if (read === 'ok') return r.fallback();
    if (read !== 'silent') return r.fulfill(answers[read]);
  });
  await page.route('**/rest/v1/rpc/admin_set_service', (r) => {
    // Done, and the answer lost.
    if (flip === 'answer lost') server.say = true;
    else if (flip !== 'silent') return r.fulfill(answers[flip]);
  });
  await page.clock.install();
  let services = await health(page);
  // Unread, nothing claims to be on or resting.
  await expect(services.getByRole('alert')).toBeVisible();
  await expect(services.getByText('On', { exact: true })).toHaveCount(0);
  await expect(services.getByText('Resting', { exact: true })).toHaveCount(0);
  read = 'ok';
  const again = services.getByRole('button', { name: 'Try again' });
  await again.focus();
  // The Keeper’s sheet takes no key in its first half second (#1194).
  await page.waitForTimeout(600);
  await page.keyboard.press('Enter');
  await shows(services, 'Songs', true);
  await expect(toggle(services, 'Songs')).toBeFocused();

  await test.step('a refused flip', async () => {
    // A pointer press in the half second after “Try again” is not taken.
    await page.waitForTimeout(500);
    await toggle(services, 'Songs').click();
    await expect(services.getByRole('alert')).toBeVisible();
    await shows(services, 'Songs', true);
  });

  await test.step('a flip done, its answer lost', async () => {
    flip = 'answer lost';
    const sent = page.waitForRequest('**/rpc/admin_set_service');
    await toggle(services, 'Say it').click();
    await sent;
    await page.clock.runFor(16_000);
    await expect(services.getByRole('alert').filter({ hasText: /^No answer\./ })).toBeVisible();
    await shows(services, 'Say it', false);
    await expect(toggle(services, 'Say it')).not.toHaveAttribute('aria-disabled', 'true');
  });

  await test.step('neither the flip nor the read answered: one thing is said', async () => {
    flip = 'silent';
    read = 'silent';
    const flipped = page.waitForRequest('**/rpc/admin_set_service');
    await toggle(services, 'Songs').click();
    await flipped;
    const asked = page.waitForRequest('**/rpc/admin_service_switches');
    await page.clock.runFor(16_000);
    await asked;
    await page.clock.runFor(16_000);
    await expect(services.getByRole('alert')).toHaveText(/^Couldn’t read the switches\./);
    await expect(services.getByText(/switch shows/)).toHaveCount(0);
    await expect(services.getByRole('alert')).toContainText('may not have changed');
  });

  await test.step('signed out during a flip, only that is said', async () => {
    read = 'ok';
    await page.reload();
    services = await health(page);
    await shows(services, 'Songs', true);
    flip = 'signed out';
    read = 'signed out';
    await toggle(services, 'Songs').click();
    await expect(services.getByRole('button', { name: 'Sign in again' })).toBeVisible();
    await expect(services.getByRole('alert')).toHaveText(/no longer signed in/);
    await expect(services.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  });
});

// The players' side.

const rests = (r: Route) => r.fulfill({ status: 503, json: { error: 'resting' } });
/** The singer's corner open to this player. */
const ROAD = {
  lesson: 8,
  done: true,
  guest: true,
  ranks: ['guest'],
  words: { chapter: 6, trials: [2, 3, 4, 5] },
};
const KEPT = 'abcdefghijk';
const FAKE_YT = `
window.__yt = { time: 0 };
window.YT = { Player: class {
  constructor(el, o) {
    el.replaceWith(document.createElement('div'));
    setTimeout(o.events.onReady, 0);
  }
  getCurrentTime() { return window.__yt.time; }
  getDuration() { return 200; }
  seekTo() {}
  playVideo() {}
  pauseVideo() {}
  destroy() {}
} };
window.onYouTubeIframeAPIReady();
`;

/** One made-up song in the songbook, its second line kept. */
async function singer(page: Page) {
  const song: NonNullable<Extras['song']> = {
    songbook: [{ video_id: KEPT, opened_at: '2026-11-28T10:00:00Z', nudge: 0 }],
    songbook_lines: [{ video_id: KEPT, line: 1 }],
    songs: [
      {
        video_id: KEPT,
        title: 'Made-up song',
        state: 'ready',
        source: 'lrclib',
        lines: [
          { start: 0, end: 4, ar: 'بيت كبير جدا' },
          { start: 4, end: 8, ar: 'قمر وشمس', doubt: [1] },
          { start: 8, end: 12, ar: 'نجمة بعيدة' },
        ],
        explained: [
          { en: 'A very big house', latin: null, words: [] },
          { en: 'Moon and sun', latin: null, words: [{ ar: 'قمر', latin: null, en: 'moon' }] },
        ],
        dialect: null,
      },
    ],
    song_fixes: [],
  };
  await page.route('**/iframe_api', (r) =>
    r.fulfill({ contentType: 'text/javascript', body: FAKE_YT }),
  );
  await signedIn(page, [], [], ROAD, [], { song });
  await page.goto('/caravanserai?open=song');
  return song;
}

test('while songs rest, a new one is told so, and the songbook still opens and plays', async ({
  page,
}) => {
  let resting = true;
  await page.route('**/api/song', (route) => {
    const { op, video } = route.request().postDataJSON() as { op: string; video: string };
    // A finished song's lookup is answered even while songs rest, as api/song.ts does.
    if (op === 'lookup' && video === KEPT)
      return route.fulfill({ json: saved as Record<string, unknown> });
    if (resting) return rests(route);
    return route.fulfill({ json: { state: 'listening', busy: op === 'listen' } });
  });
  const saved = (await singer(page)).songs[0];
  const link = page.getByLabel('A YouTube link to a song in Arabic');
  const ask = async (video: string) => {
    await link.fill(`https://youtu.be/${video}`);
    await page.getByRole('button', { name: 'Sing it', exact: true }).click();
  };
  await ask('zyxwvutsrqp');
  const said = page.getByRole('alert');
  await expect(said).toContainText(/resting/i);
  await expect(said).toContainText(/finished songs/i);
  // The keeper wakes it when they choose: no day can be promised.
  await expect(said).not.toContainText(/tomorrow/i);

  await page.getByRole('button', { name: /of Made-up song/ }).click();
  await expect(page.getByText('Moon and sun')).toBeVisible();
  await page.evaluate(() => ((window as never as { __yt: { time: number } }).__yt.time = 5));
  const second = page.locator('.song__line').nth(1);
  await expect(second).toHaveClass(/is-lit/);
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);

  // A fix is refused too (its meaning couldn't be written again): said, and the word stays.
  await second.getByRole('button', { name: 'قمر' }).click();
  const word = page.getByRole('group', { name: 'This word' });
  await word.getByRole('button', { name: 'Fix this word' }).click();
  await word.getByLabel('The word as you hear it').fill('نجم');
  await word.getByRole('button', { name: 'Save fix' }).click();
  await expect(word.getByRole('alert')).toContainText(/resting/i);
  await expect(second.getByRole('button', { name: 'قمر' })).toBeVisible();

  resting = false;
  await ask('mnopqrstuvw');
  await expect(page.getByText('The singer is learning this one…')).toBeVisible();
});

const record = async (page: Page, button = '● Record yourself') => {
  // A second take starts where Stop just was.
  await pastDoubleTap(page);
  await page.getByRole('button', { name: button }).click();
  // Stop takes the record button’s place: a player’s pause, or it is a double tap (#1412).
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '■ Stop' }).click();
};

test('while Say it rests, a phrase is judged by ear, and the check works once it is back', async ({
  page,
}) => {
  await signedIn(page, [], [], null, GREETINGS, {
    recordings: { send_recordings: false }, // the press, not the send by itself (#1791)
  });
  let resting = true;
  let target = '';
  await page.route('**/api/understood', (r) =>
    resting ? rests(r) : r.fulfill({ json: { text: target, left: 99 } }),
  );
  await page.goto('/caravanserai');
  await openStation(page, 'Common room', /Coffee corner/);
  await voice(page);
  await page.getByRole('button', { name: 'Meet the phrases' }).click();
  for (let i = 0; i < 14; i++) await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start practice' }).click();
  for (let i = 0; i < 15; i++) {
    await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(page.getByText('Say it · 1 of 15')).toBeVisible();
  await record(page);
  await page.getByRole('button', { name: 'Would they understand me?' }).click();
  await expect(page.getByText(/resting/i)).toContainText(/by ear/i);

  await page.getByRole('button', { name: 'Close enough' }).click();
  await expect(page.getByText('Say it · 2 of 15')).toBeVisible();
  resting = false;
  target = (await page.locator('.arabic__phrase-ar').textContent()) ?? '';
  await record(page);
  await page.getByRole('button', { name: 'Would they understand me?' }).click();
  await expect(understood(page)).toBeVisible();
});

test('while Say it rests, a line at the inn is typed instead', async ({ page }) => {
  await page.route('**/api/partner', (route) => {
    const { turns } = route.request().postDataJSON() as { turns: unknown[] };
    return route.fulfill({ json: { text: turns.length ? 'منيح!' : 'أهلا!', left: 50 } });
  });
  await page.route('**/api/understood', rests);
  await signedIn(page, [], [], {
    lesson: 8,
    done: true,
    guest: true,
    ranks: ['guest'],
    chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
  });
  await page.goto('/caravanserai?open=chat');
  await page.getByRole('button', { name: /Salim the carter/ }).click();
  await expect(page.getByText('أهلا!')).toBeVisible();
  await record(page, '🎙 Say your line');
  await expect(page.getByText(/resting/i)).toContainText(/type/i);
  await page.getByLabel('Your line, in Arabic').fill('الحمد لله');
  await page.getByRole('button', { name: 'Say it', exact: true }).click();
  await expect(page.getByText('منيح!')).toBeVisible();
});

test('while Sing it back rests, the card is still finished, and the check works once back', async ({
  page,
}) => {
  let resting = true;
  await page.route('**/api/understood', (r) =>
    resting ? rests(r) : r.fulfill({ json: { text: 'قمر وشمس', left: 29 } }),
  );
  await singer(page);
  await page.getByRole('button', { name: 'Sing back your kept lines' }).click();
  await page.locator('.arabic__choice').filter({ hasText: 'قمر' }).click();
  await record(page, '🎙 Sing it');
  await expect(page.getByText(/resting/i)).toBeVisible();
  resting = false;
  await record(page, '🎙 Sing it');
  await expect(page.getByText('Heard it', { exact: true })).toBeVisible();
  resting = true;
  await record(page, '🎙 Sing it');
  await expect(page.getByText(/resting/i)).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Lines sung back right.')).toBeVisible();
});
