import places from '../../assets/places/places.json';
import { SHORT, UPRIGHT_SHOWN, WIDE_SHOWN } from '../city/layout.ts';

export type PlaceId = keyof typeof places;

/** The screens that get a place's tall picture (780 × 1688), where it has one (ADR 0071). */
export const PORTRAIT = '(orientation: portrait)';
/** Windows taller than wide (city/useStage.ts): they get the square's tall picture (#1472). */
export const TALLER = '(max-aspect-ratio: 999/1000)';
/** How wide `object-fit: cover` draws a 16:9 picture that fills the screen. */
export const SIZES = 'max(100vw, 177.78vh)';
/** The square is drawn further back (city/layout.ts, `wideFit`): `box` wide, not 16:9. */
const [, , boxWide = 0, boxHigh = 1] = places.square.box;
const percent = (share: number) => `${(share * 100).toFixed(2)}`;
const SQUARE_SIZES = `max(${percent(boxWide / WIDE_SHOWN)}vw, ${percent(boxWide / boxHigh)}vh)`;

const [, , tallWide = 0, tallHigh = 1] = places.square.tall.box;
/** Upright, how wide the square's tall picture is drawn, so a small screen takes the smaller file. */
const TALL_SIZES = `max(${percent(tallWide / UPRIGHT_SHOWN)}vw, ${percent(tallWide / tallHigh)}vh)`;

const files = import.meta.glob<string>('../../assets/places/*.avif', {
  eager: true,
  query: '?url',
  import: 'default',
});
// tests/places-pictures.test.ts holds every listed file to exist.
export const fileUrl = (file: string) => files[`../../assets/places/${file}`] ?? '';
const url = ({ file }: { file: string }) => fileUrl(file);

export function pictureSources(place: PlaceId) {
  const { pictures, ground } = places[place];
  const wide = pictures.filter((p) => p.width > p.height);
  // A square picture is for a phone too, where there is none taller than wide (the Stranger's table).
  const tall =
    pictures.find((p) => p.height > p.width) ?? pictures.find((p) => p.height === p.width);
  // The square has its own, drawn past the stage on every side (`box`, in places.json).
  const back = place === 'square' ? places.square : undefined;
  return {
    ground,
    media: back ? TALLER : PORTRAIT,
    // A phone on its side takes the square's smallest file, however dense its screen: memory
    // crashed it once (#958).
    short: back && url(back.short),
    sizes: back ? SQUARE_SIZES : SIZES,
    src: wide.map(url)[0],
    srcSet: wide.map((p) => `${url(p)} ${p.width}w`).join(', '),
    tall: back
      ? [back.tallSmall, back.tall].map((p) => `${url(p)} ${p.width}w`).join(', ')
      : tall && url(tall),
    tallSizes: back && TALL_SIZES,
  };
}

/**
 * One of a place's cut-outs (art/README.md) as the wide and the tall picture have it: its file, and
 * its width as a share of that picture's.
 */
export function cutoutSources(place: PlaceId, name: string) {
  const all: {
    width: number;
    height: number;
    cutouts?: Record<string, { file: string; width: number }>;
  }[] = places[place].pictures;
  const of = (wide: boolean) => {
    const picture = all.find((p) => p.width > p.height === wide) ?? all[0];
    const cut = picture?.cutouts?.[name];
    if (!picture || !cut) throw new Error(`places.json has no cut-out "${name}" in ${place}`);
    return { src: url(cut), share: cut.width / picture.width };
  };
  return { wide: of(true), tall: of(false) };
}

const savesData = () =>
  !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

/** Asks for the file this screen shows of one place; returns the image that is loading it. */
function fetchPicture(id: PlaceId) {
  // The square's lit windows too, so a road step shows them as soon as the player is back.
  if (id === 'square')
    for (const place of Object.values(places.square.stage.places))
      if ('lit' in place) new Image().src = fileUrl(place.lit.file);
  const { srcSet, sizes, tall, tallSizes, short, media } = pictureSources(id);
  const img = new Image();
  if (tall && window.matchMedia(media).matches) {
    if (tallSizes) {
      img.sizes = tallSizes;
      img.srcset = tall;
    } else img.src = tall;
  } else if (short && window.matchMedia(SHORT).matches) img.src = short;
  else {
    img.sizes = sizes;
    img.srcset = srcSet;
  }
  return img;
}

const asked = new Set<PlaceId>();

/**
 * Asks now for pictures the player is on the way to: each once, unless one failed, and nothing when
 * the browser asks to save data.
 */
export function fetchPicturesAhead(ids: readonly PlaceId[]) {
  if (savesData()) return;
  for (const id of ids) {
    if (asked.has(id)) continue;
    asked.add(id);
    fetchPicture(id).onerror = () => asked.delete(id);
  }
}

/**
 * Asks for places' pictures once the page is idle, so a hall opens with its rooms already there.
 * Nothing when the browser asks to save data. Returns what calls it off.
 */
export function fetchPicturesWhenIdle(ids: readonly PlaceId[]): () => void {
  if (savesData()) return () => {};
  const fetchAll = () => {
    for (const id of ids) fetchPicture(id);
  };
  // Safari has no requestIdleCallback.
  if (typeof window.requestIdleCallback === 'function') {
    const idle = window.requestIdleCallback(fetchAll, { timeout: 3000 });
    return () => window.cancelIdleCallback(idle);
  }
  const later = setTimeout(fetchAll, 1500);
  return () => clearTimeout(later);
}
