import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { FriendHouse } from './FriendHouse.tsx';
import type { FellowshipSource } from './fellowship.ts';

// The house's first state is "loading"; here its read has failed.
vi.mock('react', async (actual) => {
  const react = await actual<typeof import('react')>();
  return {
    ...react,
    useState: (first: unknown) => react.useState(first === 'loading' ? 'failed' : first),
  };
});

describe('a friend’s house that couldn’t be reached', () => {
  it('says so, with a button to read it again (#1417)', () => {
    const html = renderToStaticMarkup(<FriendHouse id="x" source={{} as FellowshipSource} />);
    expect(html).toContain('Couldn’t reach this house just now.');
    expect(html).toContain('>Try again</button>');
  });
});
