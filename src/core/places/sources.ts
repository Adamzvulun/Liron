// Which file of a place's picture a screen takes. No file addresses here (the caller turns a name
// into one), so the build reads the same rules to ask for the square's picture early (vite.config.ts).
import places from '../../assets/places/places.json' with { type: 'json' };
import { SHORT, WIDE_SHOWN } from '../city/layout.ts';

export type PlaceId = keyof typeof places;

/** The screens that get a place's tall picture (780 × 1688), where it has one (ADR 0071). */
export const PORTRAIT = '(orientation: portrait)';
/** Windows taller than wide (city/useStage.ts): they get the square's tall picture (#1472). */
export const TALLER = '(max-aspect-ratio: 999/1000)';
/** An upright tablet or computer window, from 600 px wide: it takes the square's 1440 × 2400. */
export const TALLER_BIG = `${TALLER} and (min-width: 600px)`;
/** How wide `object-fit: cover` draws a 16:9 picture that fills the screen. */
export const SIZES = 'max(100vw, 177.78vh)';
/** The square is drawn further back (city/layout.ts, `wideFit`): `box` wide, not 16:9. */
const [, , boxWide = 0, boxHigh = 1] = places.square.box;
const percent = (share: number) => `${(share * 100).toFixed(2)}`;
const SQUARE_SIZES = `max(${percent(boxWide / WIDE_SHOWN)}vw, ${percent(boxWide / boxHigh)}vh)`;

export function sourcesOf(place: PlaceId, fileUrl: (file: string) => string) {
  const url = ({ file }: { file: string }) => fileUrl(file);
  const { pictures, ground } = places[place];
  const wide = pictures.filter((p) => p.width > p.height);
  // A square picture is for a phone too, where there is none taller than wide (the Stranger's table).
  const tallOne =
    pictures.find((p) => p.height > p.width) ?? pictures.find((p) => p.height === p.width);
  // The square has its own, drawn past the stage on every side (`box`, in places.json).
  const back = place === 'square' ? places.square : undefined;
  const media = back ? TALLER : PORTRAIT;
  // A phone on its side takes the square's smallest file, however dense its screen: memory
  // crashed it once (#958).
  const short = back && url(back.short);
  // An upright phone takes the smaller file, however dense its screen: memory again.
  const tall = back ? url(back.tallSmall) : tallOne && url(tallOne);
  const tallBig = back && url(back.tall);
  return {
    ground,
    media,
    short,
    tall,
    tallBig,
    /** `[media query, file]`: the first that matches wins; none does, then `srcSet` and `sizes`. */
    sources: [
      [TALLER_BIG, tallBig],
      [media, tall],
      [SHORT, short],
    ].filter((s): s is [string, string] => !!s[1]),
    sizes: back ? SQUARE_SIZES : SIZES,
    src: wide.map(url)[0],
    srcSet: wide.map((p) => `${url(p)} ${p.width}w`).join(', '),
  };
}
