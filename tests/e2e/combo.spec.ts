import type { Locator, Page } from '@playwright/test';
import { expect, lineEndsSoon, test } from './fixtures.ts';
import {
  deckWord,
  GREETINGS,
  lessonWord,
  listenForAudio,
  pathWord,
  played,
  signedIn,
  type Extras,
  type SaveSessionArgs,
} from './fake-supabase.ts';
import { openStation } from './inn.ts';
import { lettersUpTo } from '../../src/subjects/arabic/letters.ts';
import { PHRASE_SETS, phrasesOf } from '../../src/subjects/arabic/phrases/sets.ts';
import { SLATE_IDS } from '../../src/subjects/arabic/ranks.ts';
import { REVIEWS } from '../../src/subjects/arabic/words.ts';
import { MORSE_CHARS } from '../../src/subjects/morse/code.ts';
import { openWords } from '../../src/subjects/morse/words.ts';
import { watchWords } from '../../src/subjects/morse/words/nightWatch.ts';
import { pickRound } from '../../src/subjects/morse/words/drill.ts';
import hearList from '../../content/arabic/hear-sentences.json' with { type: 'json' };

// The combo bonus in the eight activities that mark each answer at once (#570): 5 right in a row
// shows "Combo ×1" and pays 2 XP, in the XP shown and in the XP saved.

/** The sessions sent to be saved. */
function saves(page: Page) {
  const sent: SaveSessionArgs[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_session_on')) sent.push(r.postDataJSON() as SaveSessionArgs);
  });
  return sent;
}

/**
 * With an answer's verdict up: `here` is the run's fifth right answer, which shows the mark where
 * a screen reader hears it; no other answer shows one. Soft, so the round still reaches its XP.
 */
async function mark(page: Page, here: boolean) {
  if (!here) return expect(page.getByText(/Combo ×/)).toHaveCount(0);
  await expect
    .soft(page.locator('[aria-live="polite"], [role="status"]').getByText('Combo ×1'), 'the mark')
    .toBeVisible({ timeout: 2000 });
}

/** The result's XP and the saved session's are the same number. */
async function paid(page: Page, sent: SaveSessionArgs[], region: string, xp: number) {
  await expect.poll(() => sent.length).toBe(1);
  expect.soft(sent[0]?.p_xp, 'XP saved').toBe(xp);
  await expect
    .soft(page.getByRole('region', { name: region }).getByText(`+${xp} XP`), 'XP on the result')
    .toBeVisible({ timeout: 2000 });
}

/** By the keyboard: taps this fast would be taken for a double tap's second half. */
async function press(button: Locator) {
  await expect(button).toBeEnabled();
  await button.press('Enter');
}
const next = (page: Page) => press(page.getByRole('button', { name: 'Next', exact: true }));

test('the Echo Well: a miss starts the run over, a skip doesn’t break it', async ({ page }) => {
  // Ten words that all begin with ḥ, so the first choice is always right and the second wrong.
  const rows = 'حسك حشك حسن حكم حشم حسب حسد حبل حلم حمل'.split(' ').map((arabic, i) => {
    const row = pathWord(i + 1, arabic, `word ${i + 1}`);
    return { ...row, data: { ...row.data, pronunciation: 'ɧask' } };
  });
  const sent = saves(page);
  await signedIn(page, [], [], { lesson: 2 }, rows);
  let broken = false;
  await page.route('**/storage/v1/object/sign/private-media/**', (route) =>
    broken && route.request().method() === 'GET' ? route.abort() : route.fallback(),
  );
  await page.goto('/caravanserai?open=echo');
  await page.getByRole('button', { name: 'Listen' }).click();
  const choices = page.getByRole('group', { name: 'Choices' }).getByRole('button');
  // Right, Miss, Skip. The fifth right after the miss is the eighth question.
  const round = 'RMRRSRRRRR';
  for (const [i, what] of [...round].entries()) {
    await expect(page.getByText(`Which sound? · ${i + 1} of 10`)).toBeVisible();
    if (what === 'S') {
      const skip = page.getByRole('button', { name: 'Skip it' });
      await expect(skip).toBeVisible();
      broken = false;
      await press(skip);
      continue;
    }
    await press(choices.nth(what === 'M' ? 1 : 0));
    await expect(page.getByText(what === 'M' ? /^Not quite/ : 'Right!')).toBeVisible();
    await mark(page, i === 7);
    // The next question's recording is the one that fails.
    broken = round[i + 1] === 'S';
    await next(page);
  }
  await expect(page.getByText('Round done')).toBeVisible();
  await paid(page, sent, 'The echo well', 8 + 2);
});

