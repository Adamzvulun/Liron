import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { leaveResult, tellPaid } from '../../../core/player/paidContracts.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { CoachPhrases } from './CoachPhrases.tsx';

it('the Coach’s “done” says the daily contract its save paid (#1414)', () => {
  tellPaid([10]);
  const done = renderToStaticMarkup(
    <CoachPhrases api={{} as SubjectApi} tips={[]} glossary={new Map()} onDone={() => {}} />,
  );
  leaveResult();
  expect(done).toContain('Daily contract done: +10 gold.');
});
