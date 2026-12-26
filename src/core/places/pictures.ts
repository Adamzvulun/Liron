import places from '../../assets/places/places.json';
import { sourcesOf, type PlaceId } from './sources.ts';

export { PORTRAIT, SIZES, TALLER, TALLER_BIG, type PlaceId } from './sources.ts';

const files = import.meta.glob<string>('../../assets/places/*.avif', {
  eager: true,
  query: '?url',
  import: 'default',
});
// tests/places-pictures.test.ts holds every listed file to exist.
export const fileUrl = (file: string) => files[`../../assets/places/${file}`] ?? '';
const url = ({ file }: { file: string }) => fileUrl(file);

export const pictureSources = (place: PlaceId) => sourcesOf(place, fileUrl);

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

export const savesData = () =>
  !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

/** Asks for the file this screen shows of one place; returns the image that is loading it. */
function fetchPicture(id: PlaceId) {
  // The square's lit windows too, so a road step shows them as soon as the player is back.
  if (id === 'square')
    for (const place of Object.values(places.square.stage.places))
      if ('lit' in place) new Image().src = fileUrl(place.lit.file);
  const { srcSet, sizes, sources } = pictureSources(id);
  const img = new Image();
  const match = sources.find(([media]) => window.matchMedia(media).matches);
  if (match) img.src = match[1];
  else {
    img.sizes = sizes;
    img.srcset = srcSet;
  }
  return img;
}

const asked = new Set<PlaceId>();

/**
 * Asks now for pictures the player is on the way to: each once, unless one failed, and nothing when
 * the browser asks to save data. One after another, in the order given: the first is the one seen,
 * and on a slow line a second beside it would hold it back (#137).
 */
export function fetchPicturesAhead(ids: readonly PlaceId[]) {
  if (savesData()) return;
  const fresh = ids.filter((id) => !asked.has(id));
  for (const id of fresh) asked.add(id);
  const from = (i: number) => {
    const id = fresh[i];
    if (!id) return;
    const img = fetchPicture(id);
    img.onload = () => from(i + 1);
    img.onerror = () => {
      asked.delete(id);
      from(i + 1);
    };
  };
  from(0);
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
