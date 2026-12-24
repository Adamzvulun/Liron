import { isValidElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { Reload } from '../ui/Reload.tsx';
import { SquareNext } from './SquareNext.tsx';

/** The props of the first Reload in what is drawn. */
function reload(node: ReactNode): { warning?: string } | undefined {
  if (Array.isArray(node)) return node.map(reload).find(Boolean);
  if (!isValidElement<{ children?: ReactNode; warning?: string }>(node)) return undefined;
  return node.type === Reload ? node.props : reload(node.props.children);
}

describe('the square’s bar when no road could be read', () => {
  it('warns of unsaved work without sending the player to the square they are on', () => {
    const bar = SquareNext({
      today: null,
      subjects: [],
      compass: [],
      contracts: null,
      failed: true,
      loading: false,
    });
    const warning = reload(bar)?.warning;
    expect(warning).toBeDefined();
    expect(warning).not.toContain('to the square');
  });
});
