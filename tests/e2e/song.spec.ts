import AxeBuilder from '@axe-core/playwright';
import { onChromium, safari } from './engine.ts';
import { ground, ratio } from './contrast.ts';
import { expect, test, fadesDone, pastDoubleTap, watchTimers } from './fixtures.ts';
import type { Page } from '@playwright/test';
import { lessonWord, signedIn, type Extras, type SaveSessionArgs } from './fake-supabase.ts';
import { openStation } from './inn.ts';
import { cantKeep } from './cant-keep.ts';
import { expectFailedCard, tryAgain } from './failed-card.ts';
import { playLesson } from './play-lesson.ts';
import { movesNoButton, payContract } from './contract-paid.ts';

// The singer's corner (task 15.4). YouTube's script, /api/song and Supabase are all mocked, and
// the lyrics are made up. The fake player's clock is window.__yt.time, driven by the test.
const ID = 'abcdefghijk';
const LINK = `https://youtu.be/${ID}`;
const ROAD = {
  lesson: 8,
  done: true,
  guest: true,
  ranks: ['guest'],
  words: { chapter: 6, trials: [2, 3, 4, 5] },
};
// Chromium's fake microphone (a beep), allowed without a prompt, for "Sing it" on a kept line.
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
const LINES = [
  { start: 0, end: 4, ar: 'بيت كبير جدا' },
  { start: 4, end: 8, ar: 'قمر وشمس', doubt: [1] },
];
const EXPLAINED = [
  {
    en: 'A very big house',
    latin: 'bēt kbīr jiddan',
    words: [{ ar: 'بيت', latin: 'bēt', en: 'house' }],
  },
  {
    en: 'Moon and sun',
    latin: 'qamar w šams',
    words: [
      { ar: 'قمر', latin: 'qamar', en: 'moon' },
      { ar: 'وشمس', latin: 'w šams', en: 'and sun' },
    ],
  },
];

const FAKE_YT = `
window.__yt = { time: 0, duration: 200, calls: [] };
window.YT = { Player: class {
  constructor(el, o) {
    const f = document.createElement('iframe');
    f.src = 'about:blank';
    f.title = 'YouTube video player';
    el.replaceWith(f);
    this.host = o.host;
    window.__yt.host = o.host;
    setTimeout(o.events.onReady, 0);
    if (window.__ytError) setTimeout(() => o.events.onError({ data: window.__ytError }), 0);
  }
  getCurrentTime() { return window.__yt.time; }
  getDuration() { return window.__yt.duration; }
  seekTo(s) { window.__yt.calls.push(['seekTo', s]); }
  setVolume(v) { window.__yt.calls.push(['volume', v]); }
  playVideo() { window.__yt.calls.push(['play']); }
  pauseVideo() { window.__yt.calls.push(['pause']); }
  destroy() {}
} };
window.onYouTubeIframeAPIReady();
`;

async function setup(
  page: import('@playwright/test').Page,
  alwaysBusy = false,
  source = 'heard',
  state: object = ROAD,
  words: ReturnType<typeof lessonWord>[] = [],
) {
  const song: NonNullable<Extras['song']> = {
    songbook: [],
    songbook_lines: [],
    songs: [],
    song_fixes: [],
  };
  const asked: Record<string, unknown>[] = [];
  let listens = 0;
  await page.route('**/iframe_api', (r) =>
    r.fulfill({ contentType: 'text/javascript', body: FAKE_YT }),
  );
  await page.route('**/api/song', async (route) => {
    const ask = route.request().postDataJSON() as Record<string, string | number>;
    asked.push(ask);
    const row = () => song.songs[0] as Record<string, unknown>;
    switch (ask.op) {
      case 'lookup':
        song.songbook.push({ video_id: ID, opened_at: '2026-11-28T10:00:00Z', nudge: 0 });
        return route.fulfill({
          json: { state: 'listening', title: 'Made-up song', approx: LINES.slice(0, 1) },
        });
      case 'listen':
        if (alwaysBusy || ++listens < 2)
          return route.fulfill({ json: { state: 'listening', busy: true } });
        song.songs.push({
          video_id: ID,
          title: 'Made-up song',
          state: 'ready',
          source,
          lines: structuredClone(LINES),
          explained: [],
          dialect: 'Palestinian',
        });
        return route.fulfill({ json: row() });
      case 'explain':
        row().explained = EXPLAINED;
        return route.fulfill({ json: { state: 'ready', left: 0 } });
      case 'fix': {
        if (ask.after === 'x') return route.fulfill({ status: 422, json: { error: 'bad-word' } });
        if (ask.after === 'لا')
          return route.fulfill({ status: 429, json: { error: 'too-many-fixes' } });
        const lines = row().lines as typeof LINES;
        song.song_fixes.push({
          id: '11111111-1111-1111-1111-111111111111',
          video_id: ID,
          line: 1,
          word: 0,
          before: 'قمر',
          after: ask.after,
          at: '2026-11-28T10:05:00Z',
          undone_at: null,
        });
        lines[1] = { start: 4, end: 8, ar: `${ask.after} وشمس` };
        return route.fulfill({ json: { fix: '11111111-1111-1111-1111-111111111111' } });
      }
      case 'undo':
        song.song_fixes.length = 0;
        (row().lines as typeof LINES)[1] = { ...LINES[1], start: 4, end: 8 };
        return route.fulfill({ json: { ok: true } });
      case 'paste': {
        const lyrics = String(ask.lyrics);
        if (lyrics === 'limit')
          return route.fulfill({ status: 429, json: { error: 'too-many-pastes' } });
        if (lyrics === 'other') return route.fulfill({ status: 500, json: { error: 'oops' } });
        if (lyrics === 'nothing') return route.fulfill({ json: { state: 'ready', changed: 0 } });
        row().source = 'pasted';
        (row().lines as typeof LINES)[1] = { start: 4, end: 8, ar: lyrics };
        return route.fulfill({ json: { state: 'ready', changed: 1 } });
      }
      default:
        return route.fulfill({ json: { state: 'ready', settled: true } });
    }
  });
  await page.clock.install();
  await signedIn(page, [], [], state, words, { song });
  return { asked, song, listens: () => listens };
}

