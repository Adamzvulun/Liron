import { FURNITURE_PIECES, ROOF_STARTER } from '../../src/core/home/layout.ts';
import { test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
const OUT = '/tmp/claude-0/s/596041841790/scratchpad/roof-taller/';
test('shots', async ({ page }) => {
  test.setTimeout(200_000);
  const layout = { ...ROOF_STARTER, pieces: [{ id: 'home-window-seat', at: [8, 4] as [number, number], facing: 'away' as const }, { id: 'home-plant', at: [11, 0] as [number, number], facing: 'right' as const }] };
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signedIn(page, [], [], null, [], { owned: FURNITURE_PIECES.map((d) => d.id), roof: layout });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/house?view=corner#roof');
  await page.locator('.corner__scene[data-room="roof"]').waitFor();
  await page.locator('.corner__loading').waitFor({ state: 'detached' });
  const g = page.getByRole('group', { name: /^Your roof/ });
  const step = async (k: string, n: number) => { for (let i = 0; i < n; i++) { await g.press(k); await page.waitForTimeout(60); } await page.waitForTimeout(500); };
  await step('ArrowUp', 1); await step('ArrowRight', 11); await step('ArrowDown', 1); await step('ArrowLeft', 1);
  await page.locator('.corner__title').focus();
  for (const pct of [100, 200])
    for (const company of ['', 'Basma and Carim are down in your room.'])
      for (const [width, height] of [[320, 568], [375, 667], [640, 360], [320, 480], [1280, 800]] as const) {
        await page.evaluate(([pct, company]) => {
          document.documentElement.style.setProperty('font-size', `${Number(pct) * 1.125}%`, 'important');
          document.querySelector('.measure')?.remove();
          if (company) document.querySelector('.corner__slot')!.insertAdjacentHTML('beforebegin', `<p class="corner__company measure">${company}</p>`);
        }, [pct, company] as const);
        await page.setViewportSize({ width: width + 1, height });
        await page.waitForTimeout(100);
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(250);
        const n = `${pct}-${width}x${height}${company ? '-friends' : ''}`;
        console.log(n, await page.locator('.corner__scene').getAttribute('viewBox'));
        await page.screenshot({ path: `${OUT}s-${n}.png` });
        if (width < 400) {
          const hide = await page.addStyleTag({ content: '.corner__ways,.corner__things,.corner__bar{visibility:hidden!important}' });
          await page.screenshot({ path: `${OUT}s-${n}-bare.png` });
          await hide.evaluate((e) => (e as Element).remove());
        }
      }
});
