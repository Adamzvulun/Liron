import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlacePicture } from './PlacePicture.tsx';
import { StationPicture } from './StationPicture.tsx';
import places from '../../assets/places/places.json';
import {
  PORTRAIT,
  TALLER,
  TALLER_BIG,
  fetchPicturesAhead,
  fetchPicturesWhenIdle,
  pictureSources,
  type PlaceId,
} from './pictures.ts';

// The fade and which file a real screen takes are tests/e2e/place-picture.spec.ts's.
describe('a place shown as a picture (#1037)', () => {
  it('asks a tall screen for the tall picture and any other for the wide one', () => {
    const html = renderToStaticMarkup(<PlacePicture place="court" />);
    expect(html).toContain(`<source media="${PORTRAIT}" srcSet="`);
    expect(html).toMatch(/<source [^>]*srcSet="[^" ]*court-780[^" ]*\.avif"/);
    expect(html).toMatch(/<img src="[^"]*court-1920[^"]*" srcSet="[^" ]*court-1920[^" ]* 1920w"/);
    expect(html).toContain('alt=""');
  });

  it('offers the square’s large tall picture to a wide upright window, smaller ones to phones', () => {
    const html = renderToStaticMarkup(<PlacePicture place="square" />);
    expect(html).toMatch(
      /<source media="\(max-aspect-ratio: 999\/1000\) and \(min-width: 600px\)" srcSet="(?![^"]*1080)[^" ]*square-tall[^" ]*"\/><source media="\(max-aspect-ratio: 999\/1000\)" srcSet="[^" ]*square-tall-1080[^" ]*"\/><source media="\(max-height: 500px\)" srcSet="[^" ]*square-1700[^" ]*"\/>/,
    );
    // Drawn 2560 of the 2400 across the view, or as tall as the window: not 16:9 (#1472).
    expect(html).toContain('sizes="max(106.67vw, 142.22vh)"');
    expect(html).toMatch(/srcSet="[^" ]*square-1920[^" ]* 1920w, [^" ]*square-2560[^" ]* 2560w"/);
  });

  it('gives a phone a square picture where none is taller than wide, and no other place', () => {
    expect(pictureSources('stranger-table').tall).toMatch(/stranger-table-640[^ ]*\.avif$/);
    expect(pictureSources('stranger-table').src).toMatch(/stranger-table-1200[^ ]*\.avif$/);
    for (const [id, { pictures }] of Object.entries(places)) {
      const { tall } = pictureSources(id as PlaceId);
      const taller = pictures.find((p) => p.height > p.width)?.file.replace('.avif', '');
      if (id !== 'stranger-table' && id !== 'square')
        expect(tall?.includes(taller ?? '?') ?? !taller, id).toBe(true);
    }
  });

  it('puts the square’s picture ahead of the rest, and no other', () => {
    expect(renderToStaticMarkup(<PlacePicture place="square" />)).toContain('fetchPriority="high"');
    expect(renderToStaticMarkup(<PlacePicture place="court" />)).toContain('fetchPriority="auto"');
  });

  it('shows a picture that is already here at once, and waits for one that isn’t', () => {
    const children = PlacePicture({ place: 'square' }).props.children as ReactElement<{
      ref: (img: object | null) => void;
    }>[];
    const img = children.at(-1);
    const add = vi.fn();
    img?.props.ref({ complete: false, naturalWidth: 0, classList: { add } });
    // Done loading with no picture: it failed.
    img?.props.ref({ complete: true, naturalWidth: 0, classList: { add } });
    img?.props.ref(null);
    expect(add).not.toHaveBeenCalled();
    img?.props.ref({ complete: true, naturalWidth: 1920, classList: { add } });
    expect(add).toHaveBeenCalledWith('place-picture--in');
  });

  it('names its room behind a screen, and darkens it unless asked not to', () => {
    const behind = (el: ReactElement) => /^<div ([^>]*)>/.exec(renderToStaticMarkup(el))?.[1];
    expect(behind(<StationPicture place="inn-table" />)).toBe(
      'class="hall-backdrop station-picture" aria-hidden="true" data-hall="inn"',
    );
    expect(behind(<StationPicture place="notices" plain />)).toBe(
      'class="hall-backdrop" aria-hidden="true" data-hall="board"',
    );
    expect(behind(<StationPicture place="market" plain />)).toContain('data-hall="market"');
  });

  it('knows its places', () => {
    // @ts-expect-error: an unknown place is a type error (tsc -b checks this line)
    const unknown = () => <PlacePicture place="nowhere" />;
    expect(unknown).toBeTypeOf('function');
  });
});