/** A ready song with its second line kept, so a review has a card. */
function keepLine(song: NonNullable<Extras['song']>) {
  song.songs.push({
    video_id: ID,
    title: 'Made-up song',
    state: 'ready',
    source: 'lrclib',
    lines: [...LINES, { start: 8, end: 12, ar: 'نجمة بعيدة' }],
    explained: EXPLAINED,
    dialect: null,
  });
  song.songbook.push({ video_id: ID, opened_at: '2026-11-28T10:00:00Z', nudge: 0 });
  song.songbook_lines.push({ video_id: ID, line: 1 });
}

/** The made-up song heard and explained, as a player gets there from its link. */
async function heard(page: import('@playwright/test').Page, asked: Record<string, unknown>[]) {
  await page.goto('/caravanserai?open=song');
  await page.getByLabel('A YouTube link to a song in Arabic').fill(LINK);
  const timerSet = await watchTimers(page);
  await page.getByRole('button', { name: 'Sing it' }).click();
  await expect.poll(() => asked.filter((a) => a.op === 'listen').length).toBe(1);
  await timerSet(30_000);
  await page.clock.fastForward(30_000);
  await expect(page.getByText('Moon and sun')).toBeVisible();
}

/** Every visible element that overlaps the player's box, other than its own family. */
const overlaps = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const box = document.querySelector('.song__video');
    if (!box) return ['no player'];
    const r = box.getBoundingClientRect();
    return [...document.querySelectorAll('body *')]
      .filter((e) => !e.contains(box) && !box.contains(e) && !e.closest('.hall-backdrop')) // the painted room is behind the page
      .filter((e) => {
        const b = e.getBoundingClientRect();
        const s = getComputedStyle(e);
        return (
          b.width > 2 &&
          b.height > 2 &&
          s.visibility !== 'hidden' &&
          b.left < r.right &&
          b.right > r.left &&
          b.top < r.bottom &&
          b.bottom > r.top
        );
      })
      .map((e) => e.className || e.tagName);
  });

