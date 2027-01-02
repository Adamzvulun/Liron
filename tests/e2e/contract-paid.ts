import type { Locator, Page } from '@playwright/test';
import { expect } from './fixtures.ts';
import { award } from './fake-supabase.ts';

// The paid daily contract’s line on a result (#1414, 99).

/**
 * Pays `habit-sessions` in every save from here on, as the database does inside one. With `held`,
 * the save isn’t answered until that settles.
 */
export const payContract = (page: Page, held = Promise.resolve()) =>
  page.route('**/rest/v1/rpc/save_session_on', async (route) => {
    await held;
    await route.fulfill({
      json: {
        duplicate: false,
        award: award(15, 1),
        contracts_paid: ['habit-sessions'],
        state_kept: true,
        save_id: route.request().postDataJSON().p_session,
      },
    });
  });

/** The line comes late: every button of its card is where it would be without it, and above it. */
export async function movesNoButton(said: Locator) {
  const off = await said.evaluate((line: HTMLElement) => {
    const buttons = () =>
      [...(line.closest('.lesson__card') as Element).querySelectorAll('.btn')].map((b) => {
        const r = b.getBoundingClientRect();
        return { name: b.textContent, x: r.x, y: r.y, bottom: r.bottom };
      });
    const shown = buttons();
    const under = Math.max(...shown.map((b) => b.bottom)) <= line.getBoundingClientRect().top;
    line.style.display = 'none';
    const without = buttons();
    line.style.display = '';
    return { under, shown, without };
  });
  expect(off.shown.length).toBeGreaterThan(0);
  expect(off.shown).toEqual(off.without);
  expect(off.under, 'the line is under every button').toBe(true);
}
