// The box for a save that waits, on “Sing it back” done (#1887): after its buttons, and once.
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { Db } from '../../../core/auth/db.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { SongReview } from './SongReview.tsx';

const page = vi.hoisted(() => ({ states: [] as unknown[] }));
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  // The screen’s states in order: its cards, then the tries so far.
  useState: (first: unknown) => [page.states.length ? page.states.shift() : first, () => {}],
}));
vi.mock('../../../core/ui/NotSaved.tsx', () => ({
  NotSaved: ({ result }: { result?: boolean }) => <i>{result ? 'box-after' : 'box'}</i>,
}));

it('has one box, after its button', () => {
  page.states = [[{ item: 'song:x:1' }], [[null]]];
  const done = renderToStaticMarkup(
    <SongReview api={{} as SubjectApi} db={{} as Db} onClose={() => {}} />,
  );
  expect(done.match(/<i>box/g)).toHaveLength(1);
  expect(done).toMatch(/Back to the songbook.*box-after/);
});

it('says what the review earned with a failed save too, so nothing moves', () => {
  // The third state is true: no flag of a save that failed may hide the line.
  page.states = [[{ item: 'song:x:1' }], [[null]], true];
  const done = renderToStaticMarkup(
    <SongReview api={{} as SubjectApi} db={{} as Db} onClose={() => {}} />,
  );
  expect(done).toContain('class="arabic__xp">+');
});