test('Hear it: a sentence counts when both parts are right', async ({ page }) => {
  const ids = (hearList.items[0]?.data.sentences ?? [])
    .filter((s) => s.chapter <= 7)
    .slice(0, 8)
    .map((s) => s.deck);
  expect(ids).toHaveLength(8);
  const words = 'باب بيت تين بنت نبي يابا تبن حبل ورد قمر شمس بحر نهر جبل سهل نجم'.split(' ');
  words.push(...'كلب قط ديك فيل أسد دب ذئب ثور'.split(' '));
  const lines = ids.map((id, i) => ({
    ...deckWord(i + 1, words.slice(i * 3, i * 3 + 3).join(' '), `meaning number ${i + 1}`),
    item_id: id,
  }));
  const sent = saves(page);
  await listenForAudio(page);
  await signedIn(page, [], [], { words: { chapter: 7 } }, lines);
  await page.goto('/caravanserai?open=echo');
  await page.getByRole('button', { name: 'Hear sentences' }).click();
  const meanings = page.getByRole('group', { name: 'Meanings' }).getByRole('button');
  const bank = page.getByRole('group', { name: 'Words' });
  for (let i = 0; i < 8; i++) {
    await expect(page.getByText(`Hear it · ${i + 1} of 8`)).toBeVisible();
    await expect(meanings.first()).toBeEnabled();
    const n = Number((await played(page)).at(-1)?.match(/w(\d+)\.mp3/)?.[1]);
    await press(page.getByRole('button', { name: `meaning number ${n}`, exact: true }));
    await expect(page.getByText('Right!', { exact: true })).toBeVisible();
    // Half an answer is not one yet.
    await mark(page, false);
    const said = words.slice((n - 1) * 3, n * 3);
    // The second sentence: the meaning right, the words backwards.
    for (const w of i === 1 ? [...said].reverse() : said)
      await press(bank.getByRole('button', { name: w, exact: true }));
    await expect(
      page.getByText(i === 1 ? 'Some words are out of place.' : 'Every word in its place!'),
    ).toBeVisible();
    await mark(page, i === 6);
    await next(page);
  }
  await expect(page.getByText('Hear it · done')).toBeVisible();
  await paid(page, sent, 'The echo well', 8 * 3 + 2);
});

