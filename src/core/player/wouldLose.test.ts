import { expect, it } from 'vitest';
import { wouldLose } from './wouldLose.ts';

const say = (here: string, tabs: number) =>
  wouldLose('signing out', { here, there: tabs ? 'X' : '', places: tabs, tabs });

it('speaks of this tab, one other tab, or tabs from two up, and names no lesson (#1414, #1698)', () => {
  expect(say('', 1)).toBe(
    'Your progress in another tab isn’t all saved yet, and signing out now would lose it. It saves by itself once you’re online.',
  );
  expect(say('', 2)).toContain('in other tabs isn’t');
  expect(say('Y', 0)).toContain('Your progress isn’t');
});
