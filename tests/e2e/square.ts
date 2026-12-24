import type { Locator, Page } from '@playwright/test';
import { signedIn, type Extras } from './fake-supabase.ts';

export interface Seed {
  /** Read each time it is asked, so a test can move the player on. */
  morse?: object;
  arabic?: object;
  /** Subjects with saved progress, the one practiced last first. */
  practiced?: string[];
}

/** A signed-in player with a saved state of their own in each hall. */
export async function player(page: Page, seed: Seed = {}, extras: Extras = {}) {
  await signedIn(page, [], [], null, [], extras);
  await page.route('**/rest/v1/subject_progress*', (route) => {
    const id = new URL(route.request().url()).searchParams.get('subject_id')?.replace(/^eq\./, '');
    if (!id) {
      return route.fulfill({
        json: (seed.practiced ?? []).map((subject_id) => ({ subject_id })),
      });
    }
    const state = id === 'morse' ? seed.morse : seed.arabic;
    if (!state) return route.fallback();
    const row = { xp: 0, minutes: 0, state };
    const single = route.request().headers()['accept']?.includes('vnd.pgrst.object');
    return route.fulfill({ json: single ? row : [row] });
  });
}

export async function box(locator: Locator) {
  const b = await locator.boundingBox();
  if (!b) throw new Error(`not on screen: ${locator.toString()}`);
  return { ...b, right: b.x + b.width, bottom: b.y + b.height };
}