test('the coffee corner: the mark by ear, the XP with the round', async ({ page }) => {
  const set = PHRASE_SETS[0];
  if (!set) throw new Error('no phrase set');
  const phrases = phrasesOf(
    set,
    GREETINGS.map((r) => ({ ...r, id: r.item_id })) as unknown as Parameters<typeof phrasesOf>[1],
  );
  const sent = saves(page);
  await listenForAudio(page);
  // Every phrase met before: straight to practice.
  await signedIn(page, [], [], { phrasesMet: phrases.map((p) => p.id) }, GREETINGS);
  await page.goto('/caravanserai');
  await openStation(page, 'Common room', /Coffee corner/);
  await page.getByRole('button', { name: 'Practice' }).click();
  const choices = page.getByRole('group', { name: 'Choices' }).getByRole('button');
  const count = phrases.length;
  for (let i = 0; i < count; i++) {
    await expect(page.getByText(`Understand · ${i + 1} of ${count}`)).toBeVisible();
    await expect(choices.first()).toBeEnabled();
    const path = (await played(page)).at(-1);
    const meaning = phrases.find((p) => p.audio === path)?.meaning;
    expect(meaning, `a phrase for ${path}`).toBeTruthy();
    // Right, a miss, five right, then the rest wrong: one combo after the miss, and the set
    // isn't passed.
    const right = i < 7 && i !== 1;
    const offered = await choices.allTextContents();
    const pick = right ? meaning : offered.find((c) => c !== meaning);
    // Exactly: “Peace” is inside another choice too.
    const choice = page.getByRole('group', { name: 'Choices' });
    await press(choice.getByRole('button', { name: pick, exact: true }));
    await expect(page.getByText(right ? 'Right!' : /^Not quite/)).toBeVisible();
    await mark(page, i === 6);
    await next(page);
  }
  for (let i = 0; i < count; i++) {
    await expect(page.getByText(`Say it · ${i + 1} of ${count}`)).toBeVisible();
    await press(page.getByRole('button', { name: 'Not yet' }));
  }
  await expect(page.getByText('Coffee corner · done')).toBeVisible();
  await paid(page, sent, 'Coffee corner', 6 * 2 + 2);
});

test('Spell it: a second try counts, and the mark fits a 320 px phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const rows = (
    [
      ['بيت', 'house'],
      ['تين', 'figs'],
      ['أنا', 'I'],
      ['بنت', 'girl'],
      ['نبي', 'prophet'],
      ['يابا', 'dad'],
      ['تبن', 'hay'],
      ['باب', 'door'],
      ['بابا', 'pope'],
    ] as const
  ).map(([arabic, english], i) => lessonWord(i + 1, arabic, english));
  const glosses = REVIEWS.find((r) => r.lesson === 1)?.words ?? [];
  const sent = saves(page);
  await signedIn(page, [], [], { lesson: 8, done: true, met: SLATE_IDS, sessions: 9 }, rows);
  await page.goto('/caravanserai?open=write');
  await page.getByRole('button', { name: 'Spell it' }).click();
  const box = page.getByRole('textbox', { name: 'Your spelling, in Arabic' });
  const spell = async (text: string) => {
    await box.fill(text);
    await box.press('Enter');
  };
  for (let i = 0; i < 8; i++) {
    await expect(page.getByText(`Spell it · word ${i + 1} of 8`)).toBeVisible();
    const heading = (await page.getByRole('heading', { level: 2 }).textContent()) ?? '';
    const meaning = heading.replace(/^Spell “|”$/g, '');
    const word = (rows[glosses.findIndex((w) => w.gloss === meaning)]?.data as { arabic: string })
      .arabic;
    if (i === 2) {
      await spell('ككك');
      await expect(page.getByText(/^Not quite/)).toBeVisible();
      await mark(page, false);
    }
    await spell(word);
    await expect(page.getByText(i === 2 ? 'Right this time.' : 'Right!')).toBeVisible();
    await mark(page, i === 4);
    if (i === 4)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        320,
      );
    await next(page);
  }
  await expect(page.getByText('Spell it · done')).toBeVisible();
  await paid(page, sent, 'Spell it', 8 * 4 + 2);
});

/** The faint guide letter's ink, as short level strokes (fractions of the pad). */
const guideStrokes = (pad: Locator) =>
  pad.evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data ?? [];
    const out: { from: number; to: number; y: number }[] = [];
    // Rows 8 px apart under a 22 px pen leave no gap.
    for (let y = 0; y < c.height; y += 8) {
      let from = -1;
      for (let x = 0; x <= c.width; x++) {
        const on = x < c.width && (d[(y * c.width + x) * 4 + 3] ?? 0) > 0;
        if (on && from < 0) from = x;
        if (!on && from >= 0) {
          out.push({ from: from / c.width, to: (x - 1) / c.width, y: y / c.height });
          from = -1;
        }
      }
    }
    return out;
  });

