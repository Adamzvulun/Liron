/** A card’s writing: a dot is one unit, a dash two and a half (core/pairs/pairs.css). */
export const PairCode = ({ of }: { of: string }) => (
  <span className="pairs__code">
    {[...of].map((mark, i) => (
      <span key={i} className={mark === '-' ? 'dash' : 'dot'} />
    ))}
  </span>
);
