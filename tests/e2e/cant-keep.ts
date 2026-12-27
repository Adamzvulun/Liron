import type { BrowserContext, Page } from '@playwright/test';

/** A device that can’t keep an unsaved round (#1698): full storage for that one key. */
export const cantKeep = (page: Page | BrowserContext) =>
  page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith('waymark-unsaved:')) throw new DOMException('full', 'QuotaExceededError');
      set.call(this, key, value);
    };
  });
