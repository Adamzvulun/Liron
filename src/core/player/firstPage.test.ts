import { afterEach, expect, it, vi } from 'vitest';
import { firstPageClosed, rememberFirstPageClosed } from './firstPage.ts';

const storage = (items: Record<string, string>) => {
  const kept = new Map(Object.entries(items));
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
};
afterEach(() => vi.unstubAllGlobals());

it('is closed for the account that closed it, not for the next one (#1414)', () => {
  storage({});
  rememberFirstPageClosed('a');
  expect(firstPageClosed('a')).toBe(true);
  expect(firstPageClosed('b')).toBe(false);
});

it('stays closed for whoever closed it under the old device-wide key, once', () => {
  storage({ 'waymark:first-page-closed': '1' });
  expect(firstPageClosed('a')).toBe(true);
  expect(firstPageClosed('a')).toBe(true);
  expect(firstPageClosed('b')).toBe(false);
});

it('shows it when storage refuses', () => {
  expect(firstPageClosed('a')).toBe(false);
});