test('the singer’s corner, from a link to a lit line', async ({ page }) => {
  test.slow();
  const { asked } = await setup(page);
  let down = true;
  await page.route('**/rest/v1/songbook*', (route) =>
    down ? route.fulfill({ status: 500, json: { message: 'down' } }) : route.fallback(),
  );
  // The first listen of all finds nothing to hear.
  let unheard = true;
  await page.route('**/api/song', (route) => {
    if (route.request().postDataJSON().op !== 'listen' || !unheard) return route.fallback();
    unheard = false;
    return route.fulfill({ json: { state: 'failed', failure: 'not-arabic' } });
  });
  await page.goto('/caravanserai?open=song');

  // A songbook that won't load is read again, and the link typed is kept.
  const link = page.getByLabel('A YouTube link to a song in Arabic');
  await link.fill(LINK);
  await expectFailedCard(page, 'Your songbook couldn’t be opened.');
  down = false;
  await tryAgain(page).click();
  await expect(page.getByText('No songs yet. Paste a link above.')).toBeVisible();
  await expect(link).toHaveValue(LINK);
  // With no song opened yet, there are no kept lines to offer (#1412).
  const review = page.getByRole('button', { name: 'Sing back your kept lines' });
  await expect(review).toHaveCount(0);

  await page.getByLabel('A YouTube link to a song in Arabic').fill('not a link');
  await page.getByRole('button', { name: 'Sing it' }).click();
  await expect(page.getByText('That isn’t a YouTube video link.')).toBeVisible();

  await link.fill(LINK);
  await page.getByRole('button', { name: 'Sing it' }).click();
  await expect(page.getByText('This song isn’t in Arabic.')).toBeVisible();
  const timerSet = await watchTimers(page);
  await tryAgain(page).click();
  await expect(page.getByText('The singer is learning this one…')).toBeVisible();
  // A song opened now can have a line kept, before the list is read again.
  await expect(review).toBeVisible();
  await expect(page.getByText('timing approximate')).toBeVisible();
  await expect(page.getByText('بيت كبير جدا')).toBeVisible();
  expect(await page.evaluate(() => (window as never as { __yt: { host: string } }).__yt.host)).toBe(
    'https://www.youtube-nocookie.com',
  );
  // The length is read from the player before the lookup.
  expect(asked[0]).toMatchObject({ op: 'lookup', video: ID, duration: 200 });

  // The first listen was busy; the retry at 30 s hears the song, with no tap.
  await expect.poll(() => asked.filter((a) => a.op === 'listen').length).toBe(1);
  await timerSet(30_000);
  await page.clock.fastForward(30_000);
  await expect(page.getByText('heard by ear')).toBeVisible();
  await expect(page.getByText('The singer is learning this one…')).toBeHidden();
  expect(asked.find((a) => a.op === 'listen' && a.attempt === 1)).toBeTruthy();
  // The settle is told the attempt that heard the song, so its second listen is another model.
  await expect.poll(() => asked.find((a) => a.op === 'settle')?.attempt).toBe(1);
  await expect(page.getByText('Moon and sun')).toBeVisible();

  // The lines light as the player's clock moves.
  const second = page.locator('.song__line').nth(1);
  await expect(second).not.toHaveClass(/is-lit/);
  await page.evaluate(() => ((window as never as { __yt: { time: number } }).__yt.time = 5));
  await expect(second).toHaveClass(/is-lit/);
  await expect(second.locator('.song__word.is-lit')).toHaveText('قمر');
  // #998: in Windows high contrast the sung word still stands out from the next one, in both
  // schemes (WCAG 1.4.11: 3:1).
  const lit = second.locator('.song__word.is-lit');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ forcedColors: 'active', colorScheme });
    const unlit = second.locator('.song__word:not(.is-lit)').first();
    const stands = ratio(await ground(lit), await ground(unlit));
    if (process.env.RATIOS) console.log(`RATIO ${colorScheme} song word ${stands.toFixed(2)}`);
    expect(stands, `${colorScheme} song word`).toBeGreaterThanOrEqual(3);
    const [background, highlight] = await lit.evaluate((e) => {
      const probe = document.body.appendChild(document.createElement('i'));
      probe.style.cssText = 'forced-color-adjust: none; background: Highlight';
      const color = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return [getComputedStyle(e).backgroundColor, color];
    });
    expect(background).toBe(highlight);
  }
});

