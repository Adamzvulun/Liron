import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// A throwaway probe: signed out in tab two, does tab one end on the front page? One `PROBE` line each.

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Says what the stored sign-in read as on hearing. With `lag`, reads stay old for that many ms. */
const reads = (lag: number) => {
  const KEY = 'sb-127-auth-token';
  const ENDED = 'waymark-signed-out';
  const get = Storage.prototype.getItem;
  const old: Record<string, string | null> = {};
  let heard = 0;
  new BroadcastChannel(KEY).addEventListener('message', (e) => {
    if ((e.data as { event: string }).event !== 'SIGNED_OUT') return;
    heard = performance.now();
    console.log(`PB at hearing the store says ${localStorage.getItem(KEY) ? 'present' : 'gone'}`);
  });
  Storage.prototype.getItem = function (this: Storage, k: string) {
    const v = get.call(this, k);
    if (k !== KEY && k !== ENDED) return v;
    if (lag && heard && performance.now() - heard < lag) return old[k] ?? null;
    if (!heard) old[k] = v;
    return v;
  };
};

for (const lag of [0, 300]) {
  for (const from of ['/settings', '/']) {
    test(`B ${lag ? 'forced' : 'natural'} ${from}`, async ({ page, context }, info) => {
      test.skip(lag > 0 && info.repeatEachIndex >= 5, 'five forced runs are enough');
      let lagged = false;
      page.on('console', (m) => {
        if (m.text() === 'PB at hearing the store says present') lagged = true;
      });
      const other = await context.newPage();
      await signedIn(page);
      await signedIn(other);
      await page.addInitScript(reads, lag);
      await page.goto('/login');
      await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
      if (from === '/settings') await page.getByRole('link', { name: 'Settings' }).click();
      await other.goto('/login');
      await other.getByRole('link', { name: 'Settings' }).click();
      await button(other, 'Sign out').click();
      const left = await expect(page)
        .toHaveURL(/\/welcome\/$/, { timeout: 12_000 })
        .then(
          () => true,
          () => false,
        );
      console.log(`PROBE B ${lag ? 'forced' : 'natural'} ${from} stayed=${!left} lagged=${lagged}`);
    });
  }
}
