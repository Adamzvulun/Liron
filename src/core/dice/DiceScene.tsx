// The picture of the table across from Abu Sami (#1964, docs/design/dice-table-v0): the art and
// where its pieces lie are src/assets/dice/. Nothing else on the screen knows how it is drawn.
import { useEffect } from 'react';
import table from '../../assets/dice/table.json';
import { useMedia } from '../useMedia.ts';

const files = import.meta.glob<string>('../../assets/dice/*.avif', {
  eager: true,
  query: '?url',
  import: 'default',
});
const url = (file: string) => files[`../../assets/dice/${file}`] ?? '';
const pct = (share: number) => `${+(share * 100).toFixed(4)}%`;

export interface DiceSceneProps {
  /** Null while the table is read, or couldn’t be: only the ground’s color. */
  show: 'cup' | 'lifted' | 'closed' | 'today' | null;
  /** What lies on the tray once the cup is lifted; null while it covers them. */
  dice: readonly [number, number] | null;
  /** He takes it calmly: laid over him after a loss. */
  calm?: boolean;
}

export function DiceScene({ show, dice, calm = false }: DiceSceneProps) {
  const wide = useMedia('(min-width: 63em) and (min-aspect-ratio: 5 / 4)');
  const picture = table.pictures[wide ? 0 : 1];
  // All that a round can show, before the lift: no request then tells the throw.
  useEffect(() => {
    if (!picture) return;
    const { files: states, dice: sheet, calm: face } = picture;
    for (const file of [states.cup, states.lifted, sheet.file, face.file])
      new Image().src = url(file);
  }, [picture]);
  if (!picture) return null;
  const { width, height } = picture;
  const [left = 0, top = 0, right = 0, bottom = 0] = picture.calm.box;
  const at = ([x = 0, y = 0]: number[], [w = 0, h = 0]: number[]) => ({
    left: pct(x / width),
    top: pct(y / height),
    width: pct(w / width),
    height: pct(h / height),
  });
  return (
    <div className="dice__stage" aria-hidden="true" style={{ background: table.ground }}>
      {show && <img className="dice__picture" src={url(picture.files[show])} alt="" />}
      {calm && (
        <img
          className="dice__calm"
          src={url(picture.calm.file)}
          alt=""
          style={at([left, top], [right - left, bottom - top])}
        />
      )}
      {dice?.map((face, row) => (
        <span
          key={row}
          className="dice__die"
          data-face={face}
          style={{
            ...at(row ? picture.dice.right : picture.dice.left, picture.dice.cell),
            backgroundImage: `url(${url(picture.dice.file)})`,
            backgroundSize: '600% 200%',
            backgroundPosition: `${(face - 1) * 20}% ${row * 100}%`,
          }}
        />
      ))}
    </div>
  );
}
