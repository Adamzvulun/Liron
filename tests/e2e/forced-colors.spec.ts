import type { Locator, Page } from '@playwright/test';
import { at, ground, ratio, type Rgb } from './contrast.ts';
import { expect, test } from './fixtures.ts';
import { friendCard, signedIn } from './fake-supabase.ts';

// Windows high contrast (#998): what is on must show without the site's own colors. Once for each
// kind of control.

test.beforeEach(({ page }) => page.emulateMedia({ forcedColors: 'active' }));

const background = (el: Locator) => el.evaluate((e) => getComputedStyle(e).backgroundColor);

// The player's own highlight color, as this browser draws it.
const highlight = (page: Page) =>
  page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.cssText = 'forced-color-adjust: none; background: Highlight';
    const color = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return color;
  });

// WCAG 1.4.11: what shows a state is at least 3:1 against what is beside it.
const stands = (what: string, a: Rgb, b: Rgb) => {
  const r = ratio(a, b);
  if (process.env.RATIOS) console.log(`RATIO ${what} ${r.toFixed(2)}`);
  expect.soft(r, `${what}: ${a} on ${b}`).toBeGreaterThanOrEqual(3);
};

test('a bar, a switch, a chosen button and a dialog’s board show in the system’s colors', async ({
  page,
}) => {
  // The switch left in Settings: sharing, which is there with a friend.
  await signedIn(page, [], [], { unlocked: 5, met: [...'KMUR'] }, [], {
    today: { minutes: 7 },
    fellowship: { friends: [friendCard('00000000-0000-4000-8000-0000000000b1', 'Basma')] },
  });

  await test.step('the daily goal’s bar stands out from its track', async () => {
    await page.goto('/notice-board');
    const goal = page.getByRole('progressbar', { name: 'Daily goal progress' });
    await expect(goal).toBeVisible();
    stands('goal bar', await at(goal, 0.1), await at(goal, 0.9));
  });
  await test.step('a switch is the system’s own, so on and off look different', async () => {
    await page.goto('/settings');
    const sound = page.getByRole('switch', { name: 'Share my milestones' });
    // The painted block loses its colors here; the platform's box draws its own tick.
    await expect(sound).toHaveCSS('appearance', 'auto');
    await expect(sound).toBeChecked();
    const on = await sound.screenshot();
    await sound.click();
    await expect(sound).not.toBeChecked();
    await page.mouse.move(0, 0);
    await sound.blur();
    expect((await sound.screenshot()).equals(on)).toBe(false);
  });
  await test.step('the chosen speed is drawn in the highlight color', async () => {
    await page.goto('/signal-tower');
    await page.getByRole('button', { name: /^Your rank:/ }).click();
    const dial = page.getByRole('group', { name: 'Letter speed in words per minute' });
    const chosen = dial.locator('button[aria-pressed="true"]');
    await expect(chosen).toHaveText('Auto');
    expect(await background(chosen)).toBe(await highlight(page));
    expect(await background(dial.locator('button[aria-pressed="false"]').first())).not.toBe(
      await highlight(page),
    );
  });
  await test.step('a dialog’s board is drawn in the system’s colors (#1209)', async () => {
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Delete my account' }).click();
    const board = page.getByRole('dialog', { name: 'Delete your account?' });
    const drawn = await board.evaluate((e) => {
      const probe = e.appendChild(document.createElement('i'));
      probe.style.background = 'Canvas';
      const canvas = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const c = getComputedStyle(e);
      return { art: c.borderImageSource, board: c.backgroundColor, canvas };
    });
    expect(drawn.art).toContain('gradient');
    expect(drawn.board).toBe(drawn.canvas);
  });
});

// #1314: the slate's pad is a canvas, which the browser leaves in the site's own colors.
const slate = async (page: Page) => {
  const met = ['letter:alef', 'letter:beh', 'letter:teh', 'letter:noon', 'letter:yeh'];
  await signedIn(page, [], [], { lesson: 1, streak: 0, met, done: false, sessions: 1 });
  await page.goto('/caravanserai?open=write');
  const pad = page.getByLabel('Trace the letter here');
  // The guide is painted once the font has loaded.
  await expect.poll(async () => (await drawn(pad)).color.length).toBe(3);
  return pad;
};

