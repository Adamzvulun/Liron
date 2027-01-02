import { afterAll, describe, expect, it, vi } from 'vitest';

// The guard listens on the window from the moment it is loaded: a bare one will do.
vi.stubGlobal('window', new EventTarget());
const { guardTap, holdTaps } = await import('./useDialogFocus.ts');
afterAll(() => vi.unstubAllGlobals());

/** A finger's click on a spot, and whether it may press anything; `at` is when, if it matters. */
function tap(clientX: number, clientY: number, at?: number) {
  const click = Object.assign(new Event('click', { cancelable: true }), {
    detail: 1,
    clientX,
    clientY,
  });
  if (at !== undefined) Object.defineProperty(click, 'timeStamp', { value: at });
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

describe('taps that go on after a dialog closed', () => {
  const press = (at: number) => tap(300, 300, at);

  it('presses nothing on the third (#1463)', () => {
    expect(press(10_000)).toBe(true);
    guardTap();
    expect(press(10_300)).toBe(false);
    expect(press(10_600)).toBe(false);
  });

  it('holds nobody for as long as they tap', () => {
    expect(press(20_000)).toBe(true);
    guardTap();
    expect([press(20_300), press(20_600), press(20_900)]).toEqual([false, false, true]);
  });

  it('lets through one over half a second after the last', () => {
    expect(press(30_000)).toBe(true);
    guardTap();
    expect(press(30_300)).toBe(false);
    expect(press(30_850)).toBe(true);
  });
});

describe('a guard that reaches less far (#1419)', () => {
  it('leaves the next square alone, and still stops a finger’s own second tap', () => {
    expect(tap(100, 900)).toBe(true);
    guardTap(24);
    expect(tap(128, 900)).toBe(true);
    guardTap(24);
    expect(tap(148, 900)).toBe(false);
  });
});

// A button that arrived by itself and moved the others (#1412).
describe('taps held back', () => {
  it('press nothing, anywhere, for 400 ms', () => {
    const from = new Event('now').timeStamp;
    holdTaps();
    expect(tap(10, 10, from + 100)).toBe(false);
    expect(tap(10, 10, from + 900)).toBe(true);
  });
});

it('held back in one card only, what never moved is pressed', () => {
  const from = new Event('now').timeStamp;
  holdTaps({ contains: () => false } as unknown as Element);
  expect(tap(10, 10, from + 100)).toBe(true);
});

it('held back in one card, what is in it is not pressed', () => {
  const from = new Event('now').timeStamp;
  holdTaps({ contains: () => true } as unknown as Element);
  expect(tap(10, 10, from + 100)).toBe(false);
});
