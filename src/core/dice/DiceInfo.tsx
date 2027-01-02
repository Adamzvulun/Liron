// “How it works” (#1964): every number from content/core/dice.json.
import { DialogPanel } from '../ui/Panel.tsx';
import { BACK, BETS, MOST_DOWN, paysWords, ROUNDS, STAKES, TOTALS, WAYS } from './rules.ts';

const listed = (stakes: readonly number[]) =>
  `${stakes.slice(0, -1).join(', ')} or ${stakes.at(-1)}`;

/** A bet’s name, never broken before its 7. */
const named = (name: string) => name.replace(' ', '\u00a0');
const SUMS = { under: 'A sum of 2 to 6', seven: 'A sum of 7', over: 'A sum of 8 to 12' };

/** Each bet has a mark of its own, so that none is told by color alone. */
const MARKS = {
  under: ['#2E8FA3', <path key="m" d="M15 5l5 5-5 5-5-5z" />],
  seven: ['#F3E6CE', <circle key="m" cx="15" cy="10" r="4" />],
  over: ['#D8564A', <path key="m" d="M8 6h14v3H8zM8 12h14v3H8z" />],
} as const;

const Tile = ({ bet }: { bet: keyof typeof MARKS }) => (
  <svg aria-hidden="true" viewBox="0 0 30 20">
    <rect
      x=".75"
      y=".75"
      width="28.5"
      height="18.5"
      fill={MARKS[bet][0]}
      stroke="#1F110A"
      strokeWidth="1.5"
    />
    <g fill="#1F110A">{MARKS[bet][1]}</g>
  </svg>
);

export function DiceInfo({ onClose }: { onClose: () => void }) {
  const stake = STAKES[1] ?? STAKES[0] ?? 0;
  const pays = BETS[0]?.pays ?? 0;
  const ways = BETS[0]?.ways ?? 0;
  return (
    <DialogPanel
      kicker="Dice with Abu Sami"
      title="How it works"
      go="Back"
      onClose={onClose}
      settle
    >
      <div className="dice-info">
        <div className="dice-info__parts">
          <div>
            <section className="dice-info__gold">
              <h3>Waymark gold only</h3>
              <p>
                Never real money. You earn gold by learning. It can’t be bought, and it can’t be
                turned into money.
              </p>
            </section>
            <section>
              <h3>A round</h3>
              <ol>
                <li>Choose a bet and a stake: {listed(STAKES)} gold.</li>
                <li>
                  Abu Sami throws two dice under his cup and calls them, in Arabic or in Morse.
                </li>
                <li>Lift the cup. The tops of the two dice, added up, are the throw.</li>
                <li>If your bet was right, you get paid. If not, he keeps your stake.</li>
              </ol>
            </section>
            <section>
              <h3>What the bets pay</h3>
              <ul className="dice-info__bets">
                {BETS.map((b) => (
                  <li key={b.id}>
                    <b>
                      <Tile bet={b.id} />
                      {named(b.name)}
                    </b>
                    <span>
                      {SUMS[b.id]}
                      <br />
                      {paysWords(b.pays)}: bet {stake}, get {stake * b.pays}
                      <br />
                      {b.ways} in {WAYS}, about {Math.round((b.ways * 100) / WAYS)}%
                    </span>
                  </li>
                ))}
              </ul>
              <p className="panel__note">What you get includes your stake.</p>
            </section>
          </div>
          <div>
            <section>
              <h3>The {WAYS} ways two dice can fall</h3>
              <p>Each tile is one way, at the sum it makes. Each way is as likely as any other.</p>
              <ol className="dice-ways">
                {TOTALS.map((t) => (
                  <li key={t.sum}>
                    <span className="dice-ways__sum">
                      {t.sum}
                      <span className="visually-hidden">
                        , {BETS.find((b) => b.id === t.bet)?.name.toLowerCase()}:{' '}
                      </span>
                    </span>
                    <span className="dice-ways__tiles">
                      {Array.from({ length: t.ways }, (_, i) => (
                        <Tile key={i} bet={t.bet} />
                      ))}
                    </span>
                    <span className="dice-ways__count">
                      {t.ways}
                      <span className="visually-hidden"> of {WAYS} ways</span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
            <section>
              <h3>What comes back</h3>
              <p>
                On average, {BACK} of every 100 gold come back, whichever bet you choose. Say you
                bet {stake} gold {WAYS} times, and every way came up once: you would put in{' '}
                {WAYS * stake} gold and get {ways * pays * stake} back. The longer you play, the
                more it costs.
              </p>
            </section>
            <section>
              <h3>Every throw is new</h3>
              <p>
                The dice remember nothing. After five losses in a row, the next throw has the same
                chances as the first.
              </p>
            </section>
            <section>
              <h3>The limits</h3>
              <ul>
                <li>The table opens once you reach today’s goal.</li>
                <li>{ROUNDS} rounds a day.</li>
                <li>A day at the table never costs you more than {MOST_DOWN} gold.</li>
              </ul>
            </section>
            <section>
              <h3>How the throw is kept fair</h3>
              <p>
                Waymark takes your stake first, and only then throws. Your bet, your gold and your
                earlier rounds change nothing. Once thrown, the dice stay as they are, even if you
                leave before the cup is lifted.
              </p>
            </section>
          </div>
        </div>
      </div>
    </DialogPanel>
  );
}