test('the slate: five good shapes in a row', async ({ page }) => {
  test.setTimeout(60_000);
  const met = lettersUpTo(1).map((l) => l.id);
  const sent = saves(page);
  await signedIn(page, [], [], { lesson: 1, streak: 0, met, done: false, sessions: 1 });
  await page.goto('/caravanserai?open=write');
  let strokes: Awaited<ReturnType<typeof guideStrokes>> = [];
  for (let i = 0; i < 10; i++) {
    const tracing = i % 2 === 0;
    const pad = page.getByLabel(tracing ? 'Trace the letter here' : 'Write the letter here');
    await expect(pad).toBeVisible();
    await pad.scrollIntoViewIfNeeded();
    // The guide is drawn once its font has loaded. Writing from memory reuses it.
    if (tracing) {
      await expect.poll(async () => (await guideStrokes(pad)).length).toBeGreaterThan(0);
      strokes = await guideStrokes(pad);
    }
    const at = await pad.boundingBox();
    if (!at) throw new Error('no pad');
    // Six shapes right, then a lone dot in the corner: one combo.
    const good = i < 6;
    for (const s of good ? strokes : [{ from: 0.03, to: 0.03, y: 0.03 }]) {
      await page.mouse.move(at.x + s.from * at.width, at.y + s.y * at.height);
      await page.mouse.down();
      await page.mouse.move(at.x + s.to * at.width, at.y + s.y * at.height);
      await page.mouse.up();
    }
    await page.getByRole('button', { name: 'Check' }).click();
    const verdict = page.locator('.arabic__feedback p').first();
    if (good) await expect(verdict).toHaveText('Good shape!');
    else await expect(verdict).not.toHaveText('Good shape!');
    await mark(page, i === 4);
    await next(page);
  }
  await expect(page.getByText('The slate · done')).toBeVisible();
  await paid(page, sent, 'The slate', 6 * 4 + 2);
});

// A stand-in for YouTube's player: ready at once, and it plays nothing.
const FAKE_YT = `
window.YT = { Player: class {
  constructor(el, o) { setTimeout(o.events.onReady, 0); }
  getCurrentTime() { return 0; } seekTo() {} playVideo() {} pauseVideo() {} destroy() {}
} };
window.onYouTubeIframeAPIReady();
`;

test('Sing it back: five cards in a row', async ({ page }) => {
  const video = 'abcdefghijk';
  const lines = ['بيت كبير', 'قمر منير', 'بحر ازرق', 'نجمة بعيدة', 'ورد احمر', 'جبل عالي'];
  const song: NonNullable<Extras['song']> = {
    songs: [
      {
        video_id: video,
        title: 'Made-up song',
        state: 'ready',
        source: 'lrclib',
        lines: lines.map((ar, i) => ({ start: i * 4, end: i * 4 + 4, ar })),
        explained: [],
        dialect: null,
      },
    ],
    songbook: [{ video_id: video, opened_at: '2026-11-28T10:00:00Z', nudge: 0 }],
    songbook_lines: lines.map((_, line) => ({ video_id: video, line })),
    song_fixes: [],
  };
  await page.route('**/iframe_api', (r) =>
    r.fulfill({ contentType: 'text/javascript', body: FAKE_YT }),
  );
  const sent = saves(page);
  const road = { lesson: 8, done: true, words: { chapter: 6, trials: [2, 3, 4, 5] } };
  await signedIn(page, [], [], road, [], { song });
  await page.goto('/caravanserai?open=song');
  await page.getByRole('button', { name: 'Sing back your kept lines' }).click();
  const written = page.locator('.song__ar');
  const choices = page.locator('.arabic__choice');
  for (let i = 0; i < 6; i++) {
    await expect(page.getByText(`line ${i + 1} of 6`)).toBeVisible();
    const shown = (await written.textContent()) ?? '';
    const line = lines.find((l) => l.split(' ').some((w) => shown.includes(w))) ?? '';
    const answer = line.split(' ').find((w) => !shown.includes(w)) ?? '';
    // The second card takes two tries, and counts.
    if (i === 1) {
      await press(choices.filter({ hasNotText: answer }).first());
      await expect(page.getByText(/^Not quite\. Listen again/)).toBeVisible();
      await mark(page, false);
    }
    await press(choices.filter({ hasText: answer }));
    await expect(page.getByText(i === 1 ? 'Right this time.' : 'Right!')).toBeVisible();
    await mark(page, i === 4);
    await next(page);
  }
  await expect(page.getByText('Lines sung back right.')).toBeVisible();
  await paid(page, sent, 'Sing it back', 6 * 4 + 2);
});

