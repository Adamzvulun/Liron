import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, expect, it, vi } from 'vitest';
import type { SubjectApi } from '../../../core/subject.ts';
import { NEW_PROGRESS } from '../lesson/progress.ts';

// The tap guard listens on the window from the moment it is loaded: a bare one will do.
vi.hoisted(() => vi.stubGlobal('window', new EventTarget()));
afterAll(() => vi.unstubAllGlobals());

// No effects run here, so nothing loads: what would be loading starts loaded.
vi.mock('react', async (real) => {
  const react = await real<typeof import('react')>();
  return {
    ...react,
    useState: (first: unknown) => react.useState(first === null ? NEW_PROGRESS : first),
  };
});
vi.mock('../../../core/ui/NotSaved.tsx', () => ({ NotSaved: () => <i>watching the saves</i> }));
const { FarStation } = await import('./FarStation.tsx');
const { RadioRoom } = await import('./RadioRoom.tsx');

// A send with no answer has not failed: a box drawn only after a refusal never says it (#1887).
it.each([
  ['the Radio Room', RadioRoom],
  ['the Far Station', FarStation],
])('%s watches the saves before any has failed', (_, Room) => {
  // After the card, so that what it says moves nothing.
  expect(renderToStaticMarkup(<Room api={{} as SubjectApi} />)).toMatch(
    /<\/div><i>watching the saves<\/i><\/section>$/,
  );
});
