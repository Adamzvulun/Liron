import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { leaveResult, tellPaid } from '../../../core/player/paidContracts.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { CoachPhrases } from './CoachPhrases.tsx';

vi.mock('../../../core/ui/NotSaved.tsx', () => ({
  NotSaved: ({ result }: { result?: boolean }) => <i>{result ? 'box-after' : 'box'}</i>,
}));

it('the Coach’s “done” says the daily contract its save paid (#1414)', () => {
  tellPaid([10]);
  const done = renderToStaticMarkup(
    <CoachPhrases api={{} as SubjectApi} tips={[]} glossary={new Map()} onDone={() => {}} />,
  );
  leaveResult();
  expect(done).toContain('Daily contract done: +10 gold.');
});

it('the Coach’s “done” has the box for a save that waits, after its button (#1887)', () => {
  const done = renderToStaticMarkup(
    <CoachPhrases api={{} as SubjectApi} tips={[]} glossary={new Map()} onDone={() => {}} />,
  );
  expect(done).toMatch(/Back to the table.*box-after/);
});
