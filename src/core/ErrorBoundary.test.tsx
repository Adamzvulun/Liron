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

describe('the crashed screen’s warning', () => {
  it('promises the browser’s Back only where the app is still running around it', () => {
    expect(crashed(true)).toContain('browser’s Back button');
    // Around the whole app nothing draws again on Back, so it mustn't say so.
    expect(crashed(false)).toContain('would lose it.');
    expect(crashed(false)).not.toContain('Back button');
  });
});
