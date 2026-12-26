import { isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Reload } from '../ui/Reload.tsx';
import { SquareNext } from './SquareNext.tsx';

type Props = { warning?: (lesson: string) => ReactNode };

/** The props of the first Reload in what is drawn. */
function reload(node: ReactNode): Props | undefined {
  if (Array.isArray(node)) return node.map(reload).find(Boolean);
  if (!isValidElement<Props & { children?: ReactNode }>(node)) return undefined;
  return node.type === Reload ? node.props : reload(node.props.children);
}

describe('the square’s bar when no road could be read', () => {
  it('names what would save unsaved work, without sending the player to the square they are on', () => {
    const bar = SquareNext({
      today: null,
      subjects: [],
      compass: [],
      contracts: null,
      failed: true,
      loading: false,
    });
    const warning = reload(bar)?.warning;
    expect(warning).toBeTypeOf('function');
    const said = renderToStaticMarkup(warning?.('a lesson in the Signal Tower'));
    expect(said).toBe(
      '<span class="square-next__unsaved" role="group" aria-label="Unsaved work" tabindex="0">Not everything is saved yet, and a reload would lose it. Finish a lesson in the Signal Tower to save it.</span> ',
    );
  });
});
