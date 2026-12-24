// The Guidebook's pictures (#976): crops of the city's own art (art/guidebook/crop.py) and the
// room's furniture. Only the book imports this, so nothing here is in the first load.
const crops = import.meta.glob<string>('../../assets/guide/*.avif', {
  eager: true,
  query: '?url',
  import: 'default',
});
const pieces = import.meta.glob<string>(
  '../../assets/corner/pieces/home-{cupboard.room,desk.room,letterbox.left,shelf.left.trophies}.avif',
  { eager: true, query: '?url', import: 'default' },
);

/** A page's picture, small for its tile and large for the page: a city page's id, or a building. */
export function pictureOf(name: string) {
  const tile = crops[`../../assets/guide/${name}-360.avif`];
  const large = crops[`../../assets/guide/${name}-720.avif`];
  return tile && large ? { tile, large } : undefined;
}

/** A part's small picture, as content names it. */
export const partPicture = (name: string) => pieces[`../../assets/corner/pieces/${name}.avif`];
