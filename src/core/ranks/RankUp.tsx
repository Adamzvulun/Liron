import { useState } from 'react';
import { DialogPanel } from '../ui/Panel.tsx';
import { GEAR } from '../avatar/looks.ts';
import type { Rank, RankStanding } from './ranks.ts';
import './ranks.css';

// It arrives at the end of a panel that opens at its top: bring it above the button.
const intoView = (el: HTMLElement | null) => el?.scrollIntoView?.({ block: 'nearest' });

/**
 * The rank-up moment (#174): a card over the hall when you've earned a rank you haven't taken
 * yet. Taking it saves the rank and sends its event (ADR 0035); the database gives its gear.
 * Escape puts it off: nothing is lost, and the card is back the next time the hall opens.
 */
export function RankUp({
  guild,
  rank,
  after,
  onTake,
}: {
  guild: string;
  rank: Rank;
  /** Where you stand once it's taken: the next rank and its conditions. */
  after: RankStanding;
  onTake: () => Promise<void>;
}) {
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle');
  const [later, setLater] = useState<string | null>(null);
  const gear = GEAR.find((g) => g.id === rank.gear);
  const take = () => {
    setState('saving');
    onTake().then(
      () => setState('idle'),
      () => setState('failed'),
    );
  };
  if (later === rank.id) return null;
  return (
    <DialogPanel
      kicker={`${guild} · a new rank`}
      title={rank.name}
      go={state === 'saving' ? 'Saving…' : 'Take the rank'}
      onGo={take}
      busy={state === 'saving'}
      onClose={() => setLater(rank.id)}
    >
      {rank.arabic && (
        <p className="rankup__arabic" lang="ar" dir="rtl">
          {rank.arabic}
        </p>
      )}
      <ul className="rankup__done">
        {rank.conditions.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      {gear && (
        <p>
          Rank gear: <strong>{gear.name}</strong>. Wear it in Your House.
        </p>
      )}
      {rank.banner && <p>And the guild’s banner, to hang in your room.</p>}
      {after.next && (
        <p>
          Next: <strong>{after.next.name}</strong>
          {after.later ? ` · ${after.next.later ?? 'comes later'}` : ''}
        </p>
      )}
      {state === 'failed' && (
        <p ref={intoView} className="rankup__warning" role="alert">
          Your rank couldn’t be saved. Check your connection and try again.
        </p>
      )}
    </DialogPanel>
  );
}