test(
  'a fix and the nudge are saved, a failed save is said with the words kept, and nothing covers the player',
  { tag: '@phone' },
  async ({ page }) => {
    test.slow();
    const { asked, song } = await setup(page);
    await heard(page, asked);
    const second = page.locator('.song__line').nth(1);

    // A word tap: its meaning, and that it's new.
    await second.getByRole('button', { name: 'قمر' }).click();
    const panel = page.getByRole('group', { name: 'This word' });
    await expect(panel).toContainText('moon');
    await expect(panel).toContainText('new');

    // A bad fix shows the server's words; a good one is kept and can be undone.
    await panel.getByRole('button', { name: 'Fix this word' }).click();
    // On the narrowest phone, with the longest word there is, all of the panel stays inside it.
    const size = page.viewportSize() ?? { width: 1280, height: 720 };
    await page.setViewportSize({ width: 320, height: 667 });
    expect(
      await panel.evaluate((el) => {
        const word = el.querySelector('.song__panel-ar') as Element;
        const was = word.textContent;
        word.textContent = 'م'.repeat(30);
        const { left, right } = el.getBoundingClientRect();
        const out = [...el.querySelectorAll('*')]
          .filter((c) => {
            const r = c.getBoundingClientRect();
            return r.left < left || r.right > right;
          })
          .map((c) => c.tagName);
        word.textContent = was;
        return out;
      }),
    ).toEqual([]);
    await page.setViewportSize(size);
    await panel.getByLabel('The word as you hear it').fill('x');
    await panel.getByRole('button', { name: 'Save fix' }).click();
    await expect(panel.getByRole('alert')).toHaveText(
      'A fix is one Arabic word of at most 30 letters.',
    );
    await expect(panel.getByLabel('The word as you hear it')).toHaveValue('x');
    await panel.getByLabel('The word as you hear it').fill('لا');
    await panel.getByRole('button', { name: 'Save fix' }).click();
    await expect(panel.getByRole('alert')).toHaveText('That’s 20 fixes today. Come back tomorrow.');
    await panel.getByLabel('The word as you hear it').fill('نجم');
    await panel.getByRole('button', { name: 'Save fix' }).click();
    await expect(second.getByRole('button', { name: 'نجم' })).toBeVisible();
    await expect(panel).toContainText('Fixed by a player.');
    await panel.getByRole('button', { name: 'Undo' }).click();
    await expect(second.getByRole('button', { name: 'قمر' })).toBeVisible();
    await expect(second.getByRole('button', { name: 'قمر' })).toBeFocused();
    expect(song.song_fixes).toEqual([]);

    // Checked below as a player has it: a line lit and a word's panel open.
    await page.evaluate(() => ((window as never as { __yt: { time: number } }).__yt.time = 5));
    await expect(second).toHaveClass(/is-lit/);
    await expect(page.getByRole('group', { name: 'This word' })).toContainText('moon');

    // The nudge is kept per song.
    await page.getByRole('button', { name: 'Later by half a second' }).click();
    await expect(page.getByLabel('Nudge in seconds')).toHaveText('+0.5 s');
    await expect.poll(() => song.songbook[0]?.nudge).toBe(0.5);

    // A burst of taps is one save, and a save that fails is said aloud.
    const saves: number[] = [];
    await page.route('**/rest/v1/rpc/set_song_nudge', (r) => {
      saves.push(r.request().postDataJSON().p_nudge);
      return r.fulfill({ status: 500, json: { message: 'down' } });
    });
    for (let i = 0; i < 3; i++)
      await page.getByRole('button', { name: 'Later by half a second' }).click();
    await expect(page.getByText('The timing couldn’t be saved.')).toBeVisible();
    expect(saves).toEqual([2]);

    // Nothing is drawn over the player, which is at least 200 x 200.
    const box = await page.locator('.song__video').boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(200);
    expect(box?.height).toBeGreaterThanOrEqual(200);
    expect(await overlaps(page)).toEqual([]);

    await fadesDone(page);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' '))}`)).toEqual([]);

    // Leaving at once still saves the last nudge: the clock stands still from here, so the save’s
    // 600 ms wait never ends on its own.
    await page.unroute('**/rest/v1/rpc/set_song_nudge');
    await page.clock.pauseAt(Date.now() + 60_000);
    await page.getByRole('button', { name: 'Later by half a second' }).click();
    await page.getByRole('button', { name: '← Caravanserai' }).click();
    await expect.poll(() => song.songbook[0]?.nudge).toBe(2.5);
  },
);

test('pasted lyrics that can’t be saved say why and are kept, and those that match change their lines', async ({
  page,
}) => {
  test.slow();
  // Matched to the Tarab lyrics, which a player’s own can still replace.
  const { asked } = await setup(page, false, 'tarab');
  await heard(page, asked);

  // The credit CC BY 4.0 asks for (ADR 0063): the dataset, its author and the license, linked.
  await expect(
    page.getByText(
      /^Heard by ear, then matched to lyrics from the Tarab dataset by Mo El-Haj \(CC BY 4\.0\)\./,
    ),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Tarab' })).toHaveAttribute(
    'href',
    'https://huggingface.co/datasets/drelhaj/Tarab',
  );
  await expect(page.getByRole('link', { name: 'CC BY 4.0' })).toHaveAttribute(
    'href',
    'https://creativecommons.org/licenses/by/4.0/',
  );
  await expect(
    page.locator('.song__small').filter({ hasText: 'matched to lyrics from' }),
  ).not.toContainText('may be wrong');
  const doubted = page.getByRole('button', { name: /وشمس \(unsure\)/ });
  await expect(doubted).toHaveCount(1);
  await expect(doubted).toHaveClass(/is-doubt/);
  await expect(page.getByRole('button', { name: /قمر/ })).not.toContainText('unsure');

  await page.getByRole('button', { name: 'I have the lyrics' }).click();
  const box = page.getByLabel('The lyrics, pasted here');
  await expect(box).toHaveAttribute('lang', 'ar');
  // Counted as the server counts, after NFKC: one ligature unfolds into 18 letters.
  await box.fill('ﷺ'.repeat(500));
  await expect(page.getByText('Too long: 8,000 letters at most.')).toBeVisible();
  // Too long is said, not cut off. In words, as lyrics are: one 8,001-letter word is slow to lay out.
  await box.fill('بيت '.repeat(2000) + 'ب');
  await expect(page.getByText('Too long: 8,000 letters at most.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save lyrics' })).toBeDisabled();

  // Errors keep the form open, with the text kept for another try.
  for (const [lyrics, says] of [
    ['other', 'Something went wrong on our side. Try again in a moment.'],
    ['limit', 'That’s 3 pastes in 2 days. Try again later.'],
  ] as const) {
    await box.fill(lyrics);
    await page.getByRole('button', { name: 'Save lyrics' }).click();
    await expect(page.getByRole('alert').filter({ hasText: says })).toBeVisible();
    await expect(box).toHaveValue(lyrics);
  }
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' '))}`)).toEqual([]);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(box).toBeHidden();
  await expect(page.getByRole('button', { name: 'I have the lyrics' })).toBeFocused();

  // Words that match nothing change nothing, and say so.
  await page.getByRole('button', { name: 'I have the lyrics' }).click();
  await box.fill('nothing');
  await page.getByRole('button', { name: 'Save lyrics' }).click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Those words didn’t match what’s sung, so nothing changed.' }),
  ).toBeVisible();

  // A match: one line changes, the song is no longer "heard by ear", and the button goes.
  await page.getByRole('button', { name: 'I have the lyrics' }).click();
  await box.fill('نجم وشمس');
  await page.getByRole('button', { name: 'Save lyrics' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: '1 line now uses your lyrics.' }),
  ).toBeVisible();
  await expect(page.locator('.song__line').nth(1)).toContainText('نجم');
  await expect(page.getByRole('button', { name: 'I have the lyrics' })).toBeHidden();
  expect(asked.filter((a) => a.op === 'paste')).toHaveLength(4);
});

