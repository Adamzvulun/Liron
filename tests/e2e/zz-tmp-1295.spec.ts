import { writeFileSync } from 'node:fs';
import { expect, test } from './fixtures.ts';
import { lessonWord, signedIn } from './fake-supabase.ts';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';
import { MORSE_ROAD, morseSeed } from '../../src/subjects/morse/road.ts';

const OUT = '/tmp/claude-0/s/317664824994/scratchpad/shots/1295/raw';
const ROWS = ['بيت', 'تين', 'أنا', 'بنت', 'نبي', 'يابا', 'بنّ', 'تبن', 'باب', 'بابا'].map((a, i) => lessonWord(i + 1, a, `word ${i + 1}`));
const VIEWS = {
  'court-far': ['/caravanserai', () => arabicSeed(ARABIC_ROAD.findIndex((x) => x.door === 'gate')), 'Courtyard', ROWS],
  'court-new': ['/caravanserai', () => null, 'Courtyard', ROWS],
  'common-new': ['/caravanserai', () => null, 'Common room', ROWS],
  'common-far': ['/caravanserai', () => arabicSeed(ARABIC_ROAD.findIndex((x) => x.door === 'gate')), 'Common room', ROWS],
  'lamp-far': ['/signal-tower', () => morseSeed(MORSE_ROAD.findIndex((x) => x.door === 'radio' || x.door === 'beacon')), 'Lamp room', []],
  'lamp-new': ['/signal-tower', () => null, 'Lamp room', []],
  'ground-far': ['/signal-tower', () => morseSeed(MORSE_ROAD.findIndex((x) => x.door === 'radio' || x.door === 'beacon')), 'Ground floor', []],
  'ground-new': ['/signal-tower', () => null, 'Ground floor', []],
} as const;
const only = (process.env.VIEWS ?? Object.keys(VIEWS).join()).split(',');
const sizes = (process.env.SIZES ?? '390x664,390x844').split(',').map((s) => s.split('x').map(Number));

for (const s of (process.env.SAMPLES ?? '0,A,B,C').split(','))
  for (const v of only)
    test(`${s} ${v}`, async ({ page }) => {
      const [path, state, room, rows] = VIEWS[v as keyof typeof VIEWS];
      await page.addInitScript((x) => { (window as never as { __sample?: string }).__sample = x === '0' ? undefined : x; }, s);
      await page.setViewportSize({ width: sizes[0]![0]!, height: sizes[0]![1]! });
      await signedIn(page, [], [], state() as object | null, rows as never, {});
      await page.goto(path);
      const tab = page.getByRole('tab', { name: new RegExp(`^${room}`) });
      await tab.click({ timeout: 60000 });
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width: width!, height: height! });
        await page.evaluate(() => document.fonts.ready);
        await expect(page.locator('.place-picture--in')).toHaveCount(1);
        // Keeps a sign or tag on the screen, as a build's clamp would.
        await page.evaluate(() => {
          for (const el of document.querySelectorAll<HTMLElement>('.sample-A .hall-sign, .sample-B .hall-sign__board')) {
            el.style.setProperty('--dx', '0px');
            const r = el.getBoundingClientRect();
            const dx = Math.max(0, 6 - r.left) - Math.max(0, r.right - (innerWidth - 6));
            el.style.setProperty('--dx', `${dx}px`);
          }
        });
        await page.waitForTimeout(700);
        for (const step of s === '0' && height! < 640 ? ['', 's'] : ['']) {
        if (step) await page.evaluate(() => scrollTo(0, 420));
        await page.waitForTimeout(step ? 400 : 0);
        const name = `${v}-${s}${step}-${width}x${height}`;
        await page.screenshot({ path: `${OUT}/${name}.png` });
        const m = await page.evaluate(() => {
          const q = (x: string) => [...document.querySelectorAll(x)].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height);
          const room = q('.hall-room > .place-picture')[0]!;
          const over = q('.hall-frame__top > .btn, .hall-switch, .hall-frame__rank, .hall-frame > .hall-next, .hall-sign__board, .hall-sign__badge, .khan__count, .shelf');
          let free = 0, all = 0;
          const top = Math.max(0, room.top), bottom = Math.min(innerHeight, room.bottom);
          for (let y = top + 1; y < bottom; y += 2) for (let x = 1; x < innerWidth; x += 2) { all++; if (!over.some((r) => x >= r.left && x < r.right && y >= r.top && y < r.bottom)) free++; }
          const px = free * 4;
          const taps = [...document.querySelectorAll<HTMLElement>('.hall-frame button, .hall-frame a')].map((e) => { const r = e.getBoundingClientRect(); return { n: (e.textContent ?? '').slice(0, 24), l: r.left, t: r.top, r: r.right, b: r.bottom }; });
          // The board of a sign or tag can reach past its button.
          document.querySelectorAll('.hall-sign').forEach((e) => { const i = taps.find((t) => t.n === (e.textContent ?? '').slice(0, 24)); const b = e.querySelector('.hall-sign__board')!.getBoundingClientRect(); if (i) { i.l = Math.min(i.l, b.left); i.r = Math.max(i.r, b.right); i.t = Math.min(i.t, b.top); i.b = Math.max(i.b, b.bottom); } });
          const bad: string[] = [];
          for (const t of taps) { if (t.r - t.l < 44 || t.b - t.t < 43.9) bad.push(`small ${t.n} ${Math.round(t.r - t.l)}x${Math.round(t.b - t.t)}`); if (t.l < -20 || t.r > innerWidth + 20) bad.push(`off ${t.n}`); }
          for (let i = 0; i < taps.length; i++) for (let j = i + 1; j < taps.length; j++) { const a = taps[i]!, b = taps[j]!; const w = Math.min(a.r, b.r) - Math.max(a.l, b.l), h = Math.min(a.b, b.b) - Math.max(a.t, b.t); if (w > 0.5 && h > 0.5) bad.push(`overlap ${a.n} / ${b.n} ${Math.round(w)}x${Math.round(h)}`); }
          const clip = [...document.querySelectorAll<HTMLElement>('.hall-frame .btn')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent);
          return { screen: Math.round((px / (innerWidth * innerHeight)) * 100), picture: Math.round((free / all) * 100), whole: Math.round((px / (innerWidth * innerWidth * 1688 / 780)) * 100), scroll: document.documentElement.scrollHeight > innerHeight, bad, clip };
        });
        writeFileSync(`${OUT}/${name}.json`, JSON.stringify(m));
        console.log(name, JSON.stringify(m));
        }
      }
      if (process.env.TAP) {
        await page.setViewportSize({ width: 390, height: 664 });
        await page.locator('.hall-frame').getByRole('button', { name: /not open yet/ }).first().click();
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${OUT}/${v}-${s}-tap.png` });
      }
    });
