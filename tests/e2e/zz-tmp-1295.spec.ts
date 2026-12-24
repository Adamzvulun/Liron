import { appendFileSync } from 'node:fs';
import { devices } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { GUIDE_SAID, signedIn } from './fake-supabase.ts';

const OUT = '/tmp/claude-0/s/317664824994/scratchpad/shots/1295';
const SIZES = [[390, 664], [393, 660], [375, 553], [430, 740], [390, 844], [312, 531]] as const;
for (const text of [16, 20])
  for (const [hall, path] of [['inn', '/caravanserai'], ['tower', '/signal-tower']] as const)
    test(`card ${hall} ${text}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: devices['iPhone 14'].userAgent });
      const page = await context.newPage();
      await signedIn(page, [], [], null, [], { guideSeen: GUIDE_SAID.filter((id) => !/^card:(morse|arabic):hall$/.test(id)) });
      await (await context.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: text } });
      await page.goto(path);
      await expect(page.locator('.first-visit')).toBeVisible();
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(700);
        await page.evaluate(() => scrollTo(0, 0));
        const m = await page.evaluate(() => {
          const q = (s: string) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 1 && r.height > 1);
          const cats: [string, DOMRect[]][] = [['card', q('.first-visit')], ['top', q('.hall-frame__top .back, .hall-frame__rank')], ['switch', q('.hall-switch')], ['next', q('.hall-next')], ['signs', q('.hall-sign > *, .khan__count')]];
          const share: Record<string, number> = {};
          let n = 0, bare = 0;
          for (let y = 2; y < innerHeight; y += 4)
            for (let x = 2; x < innerWidth; x += 4) {
              n++;
              const c = cats.find(([, rs]) => rs.some((r) => x >= r.left && x < r.right && y >= r.top && y < r.bottom))?.[0];
              if (c) share[c] = (share[c] ?? 0) + 1; else if (q('.hall-room > .place-picture').some((r) => y >= r.top && y < r.bottom && x >= r.left && x < r.right)) bare++;
            }
          const band = q('.hall-room > .place-picture')[0]!;
          return { flow: !!document.querySelector('.hall-frame--flow'), card: q('.first-visit').map((r) => [Math.round(r.top), Math.round(r.height)]), band: [Math.round(band.top), Math.round(band.height)], win: Object.fromEntries(Object.entries(share).map(([k, v]) => [k, Math.round((100 * v) / n)])), bareOfWindow: Math.round((100 * bare) / n) };
        });
        console.log(hall, text, `${width}x${height}`, JSON.stringify(m));
        await page.screenshot({ path: `${OUT}/card-${hall}0-${width}x${height}-t${text}.jpg`, quality: 85 });
      }
      await context.close();
    });
