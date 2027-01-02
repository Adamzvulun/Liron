const PIPS: Record<number, string> = {
  1: '11',
  2: '00 22',
  3: '00 11 22',
  4: '00 02 20 22',
  5: '00 02 11 20 22',
  6: '00 01 02 20 21 22',
};

/** One die’s face, small, beside the words that say it. */
export const Die = ({ face }: { face: number }) => (
  <svg className="dice__die" viewBox="0 0 40 40" aria-hidden="true">
    <rect x="1.5" y="1.5" width="37" height="37" rx="7" />
    {(PIPS[face] ?? '').split(' ').map((at) => (
      <circle key={at} cx={10 + 10 * Number(at[0])} cy={10 + 10 * Number(at[1])} r="3.5" />
    ))}
  </svg>
);
