import type { Locator, Page } from '@playwright/test';
import own from '../../content/arabic/own-sentences.json' with { type: 'json' };
import questline from '../../content/arabic/questline.json' with { type: 'json' };
import { expect } from './fixtures.ts';

// The writing pad's helpers, and the finale's way to it (the slate, #41; the gate, #335).

const MEANING = new Map(own.items.map((i) => [i.data.arabic, i.data.english]));
const regulars = questline.items.filter((i) => i.type === 'regular');
export const storyteller = {
  lesson: 8,
  done: true,
  guest: true,
  ranks: ['guest', 'traveler', 'neighbor', 'friend', 'local', 'storyteller'],
  words: {
    met: own.items.map((i) => i.data.word),
    chapter: regulars.length + 1,
    done: true,
    // Every regular's trial faced, all of them.
    trials: regulars.map((r) => r.data.number),
  },
  chat: { name: 'Sami', hebrew: false },
};
/** Reads every line of the guest book right. */
export async function readBook(page: Page) {
  const lines = page.locator('fieldset');
  await expect(lines).toHaveCount(4);
  for (let i = 0; i < 4; i++) {
    const arabic = (await lines.nth(i).locator('legend').innerText()).trim();
    const english = MEANING.get(arabic);
    if (!english) throw new Error(`no meaning for ${arabic}`);
    await lines.nth(i).getByLabel(english, { exact: true }).check();
  }
  await page.getByRole('button', { name: 'Read it to them' }).click();
}

/** Writes `word` on `pad`, cell by cell, from the glyph drawn in the page's own font. */
export async function drawWord(page: Page, pad: Locator, word: string) {
  await expect(pad).toBeVisible();
  await pad.scrollIntoViewIfNeeded();
  const cells = await pad.evaluate(async (c: HTMLCanvasElement, w: string) => {
    const font = `700 ${Math.round(c.width * 0.78)}px "Noto Naskh Arabic"`;
    await document.fonts.load(font, w);
    const off = document.createElement('canvas');
    off.width = c.width;
    off.height = c.height;
    const g = off.getContext('2d');
    if (!g) return [];
    g.font = font;
    const wide = g.measureText(w).width;
    if (wide > c.width * 0.86)
      g.font = `700 ${Math.round((c.width * 0.78 * c.width * 0.86) / wide)}px "Noto Naskh Arabic"`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const m = g.measureText(w);
    const up = m.actualBoundingBoxAscent || c.width * 0.4;
    const down = m.actualBoundingBoxDescent || 0;
    g.fillText(w, c.width / 2, c.height / 2 + (up - down) / 2);
    const n = 32;
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const on = new Set<number>();
    for (let y = 0; y < c.height; y++)
      for (let x = 0; x < c.width; x++)
        if ((d[(y * c.width + x) * 4 + 3] ?? 0) > 0)
          on.add(Math.floor((y * n) / c.height) * n + Math.floor((x * n) / c.width));
    return [...on].map((j) => [((j % n) + 0.5) / n, (Math.floor(j / n) + 0.5) / n]);
  }, word);
  const box = await pad.boundingBox();
  if (!box) throw new Error('no pad');
  for (const [x, y] of cells) {
    const px = box.x + (x ?? 0) * box.width;
    const py = box.y + (y ?? 0) * box.height;
    await page.mouse.move(px, py);
    await page.mouse.down();
    await page.mouse.move(px + 1, py);
    await page.mouse.up();
  }
}

/** The finale's name, written and checked. */
export async function writeName(page: Page, word: string) {
  await drawWord(page, page.getByLabel('Write the letter here'), word);
  await page.getByRole('button', { name: 'Check' }).click();
}

/** Wrong under any rule: one speck in a corner. */
export async function speck(pad: Locator) {
  await expect(pad).toBeVisible();
  await pad.click({ position: { x: 24, y: 24 } });
}

/** The player's own ink: only it is solid, the guide and the letter shown after are faint. */
export const inkOn = (pad: Locator) =>
  pad.evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data ?? [];
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if ((d[i] ?? 0) > 200) n++;
    return n;
  });

/**
 * The keyboard’s place (#1945): in `lesson`, not on the page itself, and on a control of it or one
 * Tab short of one. Soft, so a journey tells every place it was lost.
 */
export async function goesOnIn(page: Page, lesson: Locator, when: string) {
  const within = () =>
    lesson.evaluate((el) =>
      el.contains(document.activeElement) ? 'in the lesson' : document.activeElement?.tagName,
    );
  await expect
    .configure({ soft: true })
    .poll(within, `${when}: the keyboard’s place`)
    .toBe('in the lesson');
  const control = lesson.locator(':is(button, a[href], input):focus');
  if (!(await control.count())) await page.keyboard.press('Tab');
  await expect.soft(control, `${when}: the keyboard goes on to a control`).toBeVisible();
}
