import { test } from './fixtures.ts';
import { signedIn, lessonWord } from './fake-supabase.ts';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';
const at = (id: string) => arabicSeed(ARABIC_ROAD.findIndex((s) => s.id === id)) as object;
const OUT = '/tmp/claude-0/s/255117595209/scratchpad/1008';
const STATES: Record<string, object | null> = {
  new: null,
  some: { lesson: 4, met: [] },
  gatetrial: at('trial:1'),
  tabletrial: at('trial:2'),
  finale: at('stranger-at-the-gate'),
};
for (const [who, state] of Object.entries(STATES))
  test(who, async ({ page }) => {
    await signedIn(page, [], [], state, [lessonWord(1, 'بيت', 'x')]);
    for (const [w, h] of [
      [360, 640],
      [412, 839],
      [320, 640],
      [1280, 720],
      [1366, 657],
    ] as const) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto('/caravanserai');
      await page.evaluate(() => document.fonts.ready);
      for (const room of ['Courtyard', 'Common room']) {
        await page.getByRole('tab', { name: new RegExp(`^${room}`) }).click();
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(600);
        await page.screenshot({ path: `${OUT}/${who}-${room.slice(0, 5)}-${w}.png` });
      }
    }
  });
