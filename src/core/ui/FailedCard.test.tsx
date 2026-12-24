import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { holdReloadWhile } from '../staleTab.ts';
import { Button } from './Button.tsx';
import { FailedCard } from './FailedCard.tsx';
import { Reload } from './Reload.tsx';

// There is no DOM here: the one thing remembered, what "Reload" found unsaved, is kept by hand.
const kept = vi.hoisted(() => ({ unsaved: '' }));
vi.mock('react', async (real) => ({
  ...(await real<typeof import('react')>()),
  useState: () => [kept.unsaved, (next: string) => (kept.unsaved = next)],
  useContext: () => ({}),
  useRef: () => ({ current: null }),
  useCallback: (f: unknown) => f,
  useEffect: () => {},
  useLayoutEffect: () => {},
}));

holdReloadWhile(() => true, 'Caravanserai');

type Props = { children?: ReactNode; onClick?: () => void };

/** The first element of this type in what is drawn. */
function find(node: ReactNode, type: unknown): ReactElement<Props> | undefined {
  if (Array.isArray(node)) return node.map((n) => find(n, type)).find(Boolean);
  if (!isValidElement<Props>(node)) return undefined;
  return node.type === type ? node : find(node.props.children, type);
}

describe('a card that failed twice, with a round unsaved (#1311)', () => {
  it('names the hall whose lesson saves it', () => {
    const card = FailedCard({ children: 'x', retry: { tries: 1, again: () => {} } });
    const props = find(card, Reload)?.props as Parameters<typeof Reload>[0];
    expect(props).toBeDefined();
    find(Reload(props), Button)?.props.onClick?.();
    expect(renderToStaticMarkup(Reload(props))).toContain(
      'Try again, then finish a lesson in the Caravanserai to save it.',
    );
  });
});
