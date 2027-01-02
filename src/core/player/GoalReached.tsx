import { useEffect } from 'react';
import { cue } from '../sound/sound.ts';
import { DialogPanel } from '../ui/Panel.tsx';
import type { DayResult } from '../progress/store.ts';
import { CoinIcon, FlameIcon, GemIcon } from './icons.tsx';
import './player.css';

/** The daily-goal celebration: the streak and the daily chest. */
export function GoalReached({ day, onDone }: { day: DayResult; onDone: () => void }) {
  useEffect(() => cue('reward'), []);
  return (
    <DialogPanel
      rays
      kicker="Daily goal reached"
      title={
        <span className="goal__streak">
          <FlameIcon />
          {day.streak} {day.streak === 1 ? 'day' : 'days'}
        </span>
      }
      go="Continue"
      onClose={onDone}
    >
      <p>
        {day.streak === 1
          ? 'A new streak begins. Come back tomorrow to keep it.'
          : 'Your streak grows. Come back tomorrow to keep it.'}
      </p>
      <ul className="dialog__rewards" aria-label="Daily chest">
        <li>
          <CoinIcon />+{day.chestGold} gold
        </li>
        {day.chestGems > 0 && (
          <li>
            <GemIcon />+{day.chestGems} {day.chestGems === 1 ? 'gem' : 'gems'}
          </li>
        )}
      </ul>
      {day.betPaid > 0 && (
        <p className="goal__bet">
          <CoinIcon />
          You won your bet: +{day.betPaid} gold
        </p>
      )}
    </DialogPanel>
  );
}
