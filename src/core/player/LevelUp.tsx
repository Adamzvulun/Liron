import { useEffect } from 'react';
import { cue } from '../sound/sound.ts';
import { DialogPanel } from '../ui/Panel.tsx';
import { titleForLevel } from '../progress/economy.ts';
import type { LevelUpInfo } from './player.ts';
import { CoinIcon, GemIcon } from './icons.tsx';

/** The level-up celebration. Shown over the page until the player moves on. */
export function LevelUp({ award, onDone }: { award: LevelUpInfo; onDone: () => void }) {
  useEffect(() => cue('levelUp'), []);
  const newTitle =
    titleForLevel(award.level) !== titleForLevel(award.levelBefore)
      ? titleForLevel(award.level)
      : null;
  return (
    <DialogPanel
      rays
      kicker="Level up!"
      title={`Level ${award.level}`}
      go="Continue"
      onClose={onDone}
    >
      {newTitle && (
        <p>
          You are now {/^[AEIOU]/.test(newTitle) ? 'an' : 'a'} <strong>{newTitle}</strong>
        </p>
      )}
      <ul className="dialog__rewards" aria-label="Rewards">
        <li>
          <CoinIcon />+{award.goldEarned} gold
        </li>
        {award.gemsEarned > 0 && (
          <li>
            <GemIcon />+{award.gemsEarned} {award.gemsEarned === 1 ? 'gem' : 'gems'}
          </li>
        )}
      </ul>
    </DialogPanel>
  );
}
