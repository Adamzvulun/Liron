// A lesson’s new card sets a full guard; the view’s “held only” one, set after the drawing, keeps
// it (#1412).
import { afterAll, expect, it, vi } from 'vitest';

class Fake extends EventTarget {
  closest() {
    return this;
  }
  querySelectorAll() {
    return [];
  }
}
const page = new Fake();
vi.stubGlobal('Element', Fake);
vi.stubGlobal('document', page);
const { guardPage } = await import('./useDialogFocus.ts');
afterAll(() => vi.unstubAllGlobals());

const enter = () => {
  const down = Object.assign(new Event('keydown', { cancelable: true }), { key: 'Enter' });
  page.dispatchEvent(down);
  return !down.defaultPrevented;
};

it('swallows the second Enter of a double press after both guards', () => {
  expect(enter()).toBe(true);
  guardPage();
  guardPage(true);
  expect(enter()).toBe(false);
});
