import { test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

test('measure', async ({ page }) => {
  test.setTimeout(200_000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.enable');
  await signedIn(page, [], [], null);
  for (const path of ['/caravanserai', '/signal-tower'])
    for (const px of [16, 18, 20])
      for (const [w, h] of [[640,960],[700,1050],[744,1133],[768,1024],[800,1280],[810,1080],[834,1194],[900,1200],[1024,1366]] as const) {
        await cdp.send('Page.setFontSizes', { fontSizes: { standard: px } });
        await page.setViewportSize({ width: w, height: h });
        await page.goto(path);
        await page.locator('.hall-sign').first().waitFor();
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(250);
        const out = await page.evaluate(() => {
          if (document.querySelector('.hall-frame--flow')) return 'FLOW';
          const parts = [...document.querySelectorAll('.hall-sign')].map((s) => ({
            n: s.getAttribute('data-station'),
            r: [...s.querySelectorAll('.hall-sign__badge, .hall-sign__board')].map((e) => e.getBoundingClientRect()),
          }));
          const bar = document.querySelector('.hall-next')!.getBoundingClientRect();
          const hit = (a: DOMRect, b: DOMRect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
          const found: string[] = [];
          parts.forEach((a, i) => {
            if (a.r.some((x) => hit(x, bar))) found.push(`${a.n} under bar`);
            for (const b of parts.slice(i + 1)) if (a.r.some((x) => b.r.some((y) => hit(x, y)))) found.push(`${a.n}/${b.n}`);
          });
          return found.join(' ') || 'clean';
        });
        console.log(path, px, `${w}x${h}`, out);
      }
});
