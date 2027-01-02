import { afterEach, describe, expect, it, vi } from 'vitest';
import { screenSpot } from './screenFocus.ts';

afterEach(() => vi.unstubAllGlobals());

const page = (spots: Record<string, string>) =>
  vi.stubGlobal('document', {
    querySelector: (selector: string) => spots[selector] ?? null,
    querySelectorAll: () => [],
  });

describe('where a lost focus goes in a hall (#1416)', () => {
  const tab = '.hall-switch [aria-selected="true"]';
  it('the sign of the station just left, before the room’s tab', () => {
    page({ '[data-came-from]': 'sign', [tab]: 'tab' });
    expect(screenSpot()).toBe('sign');
  });
  it('the room’s tab when no station was left', () => {
    page({ [tab]: 'tab' });
    expect(screenSpot()).toBe('tab');
  });
});
