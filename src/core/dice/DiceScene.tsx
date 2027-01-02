// The picture of the table across from Abu Sami (#1964). A plain placeholder: the art drops in
// here, so nothing else on the screen knows how it is drawn.
export interface DiceSceneProps {
  /** What lies on the tray once the cup is lifted; null while it covers them, or before a throw. */
  dice: readonly [number, number] | null;
  /** Why the table takes no throw today. */
  closed: 'goal' | 'rounds' | 'down' | null;
}

export function DiceScene({ dice, closed }: DiceSceneProps) {
  return (
    <div className="dice__scene" aria-hidden="true" data-closed={closed ?? undefined}>
      {dice ? `${dice[0]} · ${dice[1]}` : ''}
    </div>
  );
}
