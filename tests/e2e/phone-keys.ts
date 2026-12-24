import type { Page } from '@playwright/test';

/** What a player with many letters can't see without scrolling, or can't tap well (#1374). */
export const hiddenKeys = (page: Page, alsoInView: string[] = []) =>
  page.evaluate((others) => {
    const found: string[] = [];
    if (scrollY) found.push(`scrolled by ${scrollY}px`);
    const out = (el: Element) => {
      const at = el.getBoundingClientRect();
      return at.top < 0 || at.left < 0 || at.bottom > innerHeight || at.right > innerWidth;
    };
    for (const key of document.querySelectorAll('.lesson__pad .lesson__key')) {
      const { width, height } = key.getBoundingClientRect();
      if (out(key)) found.push(`out of view: ${key.textContent}`);
      if (width < 40 || height < 40) found.push(`small: ${key.textContent}`);
    }
    for (const selector of others) {
      const el = document.querySelector(selector);
      if (!el || out(el)) found.push(`out of view: ${selector}`);
    }
    return found;
  }, alsoInView);

export const PHONES = [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
];
