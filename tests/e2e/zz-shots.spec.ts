import { test } from './fixtures.ts';
import { DEFAULT_LOOK } from '../../src/core/avatar/looks.ts';
import { STARTER } from '../../src/core/home/layout.ts';
import { FAKE_SUPABASE_URL, signedIn, TODAY } from './fake-supabase.ts';

const NAMES: Record<string, string> = {
  'wallpaper-rose-stripe': 'Rose-stripe wallpaper',
  'wallpaper-zellige': 'Zellige tiles',
  'wallpaper-sea-wash': 'Sea-wash wallpaper',
  'floor-terracotta': 'Terracotta floor',
  'floor-flagstone': 'Flagstone floor',
  'floor-dark-oak': 'Dark oak floor',
};
const PRICE: Record<string, number> = {
  'wallpaper-rose-stripe': 180, 'wallpaper-zellige': 450, 'wallpaper-sea-wash': 60,
  'floor-terracotta': 60, 'floor-flagstone': 180, 'floor-dark-oak': 180,
};
const SIZES: Record<string, [number, number]> = {
  phone: [390, 844], computer: [1440, 900], small: [320, 640], side: [844, 390],
};
const out = process.env.OUT ?? '';
const gold = Number(process.env.GOLD ?? 500);
for (const label of (process.env.LABELS ?? 'today').split(','))
for (const size of (process.env.SIZES ?? 'phone,computer').split(','))
  for (const id of (process.env.WARES ?? 'wallpaper-rose-stripe,floor-terracotta').split(','))
    test(`${label} ${size} ${id}`, async ({ browser }) => {
      const [width, height] = SIZES[size]!;
      const phone = size !== 'computer';
      const ctx = await browser.newContext({
        viewport: { width, height }, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone,
        baseURL: 'http://localhost:4813', reducedMotion: 'reduce',
      });
      const page = await ctx.newPage();
      await page.addInitScript((v) => ((window as any).__s = v), label);
      await signedIn(page, [], [], null, [], { gold, owned: ['home-plant', 'home-chair', 'home-bookcase'], avatar: DEFAULT_LOOK });
      await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/my_home`, (r) =>
        r.fulfill({ json: { ...STARTER, pieces: [...STARTER.pieces,
          { id: 'home-plant', at: [16, 0], facing: 'left' },
          { id: 'home-bookcase', at: [11, 0], facing: 'right' },
          { id: 'home-chair', at: [5, 6], facing: 'left' }] } }));
      await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/market_today`, (r) =>
        r.fulfill({ json: { day: TODAY.day, wares: Object.keys(NAMES).slice(0, 5).concat(id).filter((v, i, a) => a.indexOf(v) === i).slice(-5).map((w) => ({
          id: w, kind: 'style', slot: null, rarity: { 60: 'common', 180: 'rare', 450: 'epic' }[PRICE[w]!], price: PRICE[w], owned: false, affordable: PRICE[w]! <= gold })) } }));
      await page.goto('/market');
      if (process.env.TEXT) await page.addStyleTag({ content: `html{font-size:${process.env.TEXT}% !important}` });
      const open = page.getByRole('button', { name: new RegExp(`^See it at home: ${NAMES[id]}`, 'i') });
      await open.click();
      const dialog = page.getByRole('dialog');
      await dialog.locator('svg image').first().waitFor({ state: 'visible' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(700);
      if (process.env.PRESS) { await dialog.getByRole('button', { name: process.env.PRESS }).click(); await page.waitForTimeout(500); }
      await page.screenshot({ path: `${out}/${label}-${size}-${id}.png` });
      console.log(label, size, id, JSON.stringify(await dialog.locator('svg').evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return [e.getAttribute('viewBox'), Math.round(r.width), Math.round(r.height)]; }))));
      await ctx.close();
    });
