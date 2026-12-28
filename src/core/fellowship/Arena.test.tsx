import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Arena, OrNothingYet } from './Arena.tsx';

// There is no DOM to load the records in, so the Arena's first states are handed to it.
const states = vi.hoisted((): unknown[] => []);
vi.mock('react', async (real) => {
  const react = await real<typeof import('react')>();
  return {
    ...react,
    useState: (first: unknown) =>
      states.length ? [states.shift(), () => {}] : react.useState(first),
    useEffect: () => {},
    useCallback: (f: unknown) => f,
  };
});

const view = (challenges: number, friends: number, canPlay = true) =>
  renderToStaticMarkup(
    <OrNothingYet challenges={challenges} friends={friends} canPlay={canPlay}>
      <p>the boards</p>
    </OrNothingYet>,
  );

describe('the Arena with nothing yet (#1000)', () => {
  it('with friends, has one button that starts a challenge', () => {
    const html = view(0, 2);
    expect(html).toContain('href="/signal-tower?open=words"');
    expect(html.match(/class="btn /g)).toHaveLength(1);
    expect(html).toContain('Both scores stand side by side');
    expect(html).not.toContain('the boards');
  });

  it('with friends but the Codebook locked, says what opens it and goes to the Tower', () => {
    const html = view(0, 2, false);
    expect(html).toContain('pass the Gatekeeper');
    expect(html).toContain('href="/signal-tower"');
    expect(html).not.toContain('open=words');
    expect(html.match(/class="btn /g)).toHaveLength(1);
  });

  it('without friends, has one button to the Fellowship', () => {
    const html = view(0, 0);
    expect(html).toContain('href="/house#fellowship"');
    expect(html.match(/class="btn /g)).toHaveLength(1);
    expect(html).toContain('send them your friend code, or type in theirs');
    expect(html).not.toContain('wins or loses');
  });

  it('with challenges, shows them and no empty state, friends or not', () => {
    for (const friends of [0, 2]) {
      expect(view(1, friends)).toBe('<div class="arena"><p>the boards</p></div>');
    }
  });
});

/** One challenge for this player, already taken on in this tab. */
const takenRow = (locked: string | null, more: string[] = []) => {
  const sent = { id: 'c1', kind: 'rush' as const, sent: '2026-11-02', state: 'open' as const };
  const data = {
    challenges: [
      ...more.map((id) => ({
        ...sent,
        id,
        mine: false,
        from: { id: 'b', name: 'Basma', score: 500, best: 610 },
        to: { id: 'a', name: 'Adam', score: null, best: null },
      })),
      {
        ...sent,
        mine: false,
        from: { id: 'b', name: 'Basma', score: 534, best: 610 },
        to: { id: 'a', name: 'Adam', score: null, best: null },
      },
    ],
    friends: 1,
    rounds: { rush: { locked, place: 'Signal Tower' } },
  };
  states.push(data, { id: 'c1', kind: 'rush', name: 'Basma', theirs: 534 }, null, false);
  return renderToStaticMarkup(
    Arena({ source: {} as never, today: '2026-11-02', rounds: async () => data.rounds }),
  );
};

describe('a challenge taken on in the Arena (#1170)', () => {
  it('says the next round answers it', () => {
    expect(takenRow(null)).toContain('taken on: your next rush answers it');
  });

  it('does not say so while its round is locked', () => {
    const html = takenRow('Locked for now.');
    expect(html).toContain('Locked for now.');
    expect(html).not.toContain('taken on');
  });
});

describe('two locked challenges (#1414, 44)', () => {
  it('say once what opens them', () => {
    const html = takenRow('Locked for now.', ['c2']);
    expect(html.match(/Let it go/g)).toHaveLength(2);
    expect(html.match(/Locked for now\./g)).toHaveLength(1);
  });
});