// The tower: the first 24 characters, so both the word rounds and the rush are open.
const KOCH = [...'KMURESNAPTLWI.JZ=FOY,VG5'];
const TOWER = { unlocked: KOCH.length, met: KOCH, trials: [1, 2] };
/** From here the page's chance always comes out the same: which words, which callsigns. */
const noChance = (page: Page) =>
  page.evaluate(() => {
    Math.random = () => 0;
  });

test('the tower’s word round: five words in a row', async ({ page }) => {
  await lineEndsSoon(page, 0.2);
  const sent = saves(page);
  await signedIn(page, [], [], TOWER);
  await page.goto('/signal-tower?open=words');
  const words = pickRound(openWords(KOCH), [], new Set(), () => 0, 10);
  expect(words).toHaveLength(10);
  await noChance(page);
  await page.getByRole('button', { name: 'Start a round' }).click();
  for (const [i, word] of words.entries()) {
    const typing = page.getByText(`Word ${i + 1} of 10 · type what you heard`);
    await expect(typing).toBeVisible();
    // The second word is heard again: half the rating, but right, as its XP counts.
    if (i === 1) {
      await page.getByRole('button', { name: 'AGN: hear it again' }).click();
      await expect(typing).toBeVisible();
    }
    // Six right, then each with a letter too many.
    const text = word.text.toUpperCase().replace(/[^A-Z0-9]/g, '') + (i < 6 ? '' : 'K');
    for (const key of text) await page.keyboard.press(key);
    await page.keyboard.press('Enter');
    await expect(page.locator('.words__verdict')).toHaveText(i < 6 ? /^Right/ : /^You copied/);
    await mark(page, i === 4);
    if (i === 4) {
      const combo = page.locator('.combo-mark');
      await expect(combo).toHaveCSS('margin-bottom', '0px');
      const box = await page.locator('.words__answer').boundingBox();
      const at = await combo.boundingBox();
      expect((at?.y ?? 0) - ((box?.y ?? 0) + (box?.height ?? 0)), 'space above').toBeCloseTo(8, 0);
    }
    await page.keyboard.press('Enter');
  }
  await expect(page.getByText('Round finished')).toBeVisible();
  await paid(page, sent, 'The Codebook', 6 * 2 + 2);
});

test('the callsign rush: five calls in a row', async ({ page }) => {
  // A whole rush of 25 calls: the short one of the tests has only 3.
  test.setTimeout(60_000);
  await lineEndsSoon(page, 0.2);
  const sent = saves(page);
  await signedIn(page, [], [], TOWER);
  await page.goto('/signal-tower?open=words');
  await noChance(page);
  await page.getByRole('button', { name: 'Start the rush' }).click();
  const kicker = (i: number) => page.getByText(new RegExp(`^Call ${i} of 25 · .* type the call$`));
  for (let i = 1; i <= 25; i++) {
    await expect(kicker(i)).toBeVisible();
    // With no chance in it every call is K5K. Six copied right, then none.
    for (const key of i <= 6 ? 'K5K' : 'M') await page.keyboard.press(key);
    await page.keyboard.press('Enter');
    if (i === 25) break;
    await expect(page.locator('.words__flash')).toHaveText(
      i <= 6 ? 'K5K ✓ faster' : 'K5K: you copied M · slower',
    );
    // A call's mark comes with the line that says it was right, over the next call.
    if (i <= 7) await mark(page, i === 5);
  }
  await expect(page.getByText('Rush finished')).toBeVisible();
  await paid(page, sent, 'The Codebook', Math.round(6 * 0.8) + 2);
});

