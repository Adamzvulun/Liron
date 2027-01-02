// A ware of the house as it will stand at home (#1365): the corner room's own walls, floor and
// piece, cropped around it. For the Market's board and its "See it at home".
import { useEffect, useId, useRef, useState } from 'react';
import type { Look } from '../../avatar/looks.ts';
import { shapes, shapesOf, useShapes } from '../../avatar/shapes.ts';
import { wallAt } from '../decorate.ts';
import { STYLES, type Layout, type Placed } from '../layout.ts';
import type { Cell } from '../path.ts';
import { DEFS } from '../uses.ts';
import { Figure } from './Figure.tsx';
import { floorPoint } from './grid.ts';
import { FLOOR_OUTLINE, ROOM_BOX, roomScene, type Drawn } from './pictures.ts';
import type { Box } from './view.ts';
import { pose, standing, UNIT } from './walk.ts';
import { WALL_PLACES } from './walls.ts';

/** Where a floor piece and a rug are shown, with a wall behind them; and a wall piece's place. */
const [STANDS, LIES, HANGS]: [Cell, Cell, number] = [[6, 1], [5, 2], 4];
/** The least of the stage's width a picture shows: on the board, and large. */
const [NEAR, FAR] = [300, 640];
/** A figure around the point it stands on: left, top, right, bottom. */
const PERSON = [-70, -250, 70, 20] as const;

/** A 4 by 3 view around these corners, never narrower than `least`. */
function around(least: number, xs: number[], ys: number[]): Box {
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const width = Math.max(least, (x1 - x0) * 1.3, ((y1 - y0) * 1.2 * 4) / 3);
  const height = (width * 3) / 4;
  return [(x0 + x1) / 2 - width / 2, Math.max(0, (y0 + y1) / 2 - height / 2), width, height];
}

/** You, on a square, to show how large things are. */
function You({ look, on }: { look: Look; on: Cell }) {
  useShapes(shapesOf(look));
  if (!shapes.figure(look)) return null;
  const [x, y] = floorPoint(on[0] + 0.5, on[1] + 0.5);
  return (
    <g data-you="" transform={`translate(${x} ${y})`}>
      <ellipse cx={4} cy={4} rx={66 * UNIT} ry={14 * UNIT} fill="#2a1810" fillOpacity={0.3} />
      <Figure look={look} facing={pose(standing(on))} sit={false} />
    </g>
  );
}

export function WarePicture({
  id,
  home,
  look,
  className,
  onIn,
  onLost,
  lazy = false,
  bare = false,
}: {
  id: string;
  /** Your walls and floor. */
  home: Pick<Layout, 'wallpaper' | 'floor'>;
  /** Given for the large picture, which has you in it. */
  look?: Look;
  className?: string;
  /** All its pictures have arrived. */
  onIn?: () => void;
  /** One of them couldn't be loaded. */
  onLost: () => void;
  /** Its files are asked for only when it comes near the screen. */
  lazy?: boolean;
  /** The piece alone, filling the picture: no walls, floor or shadow. For a piece, not a style. */
  bare?: boolean;
}) {
  const clip = useId();
  // The ref is told of each arrival at once, also when several land before the next draw.
  const got = useRef(new Set<string>());
  const [here, setHere] = useState<readonly string[]>([]);
  // `loading="lazy"` isn't there for an SVG `image`: until near, it has no address.
  const [near, setNear] = useState(!lazy || typeof IntersectionObserver === 'undefined');
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (near || !svg.current) return;
    const watch = new IntersectionObserver(
      (seen) => {
        if (seen.some((s) => s.isIntersecting)) setNear(true);
      },
      { rootMargin: '200px' },
    );
    watch.observe(svg.current);
    return () => watch.disconnect();
  }, [near]);
  const style = STYLES.find((s) => s.id === id);
  const def = DEFS.get(id);
  if (!style && !def) return null;
  const at: Placed | null = !def
    ? null
    : def.place === 'wall'
      ? wallAt(def, HANGS)
      : { id, at: [...(def.place === 'rug' ? LIES : STANDS)] as [number, number], facing: 'left' };
  const scene = roomScene({
    v: 1,
    wallpaper: home.wallpaper,
    floor: home.floor,
    ...(style && { [style.part]: style.style }),
    pieces: at ? [at] : [],
  });
  const piece = scene.hung[0] ?? scene.standing[0];
  // Clear of the piece, to its right on the screen: beside it, on the floor under its wall too.
  const [col, row] = def?.place === 'rug' ? LIES : STANDS;
  const beside: Cell = !def
    ? [8, 4]
    : def.place === 'wall'
      ? [(WALL_PLACES[HANGS]?.square ?? 0) + def.size[0] + 3, 1]
      : [col + def.size[0] + 1, row - 1];
  const [fx, fy] = floorPoint(beside[0] + 0.5, beside[1] + 0.5);
  const [cx, cy] = floorPoint(0, 0);
  const alone = bare ? piece : undefined;
  const view: Box = alone
    ? (alone.box as Box)
    : piece
      ? around(
          look ? FAR : NEAR,
          [piece.box[0], piece.box[0] + piece.box[2], ...(look ? [fx + PERSON[2]] : [])],
          [piece.box[1], piece.box[1] + piece.box[3], ...(look ? [fy + PERSON[1], fy] : [])],
        )
      : // A wallpaper or floor: the whole room large, else the back corner.
        look
        ? ROOM_BOX
        : around(440, [cx], [cy + (style?.part === 'floor' ? 40 : -80)]);
  const [boxX, boxY, boxW, boxH] = ROOM_BOX;
  const hrefs = alone ? [alone.href] : [scene.floor, scene.walls, ...(piece ? [piece.href] : [])];
  const all = hrefs.every((href) => here.includes(href));
  const picture = (href: string, x: number, y: number, width: number, height: number) => (
    <image
      key={href}
      data-piece={href === piece?.href ? id : undefined}
      href={near ? href : undefined}
      {...{ x, y, width, height }}
      onLoad={() => {
        got.current.add(href);
        setHere([...got.current]);
        if (hrefs.every((h) => got.current.has(h))) onIn?.();
      }}
      onError={onLost}
    />
  );
  const drawn = ({ href, box }: Drawn) =>
    picture(href, ...(box as [number, number, number, number]));
  return (
    <svg ref={svg} className={className} viewBox={view.join(' ')} aria-hidden="true">
      {/* Nothing until it is whole: a piece never stands in the dark. */}
      <g visibility={all ? undefined : 'hidden'}>
        {!alone && (
          <>
            {picture(scene.floor, boxX, boxY, boxW, boxH)}
            {picture(scene.walls, boxX, boxY, boxW, boxH)}
            {piece?.shadow && (
              <>
                <clipPath id={clip}>
                  <polygon points={FLOOR_OUTLINE} />
                </clipPath>
                <path
                  d={piece.shadow}
                  clipPath={`url(#${clip})`}
                  fill="#2a1810"
                  fillOpacity={0.22}
                />
              </>
            )}
          </>
        )}
        {piece && drawn(piece)}
        {look && <You look={look} on={beside} />}
      </g>
    </svg>
  );
}