/**
 * The line a kept line’s save says, on phones with text up to twice the size: with it or without
 * it everything you can press is in the same place, and it is read whole, on top of nothing.
 */
async function readsWholeAndMovesNothing(page: Page) {
  const size = page.viewportSize() ?? { width: 1280, height: 720 };
  // WebKit has no CDP to set the text size with, so Safari’s run checks normal text alone.
  const cdp = safari ? null : await page.context().newCDPSession(page);
  const text = async (percent: number) =>
    cdp?.send('Page.setFontSizes', { fontSizes: { standard: (16 * percent) / 100 } });
  const said = page.locator('.song__line .contract-paid');
  const words = (await said.textContent()) ?? '';
  for (const width of [320, 375, 412]) {
    await page.setViewportSize({ width, height: 667 });
    for (const percent of safari ? [100] : [100, 125, 150, 175, 200]) {
      await text(percent);
      for (const line of [words, '2 daily contracts done: +25 gold.']) {
        const got = await said.evaluate((p: HTMLElement, line) => {
          p.textContent = line;
          const controls = [...document.querySelectorAll('button, input, textarea, a, iframe')];
          const places = () =>
            controls.map((c) => {
              const r = c.getBoundingClientRect();
              return [r.x, r.y, r.width, r.height];
            });
          const shown = places();
          const me = p.getBoundingClientRect();
          const covered = controls.filter((c) => {
            const r = c.getBoundingClientRect();
            return r.left < me.right && r.right > me.left && r.top < me.bottom && r.bottom > me.top;
          }).length;
          const row = (p.closest('.song__line') as Element).getBoundingClientRect();
          p.style.display = 'none';
          const without = places();
          p.style.display = '';
          return {
            shown,
            without,
            covered,
            whole: p.scrollWidth <= p.clientWidth && me.bottom <= row.bottom,
            lines: Math.round(me.height / parseFloat(getComputedStyle(p).lineHeight)),
          };
        }, line);
        const at = `${width} wide, ${percent}%, “${line}” (${got.lines} lines)`;
        expect(got.shown, at).toEqual(got.without);
        expect(got.covered, at).toBe(0);
        expect(got.whole, at).toBe(true);
        // Never a word or two to a line.
        expect(got.lines, at).toBeLessThanOrEqual(3);
      }
    }
  }
  await said.evaluate((p, words) => (p.textContent = words), words);
  await text(100);
  await page.setViewportSize(size);
}

/**
 * Keeps the second line, on a narrow phone with large text. Only a line pressed makes room for
 * what its save may say, with the press; the words coming later move nothing, and a second tap
 * where the first was lands on nothing else.
 */
