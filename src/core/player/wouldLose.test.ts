import { expect, it } from 'vitest';
import { wouldLose } from './wouldLose.ts';

const say = (here: string, places: number, tabs: number) =>
  wouldLose('signing out', { here, there: places ? 'X' : '', places, tabs });

it('speaks of one other tab, or of tabs from two up (#1414, 123)', () => {
  expect(say('', 1, 1)).toContain('in another tab isn’t');
  expect(say('', 1, 1)).toContain('Finish X there to save it.');
  expect(say('', 1, 2)).toContain('in other tabs isn’t');
  expect(say('', 1, 2)).toContain('Finish X in each of those tabs to');
  expect(say('', 2, 2)).toContain('Finish X in those tabs to');
  expect(say('Y', 1, 1)).toContain('Y in this tab, and X in another tab,');
  expect(say('Y', 1, 3)).toContain('Y in this tab, and X in each of the other tabs,');
  expect(say('Y', 2, 2)).toContain('X in the other tabs,');
  expect(say('Y', 0, 0)).toContain('Your progress isn’t');
});
