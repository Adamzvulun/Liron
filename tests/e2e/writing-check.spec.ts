import type { Locator, Page } from '@playwright/test';
import own from '../../content/arabic/own-sentences.json' with { type: 'json' };
import questline from '../../content/arabic/questline.json' with { type: 'json' };
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { goesOnIn, speck } from './writing-pad.ts';

// Writing by hand (#1848): letters drawn as a person draws them, one line down the middle of
// each stroke, not the font's filled shape. From memory, where and how big don't matter.

/** One stroke of the pen, as points on the 320 px pad; a single point is a dot (a tap). */
type Stroke = [number, number][];

// Each fitted to the letter in the app's font, drawn where its guide stands.
const ALIF: Stroke[] = [
  [
    [157, 88],
    [160, 125],
    [162, 180],
    [163, 238],
  ],
];
/** ب without its dot: down the right tooth, along the flat boat, up the left end. */
const BOAT: Stroke[] = [
  [
    [224, 90],
    [232, 112],
    [234, 135],
    [226, 150],
    [200, 162],
    [165, 171],
    [130, 173],
    [103, 165],
    [87, 148],
    [83, 128],
    [85, 110],
  ],
];
const BEH: Stroke[] = [...BOAT, [[153, 224]]];
/** ن: down the tooth, round the deep bowl, up the left end, then the dot above. */
const NOON: Stroke[] = [
  [
    [207, 120],
    [213, 150],
    [215, 178],
    [206, 205],
    [185, 226],
    [155, 236],
    [127, 231],
    [111, 212],
    [108, 190],
    [110, 172],
    [114, 160],
  ],
  [[155, 97]],
];
/** The finale's stranger, نور: noon joined to waw, then reh, then the dot. */
const NUR: Stroke[] = [
  [
    [276, 115],
    [283, 160],
    [276, 196],
    [250, 206],
    [213, 208],
    [210, 165],
    [196, 137],
    [180, 126],
    [163, 140],
    [151, 168],
    [153, 196],
    [175, 207],
    [213, 209],
    [214, 220],
    [205, 240],
    [185, 254],
    [160, 258],
    [137, 245],
  ],
  [
    [80, 124],
    [93, 160],
    [102, 195],
    [94, 226],
    [70, 249],
    [42, 257],
    [20, 242],
  ],
  [[265, 78]],
];
/** Another name, رنا: reh, then noon joined to alif, then the dot. */
const RANA: Stroke[] = [
  [
    [244, 128],
    [240, 150],
    [257, 195],
    [250, 224],
    [230, 243],
    [205, 252],
    [182, 243],
  ],
  [
    [160, 120],
    [167, 175],
    [158, 197],
    [130, 204],
    [100, 202],
    [85, 188],
    [81, 140],
    [76, 55],
  ],
  [[149, 83]],
];

/** The same writing `size` times as big, its middle moved to `x`, `y`: never off the pad here. */
function at(strokes: Stroke[], size: number, x: number, y: number): Stroke[] {
  const all = strokes.flat();
  const mid = (i: 0 | 1) =>
    (Math.min(...all.map((p) => p[i])) + Math.max(...all.map((p) => p[i]))) / 2;
  const [cx, cy] = [mid(0), mid(1)];
  return strokes.map((s) => s.map(([a, b]) => [x + (a - cx) * size, y + (b - cy) * size]));
}

/** Points every 5 px along a stroke, as a finger's moves come. */
const along = (s: Stroke): Stroke =>
  s.flatMap(([x, y], i) => {
    const prev = s[i - 1];
    if (!prev) return [[x, y]];
    const n = Math.ceil(Math.hypot(x - prev[0], y - prev[1]) / 5);
    return Array.from({ length: n }, (_, j): [number, number] => [
      prev[0] + ((x - prev[0]) * (j + 1)) / n,
      prev[1] + ((y - prev[1]) * (j + 1)) / n,
    ]);
  });

/** A little unsteady over the guide: a 5° slant, a 4 px wobble, 4 px off to one side. */
function unsteady(strokes: Stroke[]): Stroke[] {
  const slant = (5 * Math.PI) / 180;
  return strokes.map((s) =>
    along(s).map(([x, y], i) => {
      const wobble = 4 * Math.sin(i / 2);
      const [dx, dy] = [x - 160, y - 160];
      return [
        160 + dx * Math.cos(slant) - dy * Math.sin(slant) + wobble + 4,
        160 + dx * Math.sin(slant) + dy * Math.cos(slant) + wobble,
      ];
    }),
  );
}

