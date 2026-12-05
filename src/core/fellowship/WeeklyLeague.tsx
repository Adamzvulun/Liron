import { useEffect, useState } from 'react';
import { leagueVsLast, type League, type TogetherSource } from './together.ts';
import './together.css';

/**
 * "This week’s league" on the Notice Board (#571): you and your friends by this week’s XP, a
 * plain order with no prizes. Shown only to a player with a friend; hidden if the request fails.
 */
export function WeeklyLeague({ source }: { source: TogetherSource }) {
  const [league, setLeague] = useState<League | null>(null);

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
  return (
    <section className="together" aria-labelledby="league-title">
      <h2 id="league-title" className="together__title">
        This week’s league
      </h2>
      <div className="together__slip">
        <ol className="together__league">
          {league.rows.map((r) => (
            <li key={r.id}>
              <strong>
                {r.name}
                {r.me && ' (you)'}
              </strong>{' '}
              · {r.xp} XP
              {r.me && (
                <span className="together__note"> {leagueVsLast(r.xp, league.lastWeek)}</span>
              )}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