async function keepOnASmallPhone(page: Page) {
  const size = page.viewportSize() ?? { width: 1280, height: 720 };
  const cdp = safari ? null : await page.context().newCDPSession(page);
  const text = async (percent: number) =>
    cdp?.send('Page.setFontSizes', { fontSizes: { standard: (16 * percent) / 100 } });
  await page.setViewportSize({ width: 320, height: 667 });
  await text(200);
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route('**/rest/v1/rpc/save_session_on', async (route) => {
    await held;
    await route.fallback();
  });
  /** Each line’s blank room under its button. */
  const room = () =>
    page.locator('.song__keep').evaluateAll((rows) =>
      rows.map((row) => {
        const button = row.querySelector('button') as Element;
        return Math.round(
          row.getBoundingClientRect().height - button.getBoundingClientRect().height,
        );
      }),
    );
  await expect(page.locator('.song__keep')).toHaveCount(3);
  expect(await room()).toEqual([0, 0, 0]);
  const button = page.locator('.song__keep button').nth(1);
  await button.scrollIntoViewIfNeeded();
  const first = (await button.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  await button.click();
  await expect(button).toHaveText('Kept');
  expect(
    await button.evaluate((el, was) => {
      const x = was.x + was.width / 2;
      return [was.y + 4, was.y + was.height / 2, was.y + was.height - 4].filter((y) => {
        const hit = document.elementFromPoint(x, y)?.closest('button, a, input, textarea');
        return hit && hit !== el;
      });
    }, first),
  ).toEqual([]);
  // Only what has a size can be pressed: under load one of no height has been seen to come and go.
  const places = () =>
    page.locator('button, input, textarea, a').evaluateAll((all) =>
      all.flatMap((c) => {
        const r = c.getBoundingClientRect();
        return r.width && r.height ? [[r.x, r.y, r.width, r.height]] : [];
      }),
    );
  const before = await places();
  answer();
  await expect(page.getByText('Daily contract done: +10 gold.')).toBeVisible();
  expect(await places()).toEqual(before);
  const after = await room();
  expect([after[0], after[2]]).toEqual([0, 0]);
  // A long word in Latin letters breaks inside its line’s border, and the page stays put (#1413).
  const out = await page
    .locator('.song__line')
    .nth(1)
    .evaluate((row) =>
      [...row.querySelectorAll('.song__latin, .song__en')].flatMap((line) => {
        const was = line.textContent;
        line.textContent = 'mustashfayaatkum';
        const word = document.createRange();
        word.selectNodeContents(line);
        const [text, border] = [word.getBoundingClientRect(), row.getBoundingClientRect()];
        const past = Math.round(Math.max(text.right - border.right, border.left - text.left));
        const wide = document.documentElement.scrollWidth;
        line.textContent = was;
        return past > 0 || wide > 320
          ? [`${line.className}: ${past} px past the border, the page ${wide} px wide`]
          : [];
      }),
    );
  expect(out).toEqual([]);
  await text(100);
  await page.setViewportSize(size);
}

test('a kept line comes back as a card, is sung back, and its save says the contract it paid (#1414, 99)', async ({
  page,
}) => {
  test.slow();
  const { song } = await setup(page);
  const sent: { p_events: { kind: string }[]; p_reviews: { item: string; rating: number }[] }[] =
    [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_session_on')) sent.push(r.postDataJSON());
  });
  // A ready song of made-up lines, opened before.
  song.songs.push({
    video_id: ID,
    title: 'Made-up song',
    state: 'ready',
    source: 'lrclib',
    lines: [...LINES, { start: 8, end: 12, ar: 'نجمة بعيدة' }],
    explained: EXPLAINED,
    dialect: null,
  });
  song.songbook.push({ video_id: ID, opened_at: '2026-11-28T10:00:00Z', nudge: 0.5 });
  await page.route('**/api/song', (r) =>
    r.fulfill({ json: { state: 'ready', title: 'Made-up song' } }),
  );
  await page.goto('/caravanserai?open=song');
  await page.getByLabel('A YouTube link to a song in Arabic').fill(LINK);
  await page.getByRole('button', { name: 'Sing it' }).click();

  // Keep the second line. Its save pays a contract too, said beside it (the review’s result
  // below must then say only its own).
  await payContract(page);
  await keepOnASmallPhone(page);
  await readsWholeAndMovesNothing(page);
  await page.unroute('**/rest/v1/rpc/save_session_on');
  expect(song.songbook_lines).toEqual([{ video_id: ID, line: 1 }]);
  // Opening a song alone is no session: `song-open` goes in the save of the first kept line.
  await expect
    .poll(() => sent.map((s) => s.p_events.map((e) => e.kind)))
    .toEqual([['song-open', 'song-line-kept']]);

  // Its card: the player seeks to the line (less the nudge) and plays; one word is missing.
  await page.getByRole('button', { name: 'Sing back your kept lines' }).click();
  const line = page.locator('.song__ar');
  await expect(line).toContainText('____');
  const calls = () =>
    page.evaluate(() => (window as never as { __yt: { calls: unknown[][] } }).__yt.calls);
  await expect.poll(calls).toEqual(expect.arrayContaining([['seekTo', 3.5], ['play']]));
  const choices = page.locator('.arabic__choice');
  await expect(choices).toHaveCount(4);
  // The doubted word is shown marked, never the missing one.
  await expect(page.getByText('Some words may be wrong.')).toBeVisible();
  await expect(line.locator('.is-doubt')).toContainText('وشمس (unsure)');
  const answer = 'قمر';
  await expect(line.locator('span').first()).toHaveText('____');
  // A miss, then the answer: Hard.
  await choices.filter({ hasNotText: answer }).first().click();
  await expect(page.getByText('Not quite. Listen again and try once more.')).toBeVisible();
  await choices.filter({ hasText: answer }).click();
  await expect(page.getByText('Right this time.')).toBeVisible();
  await expect(line).not.toContainText('____');
  // Sing it back (#785): the faked transcript is judged here, heard or not, with no number.
  const forms: (string | null)[] = [];
  let heard = 'غنية ثانية';
  await page.route('**/api/understood', (r) => {
    const body = r.request().postData() ?? '';
    forms.push(/name="for"\r\n\r\nsong/.test(body) ? 'song' : null);
    return r.fulfill({ json: { text: heard, left: 29 } });
  });
  const sing = page.getByRole('button', { name: '🎙 Sing it' });
  const sungNote = async () => {
    // Each takes the other’s place: a player’s pause, or it is a double tap (#1412).
    await pastDoubleTap(page);
    await sing.click();
    await pastDoubleTap(page);
    await page.getByRole('button', { name: '■ Stop' }).click();
  };
  await sungNote();
  await expect(page.getByText('Not heard yet: try again')).toBeVisible();
  heard = 'قمر وشمس';
  await sungNote();
  await expect(page.getByText('Heard it', { exact: true })).toBeVisible();
  expect(forms).toEqual(['song', 'song']);
  await page.route('**/api/understood', (r) =>
    r.fulfill({ status: 429, json: { error: 'others-first' } }),
  );
  await sungNote();
  await expect(
    page.getByText(
      'Others are practicing too, and the last checks go to them first. Go on without a check, and try again later.',
    ),
  ).toBeVisible();
  expect(await overlaps(page)).toEqual([]);
  await fadesDone(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' '))}`)).toEqual([]);
  // On a small phone the video narrows with its card, and the page never slides sideways.
  await page.setViewportSize({ width: 320, height: 640 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(320);
  // YouTube's player needs 200 by 200.
  const video = await page.locator('.song__video').boundingBox();
  expect(Math.min(video?.width ?? 0, video?.height ?? 0)).toBeGreaterThanOrEqual(200);
  // From here: the save of the review pays a contract, and only that one.
  await payContract(page);
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText('Lines sung back right.')).toBeVisible();
  const said = page.getByText('Daily contract done: +10 gold.');
  await expect(said).toBeVisible();
  await movesNoButton(said);
  await expect
    .poll(() => sent.some((s) => s.p_events.some((e) => e.kind === 'song-review')))
    .toBe(true);
  const saved = sent.find((s) => s.p_events?.some((e) => e.kind === 'song-review'));
  expect(saved?.p_reviews).toMatchObject([{ item: `song:${ID}:1`, rating: 2 }]);
});

test('a review of kept lines under way asks before it is left (#1416)', async ({ page }) => {
  const { song } = await setup(page);
  keepLine(song);
  song.songbook_lines.push({ video_id: ID, line: 0 });
  await page.goto('/caravanserai?open=song');
  await page.getByRole('button', { name: 'Sing back your kept lines' }).click();
  const back = page.getByRole('button', { name: '← Caravanserai' });
  const asks = page.getByText(/go back again to leave/i);
  const choices = page.locator('.arabic__choice:not(:disabled)');
  const next = page.getByRole('button', { name: 'Next' });

  // One wrong or right pick on the first line is already something to lose.
  await choices.first().click();
  await back.click();
  await expect(asks).toBeVisible();
  // A second pick finishes the line, if the first was a miss.
  if (!(await next.isVisible())) await choices.first().click();
  await next.click();
  await expect(page.getByText('line 2 of 2')).toBeVisible();

  // Nothing picked on the second line: the first is still unsaved.
  await pastDoubleTap(page);
  await back.click();
  await expect(asks).toBeVisible();
});

test('a review that can’t save says it is kept, and the next lesson’s save sends it first (#1318)', async ({
  page,
}) => {
  // The singer’s player is past the letters: the scribe’s table needs a word of that lesson’s. One
  // word keeps the practice to picking a choice and reading aloud.
  const words = [lessonWord(1, 'بيت', 'house', 8)];
  const { song } = await setup(page, false, 'heard', ROAD, words);
  keepLine(song);
  let down = true;
  await page.route('**/rest/v1/rpc/save_session_on', (r) => (down ? r.abort() : r.fallback()));
  const through: SaveSessionArgs[] = [];
  page.on('requestfinished', (r) => {
    if (r.url().endsWith('/rpc/save_session_on')) through.push(r.postDataJSON() as SaveSessionArgs);
  });
  await page.goto('/caravanserai?open=song');
  await page.getByLabel('A YouTube link to a song in Arabic').fill(LINK);
  await page.getByRole('button', { name: 'Sing it' }).click();
  await page.getByRole('button', { name: 'Sing back your kept lines' }).click();
  const choice = page.locator('.arabic__choice').filter({ hasText: 'قمر' });
  const sing = async () => {
    await choice.click();
    await page.getByRole('button', { name: 'Next' }).click();
  };
  const warning = page.getByRole('alert');
  const notSaved = 'Not saved yet. It’s kept on this device, and Waymark tries again by itself.';
  await sing();
  await expect(warning).toHaveText(notSaved);

  // Opened again while it waits (#1318): the line isn't offered, and the page still says so. If it
  // is offered, it's sung again, so the count of saves below shows what that costs.
  await page.getByRole('button', { name: 'Back to the songbook' }).click();
  await page.getByRole('button', { name: 'Sing back your kept lines' }).click();
  await expect(choice.or(warning)).toBeVisible();
  const offeredAgain = await choice.isVisible();
  if (offeredAgain) await sing();
  await expect(warning).toHaveText(notSaved);

  // A lesson finished meanwhile: its save sends the kept review first.
  down = false;
  await playLesson(page, async () => {
    await page.getByRole('button', { name: '← Caravanserai' }).click();
    await openStation(page, 'Courtyard', /The scribe’s table/);
  });
  const reviewSaves = () =>
    through.filter((s) => s.p_events?.some((e) => e.kind === 'song-review'));
  // The lesson's own save is the one without it; it goes after what was held.
  await expect.poll(() => through.length - reviewSaves().length).toBe(1);
  expect(reviewSaves()).toHaveLength(1);
  expect(reviewSaves()[0]).toMatchObject({
    p_xp: 4,
    p_reviews: [{ item: `song:${ID}:1`, rating: 3 }],
    p_results: [{ item: `song:${ID}:1`, skill: 'listen' }],
  });
  expect(offeredAgain).toBe(false);
});

// The path #1311 was seen on: the next screen after the review is the hall, still offline.
test('after a review that can’t save, the Caravanserai’s “Try again” keeps it, and it is saved once (#1311)', async ({
  page,
}) => {
  const words = [lessonWord(1, 'بيت', 'house', 8)];
  const { song } = await setup(page, false, 'heard', ROAD, words);
  keepLine(song);
  await cantKeep(page); // only the page holds the round, so a way on that reloads loses it
  let noSaves = true;
  let offline = false;
  await page.route('**/rest/v1/**', (r) =>
    offline || (noSaves && r.request().url().endsWith('/rpc/save_session_on'))
      ? r.abort()
      : r.fallback(),
  );
  const tried: SaveSessionArgs[] = [];
  const received: SaveSessionArgs[] = [];
  const isSave = (url: string) => url.endsWith('/rpc/save_session_on');
  page.on('request', (r) => {
    if (isSave(r.url())) tried.push(r.postDataJSON() as SaveSessionArgs);
  });
  page.on('requestfinished', (r) => {
    if (isSave(r.url())) received.push(r.postDataJSON() as SaveSessionArgs);
  });
  await page.goto('/caravanserai?open=song');
  await page.getByRole('button', { name: 'Sing back your kept lines' }).click();
  await page.locator('.arabic__choice').filter({ hasText: 'قمر' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('alert')).toContainText('Not saved yet.');

  offline = true;
  await page.getByRole('button', { name: '← Caravanserai' }).click();
  // The database library asks again for a few seconds before it gives up: skip them.
  const unread = 'The inn’s ledger couldn’t be read.';
  await expect
    .poll(async () => {
      await page.clock.runFor(5_000);
      return page.getByText(unread).isVisible();
    })
    .toBe(true);
  await expectFailedCard(page, unread);

  offline = false;
  noSaves = false;
  await tryAgain(page).click();
  await playLesson(page, () => openStation(page, 'Courtyard', /The scribe’s table/));
  // The review that was waiting, then the lesson.
  await expect.poll(() => received.length).toBe(2);
  expect(received[0]?.p_session).toBe(tried[0]?.p_session);
  expect(received[0]?.p_reviews).toMatchObject([{ item: `song:${ID}:1` }]);
  expect(received[1]?.p_session).not.toBe(tried[0]?.p_session);
});

test('a server error on a kept line doesn’t blame your connection, and one is removed only after a confirm (#1412)', async ({
  page,
}) => {
  test.slow();
  const { song, asked } = await setup(page);
  await page.route('**/rest/v1/rpc/keep_song_line', (r) =>
    r.fulfill({ status: 500, json: { message: 'down' } }),
  );
  await heard(page, asked);
  await page.getByRole('button', { name: 'Keep this line' }).first().click();
  await expect(page.getByRole('alert')).toHaveText(
    'That line couldn’t be kept. Try again in a moment.',
  );
  // A line kept on another day, for a card to remove.
  song.songbook_lines.push({ video_id: ID, line: 1 });
  await page.getByRole('button', { name: 'Sing back your kept lines' }).click();
  const remove = page.getByRole('button', { name: 'Remove this line' });
  await remove.click();
  await page.getByRole('button', { name: 'Keep it' }).click(); // changed my mind
  // Focus goes back to the button that opened the question.
  await expect(remove).toBeFocused();
  await remove.click();
  await page.keyboard.press('Escape');
  await expect(remove).toBeFocused();
  expect(song.songbook_lines).toHaveLength(1); // neither “Keep it” nor Escape removes it
  await page.route('**/rest/v1/rpc/unkeep_song_line', (r) =>
    r.fulfill({ status: 500, json: { message: 'down' } }),
  );
  await remove.click();
  await page.getByRole('button', { name: 'Yes, remove it' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'The line couldn’t be removed. Try again in a moment.',
  );
  expect(song.songbook_lines).toHaveLength(1);
  await page.route('**/rest/v1/songbook_lines*', (r) =>
    r.fulfill({ status: 500, json: { message: 'down' } }),
  );
  await page.getByRole('button', { name: 'Back to the songbook' }).click();
  await page.getByRole('button', { name: 'Sing back your kept lines' }).click();
  // The database library asks again for a few seconds before it gives up: skip them.
  await expect
    .poll(async () => {
      await page.clock.runFor(5_000);
      return page.getByRole('alert').textContent();
    })
    .toBe('Your kept lines couldn’t be loaded. Go back and try again in a moment.');
  // The server is well again: the line goes.
  await page.unroute('**/rest/v1/songbook_lines*');
  await page.unroute('**/rest/v1/rpc/unkeep_song_line');
  await page.getByRole('button', { name: 'Back to the songbook' }).click();
  await page.getByRole('button', { name: 'Sing back your kept lines' }).click();
  await remove.click();
  await page.getByRole('button', { name: 'Yes, remove it' }).click();
  await expect(page.getByText('No kept lines are due. Come back later.')).toBeVisible();
  expect(song.songbook_lines).toEqual([]);
});
