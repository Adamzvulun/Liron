import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { placeNotice } from './noticeSpot.ts';

beforeEach(() =>
  vi.stubGlobal('getComputedStyle', (el: { style: { position: string } }) => el.style),
);
afterEach(() => void vi.unstubAllGlobals());

/** A desk holding 600 px, its spot, and a message as tall as `tall` says. */
function desk() {
  const tall = { box: 60, over: 0 };
  const rect = () => ({ top: 100, left: 10 });
  const spot = {
    dataset: {} as Record<string, string>,
    style: { height: '' },
    offsetWidth: 300,
    parentElement: {
      clientHeight: 600,
      get scrollHeight() {
        return 600 + tall.over;
      },
    },
    dispatchEvent: vi.fn(() => true),
    getBoundingClientRect: rect,
  };
  const box = {
    style: { position: '' } as Record<string, string>,
    classList: { add() {}, remove() {} },
    offsetParent: {
      clientTop: 0,
      clientLeft: 0,
      getBoundingClientRect: () => ({ top: 0, left: 0 }),
    },
    get offsetHeight() {
      return tall.box;
    },
  };
  const place = () => placeNotice(box as unknown as HTMLElement, spot as unknown as HTMLElement);
  return { tall, spot, box, place };
}

describe('the desk’s room for “Not saved yet” (#1413)', () => {
  it('asks the desk to hold, then lays the message over the spot', () => {
    const { spot, box, place } = desk();
    place();
    expect(spot.dispatchEvent).toHaveBeenCalled();
    expect([spot.style.height, box.style.top, box.style.position]).toEqual([
      '60px',
      '100px',
      'absolute',
    ]);
  });

  it('“It’s saved now.”, a lower box, keeps the warning’s room: no key is drawn up', () => {
    const { tall, spot, place } = desk();
    place();
    tall.box = 30;
    place();
    expect(spot.style.height).toBe('60px');
  });

  it('a desk with no room to give leaves the message where the screen has it', () => {
    const { tall, spot, box, place } = desk();
    tall.over = 40;
    place();
    expect([spot.style.height, box.style.position, spot.dataset.filled]).toEqual([
      '',
      '',
      undefined,
    ]);
  });
});
