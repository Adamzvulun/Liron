import { useEffect, useState } from 'react';
import { Button } from '../ui/Button.tsx';
import { Panel } from '../ui/Panel.tsx';
import { CoinIcon } from '../player/icons.tsx';
import {
  leagueVsLast,
  ordinal,
  TogetherError,
  type League,
  type TogetherSource,
} from './together.ts';
import './together.css';

/**
 * "This week’s league" on the Notice Board (#571): you and your friends by this week’s XP. Last
 * week's place pays gold by bracket (top 3, next 5, next 5), collected once. Shown only to a
 * player with a friend; hidden if the request fails.
 */
export function WeeklyLeague({
  source,
  onPurse,
}: {
  source: TogetherSource;
  /** Takes a ticket for the purse; the returned function shows the gold after collecting. */
  onPurse: () => (gold: number) => void;
}) {
  const [league, setLeague] = useState<League | null>(null);
  const [collecting, setCollecting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    source.league().then(
      (l) => live && setLeague(l),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [source]);

  if (!league) return null;
  const reward = league.reward;
  const collected = () =>
    reward && setLeague({ ...league, reward: { ...reward, collected: true } });

  const collect = () => {
    setCollecting(true);
    setProblem(null);
    const show = onPurse();
    source.collectLeague().then(
      (gold) => {
        show(gold);
        setCollecting(false);
        collected();
      },
      (e: unknown) => {
        setCollecting(false);
        if (e instanceof TogetherError && e.problem === 'collected') collected();
        else setProblem('The gold couldn’t be collected. Try again in a moment.');
      },
    );
  };

  return (
    <Panel title="This week’s league">
      <div className="together">
        <ol className="together__league">
          {league.rows.map((r) => (
            <li key={r.id}>
              <strong>
                {r.name}
                {r.me && ' (you)'}
              </strong>{' '}
              · {r.xp} XP
              {r.me && <span className="panel__note"> {leagueVsLast(r.xp, league.lastWeek)}</span>}
            </li>
          ))}
        </ol>
        {reward &&
          (reward.collected ? (
            <p className="panel__note">
              Last week: {ordinal(reward.place)} place. Collected {reward.gold} gold.
            </p>
          ) : (
            <>
              <p className="panel__note">Last week: {ordinal(reward.place)} place.</p>
              <Button kind="plain" busy={collecting} onClick={collect}>
                <CoinIcon /> {collecting ? 'Collecting…' : `Collect ${reward.gold} gold`}
              </Button>
            </>
          ))}
        {problem && (
          <p className="together__problem" role="alert">
            {problem}
          </p>
        )}
        <p className="panel__note">
          Each week’s top 3 earn 30 gold, the next 5 earn 20, and the next 5 earn 10. Collect it
          here the week after.
        </p>
      </div>
    </Panel>
  );
}
