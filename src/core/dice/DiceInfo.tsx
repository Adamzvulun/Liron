// “How it works” (#1964): every number from content/core/dice.json.
import { DialogPanel } from '../ui/Panel.tsx';
import {
  AVERAGE,
  BACK,
  BETS,
  MOST_DOWN,
  paysWords,
  ROUNDS,
  STAKES,
  TOTALS,
  WAYS,
} from './rules.ts';

const listed = (stakes: readonly number[]) =>
  `${stakes.slice(0, -1).join(', ')} or ${stakes.at(-1)}`;

/** The 36 ways by total: the number on each column and the mark in each square read without color. */
export function Ways() {
  return (
    <ol className="dice__graph">
      {TOTALS.map(({ sum, ways, bet }) => (
        <li key={sum} className={`is-${bet}`}>
          <span className="visually-hidden">
            Total {sum}: {ways} of {WAYS} ways
          </span>
          <span className="dice__total" aria-hidden="true">
            {sum}
          </span>
          <span className="dice__column" aria-hidden="true">
            {Array.from({ length: ways }, (_, i) => (
              <span key={i} />
            ))}
          </span>
          <span className="dice__count" aria-hidden="true">
            {ways}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function DiceInfo({ onClose }: { onClose: () => void }) {
  const stake = STAKES[1] ?? STAKES[0] ?? 0;
  const bet = BETS[0];
  return (
    <DialogPanel
      kicker="Dice with Abu Sami"
      title="How it works"
      go="Close"
      onClose={onClose}
      settle
    >
      <div className="dice__info">
        <h3>A round</h3>
        <p>
          Choose a bet and a stake, then press Throw. Abu Sami throws two dice under his cup and
          calls them. Lift the cup to see them.
        </p>
        <h3>The bets</h3>
        <ul>
          {BETS.map((b) => (
            <li key={b.id}>
              <b>{b.name}</b>: {paysWords(b.pays).toLowerCase()}, {b.ways} in {WAYS}
            </li>
          ))}
        </ul>
        <h3>The {WAYS} ways two dice can fall</h3>
        <Ways />
        <ul className="dice__key">
          {BETS.map((b) => (
            <li key={b.id} className={`is-${b.id}`}>
              <span aria-hidden="true" />
              {b.name}: {b.ways} ways
            </li>
          ))}
        </ul>
        <h3>What comes back</h3>
        <p>{AVERAGE}</p>
        {bet && (
          <p>
            For example: {WAYS} rounds of {stake} gold on {bet.name} cost {WAYS * stake} gold. If
            each of the {WAYS} ways came up once, {bet.ways * bet.pays * stake} gold would come
            back, which is {BACK} of every 100.
          </p>
        )}
        <h3>The limits</h3>
        <ul>
          <li>The table opens once you reach today’s goal.</li>
          <li>You can play {ROUNDS} rounds a day.</li>
          <li>Each stake is {listed(STAKES)} gold.</li>
          <li>The table closes before you can be down more than {MOST_DOWN} gold in a day.</li>
        </ul>
        <h3>A fair throw</h3>
        <p>
          Each throw is new: what came up before changes nothing. Waymark takes your stake first,
          then its database throws the dice from a strong random source, with each of the {WAYS}{' '}
          ways equally likely.
        </p>
        <p>Played with Waymark gold only. Never real money.</p>
      </div>
    </DialogPanel>
  );
}
