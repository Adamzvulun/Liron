import type { Page } from '@playwright/test';
import { expect } from './fixtures.ts';

/**
 * A result’s box that waits at the bottom edge shows its first line and no more (#1887): with the
 * page unscrolled, no button that is on the screen is wholly behind it.
 */
export async function onlyStrip(page: Page) {
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await expect
    .poll(() =>
      page.evaluate(() => {
        const el = document.querySelector<HTMLElement>('.not-saved--late:not(p:empty)');
        if (!el) return 'no box';
        const box = el.getBoundingClientRect();
        el.style.position = 'static';
        const own = el.getBoundingClientRect();
        el.style.position = '';
        const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
        const covered = [...document.querySelectorAll('main button')]
          .filter((b) => !el.contains(b))
          .filter((b) => {
            const r = b.getBoundingClientRect();
            return r.height > 0 && r.top >= box.top - 0.5 && r.bottom <= innerHeight + 0.5;
          })
          .map((b) => b.textContent);
        // In its own place, even partly past the edge, nothing is stuck.
        const tall = Math.abs(own.top - box.top) <= 1 ? 0 : innerHeight - box.top;
        return { shows: tall <= 2.25 * rem + 1 ? 'a strip' : `${tall}px`, covered };
      }),
    )
    .toEqual({ shows: 'a strip', covered: [] });
}
