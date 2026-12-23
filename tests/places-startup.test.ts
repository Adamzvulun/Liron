import { describe, expect, it } from 'vitest';
import places from '../src/assets/places/places.json';
import list, { squareStage } from 'virtual:places-startup';
import { startupList } from '../vite.config.ts';

describe('what the startup script carries of the places (#1047)', () => {
  it('is each place’s color and picture sizes, and none of its outlines or cut-outs', () => {
    expect(Object.keys(list)).toEqual(Object.keys(places));
    for (const place of Object.values(list)) {
      expect(Object.keys(place)).toEqual(['ground', 'pictures']);
      for (const picture of place.pictures)
        expect(Object.keys(picture)).toEqual(['file', 'width', 'height']);
    }
  });

  it('keeps the square’s stage apart, so only a screen that asks for it takes it', () => {
    const stage = { places: { khan: { outline: [[1, 2]] } } };
    const made = startupList(JSON.stringify({ square: { ground: '#000', pictures: [], stage } }));
    const [first, second] = made.split('\n');
    expect(first).not.toContain('outline');
    expect(second).toContain('outline');
    expect(squareStage).toEqual('stage' in places.square ? places.square.stage : null);
  });
});