/** Writes on the pad and asks for the verdict: a finger on the phone, a mouse on the computer. */
async function write(page: Page, pad: Locator, strokes: Stroke[], finger: boolean) {
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  if (!box) throw new Error('no pad');
  const cdp = finger ? await page.context().newCDPSession(page) : null;
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
    cdp?.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
  for (const stroke of strokes) {
    const [first, ...rest] = along(stroke).map(([x, y]) => ({
      x: box.x + (x * box.width) / 320,
      y: box.y + (y * box.height) / 320,
    }));
    if (!first) continue;
    if (cdp) {
      await touch('touchStart', first);
      for (const p of rest) await touch('touchMove', p);
      await touch('touchEnd');
    } else {
      await page.mouse.move(first.x, first.y);
      await page.mouse.down();
      for (const p of rest) await page.mouse.move(p.x, p.y);
      await page.mouse.up();
    }
  }
  await cdp?.detach();
  await page.getByRole('button', { name: 'Check' }).click();
}

const MEANING = new Map(own.items.map((i) => [i.data.arabic, i.data.english]));
const regulars = questline.items.filter((i) => i.type === 'regular');
/** Everything before the finale done; with Math.random at 0 the stranger is نور. */
const storyteller = {
  lesson: 8,
  done: true,
  guest: true,
  ranks: ['guest', 'traveler', 'neighbor', 'friend', 'local', 'storyteller'],
  words: {
    met: own.items.map((i) => i.data.word),
    chapter: regulars.length + 1,
    done: true,
    trials: regulars.map((r) => r.data.number),
  },
  chat: { name: 'Sami', hebrew: false },
};

/** A tap cleared away, then a palm that stays down while a pen writes: none of it may count. */
async function penOverPalm(page: Page, pad: Locator, strokes: Stroke[]) {
  await write(page, pad, [[[40, 40]]], false);
  await page.getByRole('button', { name: 'Clear' }).click();
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  if (!box) throw new Error('no pad');
  const on = ([x, y]: [number, number]) => ({
    x: box.x + (x * box.width) / 320,
    y: box.y + (y * box.height) / 320,
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [on([40, 270])] });
  const pen = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', p: [number, number]) =>
    cdp.send('Input.dispatchMouseEvent', {
      type,
      ...on(p),
      button: 'left',
      buttons: type === 'mouseReleased' ? 0 : 1,
      clickCount: 1,
      pointerType: 'pen',
    });
  for (const stroke of strokes) {
    const [first, ...rest] = along(stroke) as [[number, number], ...[number, number][]];
    await pen('mousePressed', first);
    for (const p of rest) await pen('mouseMoved', p);
    await pen('mouseReleased', rest.at(-1) ?? first);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.getByRole('button', { name: 'Check' }).click();
}

test(
  'the slate: a letter written by hand passes wherever and however big; a wrong one says why (#1848)',
  { tag: '@phone' },
  async ({ page, browserName }, testInfo) => {
    const finger = testInfo.project.name === 'phone' && browserName === 'chromium';
    // Two letters met, so the session asks ب and ن, in either order.
    const met = ['letter:beh', 'letter:noon'];
    await signedIn(page, [], [], { lesson: 1, streak: 0, met, done: false, sessions: 1 });
    await page.goto('/caravanserai?open=write');
    const feedback = page.locator('.arabic__feedback');
    const verdict = feedback.locator('p').first();
    const clear = page.getByRole('button', { name: 'Clear' });
    const next = page.getByRole('button', { name: 'Next' });

    for (let i = 1; i <= 2; i++) {
      await expect(page.getByText(`letter ${i} of 2 · trace it`)).toBeVisible();
      const beh = (await page.locator('.arabic__bridge').innerText()).includes('bāʾ');
      const letter = beh ? BEH : NOON;

      const guide = page.getByLabel('Trace the letter here');
      // On ن in Chromium, the one browser that can send a palm and a pen at once: the dot rests
      // on the bottom of the bowl, which only the pad's strokes can tell from the bowl.
      if (!beh && browserName === 'chromium')
        await penOverPalm(page, guide, unsteady([NOON[0] as Stroke, [[155, 216]]]));
      else await write(page, guide, unsteady(letter), finger);
      await expect.soft(verdict, `tracing ${beh ? 'ب' : 'ن'}, unsteady`).toHaveText('Good shape!');
      await next.click();

      await expect(page.getByText(`letter ${i} of 2 · from memory`)).toBeVisible();
      const pad = page.getByLabel('Write the letter here');
      if (beh) {
        // On a small phone “Next” is there with the whole of its focus ring (#1945): after a short
        // miss and after the longest, on a page the player hasn’t scrolled.
        const size = page.viewportSize() ?? { width: 1280, height: 720 };
        await page.setViewportSize({ width: 360, height: 640 });
        const ringFits = async (after: string) => {
          await expect(feedback).toBeVisible();
          const under = await next.evaluate((b) => innerHeight - b.getBoundingClientRect().bottom);
          // The ring reaches 6 px past its button (button.css).
          expect.soft(under, `px under “Next” after ${after}`).toBeGreaterThanOrEqual(6);
        };
        await page.evaluate(() => scrollTo(0, 0));
        await speck(pad);
        await page.getByRole('button', { name: 'Check' }).click();
        await ringFits('a speck');
        await pastDoubleTap(page);
        await clear.click();
        await expect(feedback).toHaveCount(0);
        await page.evaluate(() => scrollTo(0, 0));
        // Another letter than the one asked for, then ب with its dot left out.
        await write(page, pad, ALIF, finger);
        await ringFits('another letter');
        await expect
          .soft(feedback.locator('.arabic__bad'), 'alif for ب')
          .toHaveText(
            'This could be read as another letter: ا. Look at the right one and try again.',
          );
        await expect.soft(feedback.locator('bdi[lang="ar"]')).toHaveText('ا');
        // On a small phone it reads whole, and the way on can be reached (#1939).
        await page.setViewportSize({ width: 320, height: 568 });
        await verdict.scrollIntoViewIfNeeded();
        await expect.soft(verdict).toBeInViewport({ ratio: 1 });
        expect.soft(await verdict.evaluate((p) => p.scrollWidth <= p.clientWidth)).toBe(true);
        await testInfo.attach('320x568', {
          body: await page.screenshot(),
          contentType: 'image/png',
        });
        await next.click({ trial: true });
        await page.setViewportSize(size);
        // Else “Clear” can stand where “Check” just was, and the press is taken for a double tap.
        await pastDoubleTap(page);
        await clear.click();
        await expect(feedback).toHaveCount(0);
        await write(page, pad, at(BOAT, 0.65, 95, 100), finger);
        await expect.soft(feedback.locator('.arabic__bad'), 'ب without its dot').toHaveText(/dot/i);
        await clear.click();
        await expect(feedback).toHaveCount(0);
        // The way back: the whole letter, small and up in a corner.
        await write(page, pad, at(BEH, 0.65, 95, 100), finger);
        await expect.soft(verdict, 'ب small in a corner').toHaveText('Good shape!');
      } else {
        await write(page, pad, at(NOON, 1.25, 165, 165), finger);
        await expect.soft(verdict, 'ن large').toHaveText('Good shape!');
      }
      await next.click();
    }
    await expect(page.getByText('The slate · done')).toBeVisible();
    await expect(page.getByText('4 / 4')).toBeVisible();
  },
);

test('the slate by keyboard: after “Next”, and on its end card, the keyboard goes on in the lesson (#1945)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const met = ['letter:alef', 'letter:beh'];
  await signedIn(page, [], [], { lesson: 1, streak: 0, met, done: false, sessions: 1 });
  await page.goto('/caravanserai?open=write');
  const slate = page.getByRole('region', { name: 'The slate' });
  const next = page.getByRole('button', { name: 'Next', exact: true });
  const shows = [
    'letter 1 of 2 · trace it',
    'letter 1 of 2 · from memory',
    'letter 2 of 2 · trace it',
    'letter 2 of 2 · from memory',
    'The slate · done',
  ];
  for (const [i, now] of shows.slice(0, -1).entries()) {
    await expect(page.getByText(now)).toBeVisible();
    // Only the writing is by mouse: the pad takes no keys.
    await speck(page.locator('.arabic__pad'));
    await pastDoubleTap(page);
    await page.getByRole('button', { name: 'Check' }).press('Enter');
    await expect(next).toBeFocused();
    await pastDoubleTap(page);
    await page.keyboard.press('Enter');
    const then = shows[i + 1] ?? '';
    await expect(page.getByText(then)).toBeVisible();
    // The end card’s way on comes a moment after the card.
    if (then === 'The slate · done') await expect(slate.locator('.road-next__go')).toBeVisible();
    await goesOnIn(page, slate, then);
  }
});