/** What the canvas holds: its commonest paint, and whether any of it is a solid 9px block. */
const drawn = (pad: Locator) =>
  pad.evaluate((c: HTMLCanvasElement) => {
    const { width: w, height: h } = c;
    const d = c.getContext('2d')?.getImageData(0, 0, w, h).data ?? new Uint8ClampedArray();
    const seen = new Map<string, number>();
    let solid = false;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = 4 * (y * w + x);
        if (!d[i + 3]) continue;
        const paint = d.slice(i, i + 4).join();
        seen.set(paint, (seen.get(paint) ?? 0) + 1);
        solid ||=
          x + 9 <= w &&
          y + 9 <= h &&
          Array.from({ length: 81 }, (_, k) => i + 4 * ((k % 9) + w * Math.floor(k / 9))).every(
            (j) => (d[j + 3] ?? 0) > 0,
          );
      }
    const [r = 0, g = 0, b = 0, a = 0] = ([...seen].sort((x, y) => y[1] - x[1])[0]?.[0] ?? '')
      .split(',')
      .map(Number);
    return { color: seen.size ? [r, g, b] : [], alpha: a / 255, solid };
  });

/** The canvas's paint as it lands on the pad's ground. */
const over = (p: { color: Rgb; alpha: number }, under: Rgb) =>
  p.color.map((v, i) => Math.round(v * p.alpha + (under[i] ?? 0) * (1 - p.alpha)));

// A short stroke in the pad's lower corner, clear of the letter; its color where it began.
const stroke = async (page: Page, pad: Locator, down: number) => {
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  if (!box) throw new Error('no pad');
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * down);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * down, { steps: 4 });
  await page.mouse.up();
};

const inkAt = (pad: Locator, down: number) =>
  pad.evaluate((c: HTMLCanvasElement, down) => {
    const d = c.getContext('2d')?.getImageData(c.width * 0.2, c.height * down, 1, 1).data;
    return Array.from(d ?? []);
  }, down);

/** How much of the canvas is this system color, and what it is in the theme of now. */
const painted = (pad: Locator, name: string) =>
  pad.evaluate((c: HTMLCanvasElement, name) => {
    const g = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
    // A see-through color (Highlight) over an edge of Canvas lands as this.
    for (const paint of ['Canvas', name]) {
      g.fillStyle = paint;
      g.fillRect(0, 0, 1, 1);
    }
    const want = g.getImageData(0, 0, 1, 1).data;
    const d = (c.getContext('2d') as CanvasRenderingContext2D).getImageData(
      0,
      0,
      c.width,
      c.height,
    ).data;
    let count = 0;
    for (let i = 0; i < d.length; i += 4)
      if (
        [0, 1, 2].every((k) => Math.abs((d[i + k] ?? 0) - (want[k] ?? 0)) < 8) &&
        (d[i + 3] ?? 0) > 150
      )
        count++;
    return { color: Array.from(want.slice(0, 3)), count };
  }, name);

// The canvas is left in the site's own colors by the browser (#1314).
test('the slate’s guide, your ink and the checked letter show', async ({ page }) => {
  const pad = await slate(page);
  const board = await ground(pad);
  const guide = await drawn(pad);
  stands(`slate guide`, over(guide, board), board);
  expect(guide.solid, 'the guide is a line, not a filled letter').toBe(false);
  await stroke(page, pad, 0.85);
  const ink = await inkAt(pad, 0.85);
  stands(`slate ink`, ink.slice(0, 3), board);
  expect(ink.slice(0, 3), 'the ink is not the guide’s color').not.toEqual(guide.color);
  expect((await drawn(pad)).solid, 'the stroke is solid').toBe(true);
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByRole('button', { name: 'Next' })).toBeVisible();
  // The letter's own line, over your ink.
  const highlightPaint = await painted(pad, 'Highlight');
  expect(highlightPaint.count, 'the checked letter is drawn').toBeGreaterThan(200);
  stands(`slate checked letter`, highlightPaint.color, board);
});
