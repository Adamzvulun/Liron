import { afterAll, describe, expect, it, vi } from 'vitest';

// The guard listens on the window from the moment it is loaded: a bare one will do.
vi.stubGlobal('window', new EventTarget());
const { guardTap } = await import('./useDialogFocus.ts');
afterAll(() => vi.unstubAllGlobals());

/** A finger's click on a spot, and whether it may press anything. */
function tap(clientX: number, clientY: number) {
  const click = Object.assign(new Event('click', { cancelable: true }), {
    detail: 1,
    clientX,
    clientY,
  });
  window.dispatchEvent(click);
  return !click.defaultPrevented;
}

describe('the second tap after a dialog closed', () => {
  it('presses nothing on the same spot', () => {
    expect(tap(206, 677)).toBe(true);
    guardTap(); // the dialog closes
    expect(tap(206, 662)).toBe(false);
  });

  // #1335: quick presses, a dialog closed, one elsewhere, then "Next" near the first spot.
  it('counts again once a tap elsewhere got through', () => {
    expect(tap(600, 100)).toBe(true);
    guardTap();
    expect(tap(206, 512)).toBe(true);
    expect(tap(600, 100)).toBe(true);
  });
});