describe('fetching pictures ahead (#1037)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** Every Image made, on a screen of this shape. */
  function screen({ portrait = false, big = false, short = false, saveData = false } = {}) {
    vi.useFakeTimers();
    const asked: { src?: string; srcset?: string; sizes?: string }[] = [];
    vi.stubGlobal('Image', function () {
      const img = {};
      asked.push(img);
      return img;
    });
    const win: Record<string, unknown> = {
      matchMedia: (media: string) => ({
        matches:
          media === TALLER_BIG ? big : media === PORTRAIT || media === TALLER ? portrait : short,
      }),
    };
    vi.stubGlobal('window', win);
    vi.stubGlobal('navigator', { connection: { saveData } });
    return { asked, win };
  }

  it('waits for an idle page, then asks for the file this screen shows', () => {
    const { asked } = screen({ portrait: true });
    fetchPicturesWhenIdle(['court', 'square']);
    expect(asked).toHaveLength(0);
    vi.runAllTimers();
    expect(asked.map((i) => i.src ?? i.srcset)).toEqual([
      expect.stringMatching(/court-780/),
      // The square's lit windows come with it.
      expect.stringMatching(/square-lit-/),
      expect.stringMatching(/square-lit-/),
      expect.stringMatching(/square-lit-/),
      expect.stringMatching(/square-lit-/),
      expect.stringMatching(/square-tall/),
    ]);
  });

  it.each([
    ['an upright phone for the square’s 1080 file, however dense', false, /square-tall-1080/],
    ['an upright window from 600 px wide for its large one', true, /square-tall(?!-1080)/],
  ])('asks %s, as the picture does (#1472)', (_, big, file) => {
    const { asked } = screen({ portrait: true, big });
    // Not fetchPicturesAhead: it asks for each place once, and another test has asked already.
    fetchPicturesWhenIdle(['square']);
    vi.runAllTimers();
    expect(asked.at(-1)?.src).toMatch(file);
    expect(asked.at(-1)?.srcset).toBeUndefined();
  });

  it('asks a phone on its side for the one smaller file, as the picture does (#1472)', () => {
    const { asked } = screen({ short: true });
    // Not fetchPicturesAhead: it asks for each place once, and another test has asked already.
    fetchPicturesWhenIdle(['square']);
    vi.runAllTimers();
    expect(asked.at(-1)?.src).toMatch(/square-1700/);
    expect(asked.at(-1)?.srcset).toBeUndefined();
  });

  it('asks a wide screen for the wide picture', () => {
    const { asked } = screen();
    fetchPicturesWhenIdle(['court']);
    vi.runAllTimers();
    expect(asked[0]?.srcset).toMatch(/court-1920.* 1920w$/);
    expect(asked[0]?.src).toBeUndefined();
  });

  it('asks for nothing when the browser saves data, or once called off', () => {
    const { asked: saving } = screen({ saveData: true });
    fetchPicturesWhenIdle(['court']);
    vi.runAllTimers();
    expect(saving).toHaveLength(0);

    const { asked } = screen();
    fetchPicturesWhenIdle(['court'])();
    vi.runAllTimers();
    expect(asked).toHaveLength(0);
  });

  it('asks ahead one after another, each once, and again only after it failed', () => {
    const { asked } = screen();
    const load = (i: number) => (asked[i] as unknown as { onload: () => void }).onload();
    const fail = (i: number) => (asked[i] as unknown as { onerror: () => void }).onerror();
    fetchPicturesAhead(['ground', 'lamp']);
    fetchPicturesAhead(['ground', 'lamp']); // a pointer still moving over the door
    expect(asked).toHaveLength(1);
    expect(asked[0]?.srcset).toMatch(/ground-1920/);
    fail(0); // the next is asked for all the same
    expect(asked).toHaveLength(2);
    expect(asked[1]?.srcset).toMatch(/lamp-1920/);
    fetchPicturesAhead(['ground', 'lamp']);
    expect(asked).toHaveLength(3);
    expect(asked[2]?.srcset).toMatch(/ground-1920/);
    load(1);
    load(2);
    fetchPicturesAhead(['ground', 'lamp']);
    expect(asked).toHaveLength(3);
  });

  it('asks nothing ahead when the browser saves data', () => {
    const { asked } = screen({ saveData: true });
    fetchPicturesAhead(['court']);
    expect(asked).toHaveLength(0);
  });

  it('uses the idle callback where the browser has one', () => {
    const { asked, win } = screen();
    const cancel = vi.fn();
    win.requestIdleCallback = (run: () => void) => (run(), 7);
    win.cancelIdleCallback = cancel;
    fetchPicturesWhenIdle(['court'])();
    expect(asked).toHaveLength(1);
    expect(cancel).toHaveBeenCalledWith(7);
  });
});
