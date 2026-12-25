import { paintThing } from '../avatar/figure.ts';
import { DYES, type Look } from '../avatar/looks.ts';
import { shapes, useShapes } from '../avatar/shapes.ts';
import { boundsOf } from './bounds.ts';

/**
 * A piece of gear as the thing itself (#1045): only its shapes, fitted to the frame. The frame
 * stands empty until the drawing is here, and for as long as it fails.
 */
export function WareThing({ id, look }: { id: string; look: Look }) {
  useShapes([id]);
  const piece = shapes.piece(id);
  const art = piece ? paintThing(look, id, piece) : '';
  const box = boundsOf(art);
  return (
    <span className="market__thing" data-ware={id}>
      {/* The markup is our own files' shapes and validated look values, as in Avatar. */}
      <svg aria-hidden="true" viewBox={box?.join(' ')} dangerouslySetInnerHTML={{ __html: art }} />
    </span>
  );
}

const INK = '#2A1810';

/** A dye: its cloth, hung over a rod. */
export function DyeCloth({ id }: { id: string }) {
  const dye = DYES.find((d) => d.id === id);
  return (
    <span className="market__thing" data-ware={id}>
      <svg aria-hidden="true" viewBox="0 0 100 100">
        {dye && (
          <g stroke={INK} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
            <path d="M20 18H80L86 86L72 91L60 85L48 92L34 86L14 90Z" fill={dye.mid} />
            <path d="M36 27L31 85L43 89L47 27ZM62 27L68 87L78 87L72 27Z" fill={dye.dark} />
            <path d="M20 18H80L81 29H19Z" fill={dye.light} />
            <path d="M8 18H92" fill="none" strokeWidth="9" />
            <path d="M8 18H92" fill="none" stroke="#8A5A32" strokeWidth="4" />
          </g>
        )}
      </svg>
    </span>
  );
}
