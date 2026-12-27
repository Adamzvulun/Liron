import { expect, it } from 'vitest';
import { wouldLose } from './wouldLose.ts';

const say = (here: string, tabs: number) => wouldLose('signing out', { here, tabs });

it('speaks of this tab, one other tab, or tabs from two up, and names no lesson (#1414, #1698)', () => {
  expect(say('', 1)).toBe(
    'Your progress in another tab isn’t all saved yet, and signing out now would lose it. Finish any round or chat you have open there. It then saves by itself once you’re online.',
  );
  expect(say('', 2)).toContain('in other tabs isn’t');
  expect(say('', 2)).toContain('open there. It then saves');
  expect(say('Y', 0)).toContain('Your progress isn’t');
  // Only this tab: it has left every screen that holds something open.
  expect(say('Y', 0)).toContain('would lose it. It saves by itself once you’re online.');
  // Only the device holds it: no open tab sends it until it loads again.
  expect(say('', 0)).toBe(
    'Your progress isn’t all saved yet, and signing out now would lose it. Reload this page while you’re online, and it saves by itself.',
  );
  // This tab and another: the round or chat to finish is in the other one.
  expect(say('Y', 1)).toContain('Finish any round or chat you have open in another tab.');
});