test('the finale: another name fails, then the stranger’s written small and off center passes (#1848)', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  await signedIn(page, [], [], storyteller);
  await page.goto('/caravanserai?open=gate');
  await page.getByRole('button', { name: 'Go to the gate' }).click();
  const lines = page.locator('fieldset');
  await expect(lines).toHaveCount(4);
  for (let i = 0; i < 4; i++) {
    const arabic = (await lines.nth(i).locator('legend').innerText()).trim();
    await lines
      .nth(i)
      .getByLabel(MEANING.get(arabic) ?? '', { exact: true })
      .check();
  }
  await page.getByRole('button', { name: 'Read it to them' }).click();

  const pad = page.getByLabel('Write the letter here');
  const nods = page.getByText('The stranger nods.', { exact: false });
  await write(page, pad, at(RANA, 0.65, 220, 220), false);
  await expect(page.locator('.arabic__feedback .arabic__bad')).toHaveText(
    'The stranger tilts their head. That isn’t quite their name. Not quite the shape yet. Look at the name and try again.',
  );
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Try 2 of 3', { exact: false })).toBeVisible();
  await write(page, pad, at(NUR, 0.65, 105, 85), false);
  await expect(nods).toBeVisible();
  await expect(page.getByRole('button', { name: 'Write it in the book' })).toBeVisible();
});