test('the Night Watch has no combo', async ({ page }) => {
  await lineEndsSoon(page, 0.2);
  const all = { ...TOWER, unlocked: MORSE_CHARS.length, met: [...MORSE_CHARS] };
  await signedIn(page, [], [], all);
  await page.goto('/signal-tower?open=watch');
  const words = watchWords(() => 0);
  await noChance(page);
  await page.getByRole('button', { name: 'Keep the watch' }).click();
  for (const word of words.slice(0, 5)) {
    await expect(page.getByText(/type what you heard/)).toBeVisible();
    for (const key of word.text.toUpperCase().replace(/[^A-Z0-9]/g, ''))
      await page.keyboard.press(key);
    await page.keyboard.press('Enter');
    await expect(page.locator('.words__verdict')).toHaveText(/^Right/);
    await mark(page, false);
    await page.keyboard.press('Enter');
  }
});

// No key moves under a finger when a result or the mark comes: at the app’s own text size (its
// root is 112.5%, left alone), and larger, where the mark takes its own line.
for (const [width, height, root] of [
  [320, 568, null],
  [360, 740, null],
  [412, 915, null],
  [1280, 800, null],
  [320, 568, 168.75],
  [412, 915, 225],
] as const)
  test(`the rush’s keys hold still: ${width} px, ${root ?? 'the app’s'} text`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await lineEndsSoon(page, 0.2);
    await signedIn(page, [], [], TOWER);
    await page.goto('/signal-tower?open=words');
    // With this chance every call is six long: 5G5GGG.
    await page.evaluate(() => {
      Math.random = () => 0.99;
    });
    await page.getByRole('button', { name: 'Start the rush' }).click();
    if (root) await page.addStyleTag({ content: `:root { font-size: ${root}% !important }` });
    await page.evaluate(() => document.fonts.ready);
    const key = page.locator('.lesson__pad').getByRole('button', { name: 'K', exact: true });
    const flash = page.locator('.words__flash');
    const ready = (i: number) =>
      expect(page.getByText(new RegExp(`^Call ${i} of 25 · .* type the call$`))).toBeVisible();
    /**
     * How far the K key is under the last call’s row (the line over the row may wrap as the
     * score grows, as it always has), and how tall that call’s line is.
     */
    const look = async () => ({
      key: await key.evaluate(
        (el) =>
          el.getBoundingClientRect().top -
          (document.querySelector('.words__last')?.getBoundingClientRect().top ?? 0),
      ),
      line: (await flash.count()) ? ((await flash.boundingBox())?.height ?? 0) : 0,
    });
    await ready(1);
    const places = [await look()];
    // A miss, five right (the mark), a miss.
    for (let i = 1; i <= 7; i++) {
      const miss = i === 1 || i === 7;
      for (const k of miss ? 'M' : '5G5GGG') await page.keyboard.press(k);
      await page.keyboard.press('Enter');
      await expect(flash).toHaveText(miss ? '5G5GGG: you copied M · slower' : '5G5GGG ✓ faster');
      await ready(i + 1);
      await mark(page, i === 6);
      places.push(await look());
      if (i === 6 && !root) {
        // The widest call there is still has the mark beside it.
        await flash.evaluate((p) => (p.textContent = 'WW5WWW ✓ faster'));
        const line = await flash.boundingBox();
        const combo = await page.locator('.combo-mark').boundingBox();
        expect
          .soft(combo?.y, 'beside the line')
          .toBeLessThan((line?.y ?? 0) + (line?.height ?? 0) - 4);
      }
    }
    // A miss’s longer line may wrap, as it always has: what it adds is taken off.
    const one = places[2]?.line ?? 0;
    const tops = places.map((p) => Math.round(p.key - Math.max(0, p.line - one)));
    // Beside the mark, the first result still brings its line, as it did before the combo.
    const held = root ? tops : tops.slice(1);
    expect(held).toEqual(held.map(() => held[0]));
  });
