import { isValidElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { Reload } from './ui/Reload.tsx';

/** The warning the crashed screen hands its Reload, found in what it draws. */
function warningOf(node: ReactNode): string | undefined {
  if (Array.isArray(node)) return node.map(warningOf).find(Boolean);
  if (!isValidElement<{ children?: ReactNode; warning?: string }>(node)) return undefined;
  return node.type === Reload ? node.props.warning : warningOf(node.props.children);
}

const crashed = (inApp: boolean) => {
  const boundary = new ErrorBoundary({ children: null, inApp });
  boundary.state = { failed: true };
  return warningOf(boundary.render());
};

// Only here: a browser test can't crash the screen around the whole app.
describe('the crashed screen’s warning', () => {
  it('tells the player to play on only where the app still runs around it', () => {
    // None of its own: Reload's ordinary sentence, which says how to keep the round.
    expect(crashed(true)).toBeUndefined();
    expect(crashed(false)).toContain('“Back to the square” here, would lose it.');
  });
});
