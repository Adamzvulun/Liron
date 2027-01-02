import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary, PlaceBoundary } from './ErrorBoundary.tsx';
import { notLoaded } from './staleTab.ts';
import { PlaceWait } from './ui/PlaceWait.tsx';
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
  it('tells the player to play on only where the app still runs around it', () => {
    // None of its own: Reload's ordinary sentence, which says how to keep the round.
    expect(crashed(true)).toBeUndefined();
    expect(crashed(false)).toContain('“Back to the square” here, would lose it.');
  });
});

/** What is drawn, as its elements' types and its words. */
function drawn(node: ReactNode): unknown[] {
  if (Array.isArray(node)) return node.flatMap(drawn);
  if (!isValidElement<{ children?: ReactNode }>(node)) return [node];
  return [node.type, ...drawn(node.props.children)];
}

// A screen whose file didn't load (#1686).
describe('a screen whose file is missing', () => {
  afterEach(() => vi.unstubAllGlobals());
  const lost = () => {
    const error = new TypeError('Failed to fetch dynamically imported module');
    notLoaded?.add(error); // optional: the old code has none, and should fail on an expect
    return error;
  };
  const boundaries = [
    ['a page', () => new ErrorBoundary({ children: null, inApp: true })],
    ['a dialog', () => new ErrorBoundary({ children: null, inApp: true, within: true })],
    ['a place', () => new PlaceBoundary({ children: null })],
  ] as const;

  it.each(boundaries)('%s shows the waiting line, then says the new version', (_, make) => {
    vi.stubGlobal('navigator', { onLine: true });
    const boundary = make();
    boundary.state = (boundary.constructor as typeof PlaceBoundary).getDerivedStateFromError(
      lost(),
    );
    expect(drawn(boundary.render())).toContain(PlaceWait);
    const waitingAs = boundary.render() as ReactElement;
    expect(
      drawn(boundary.render())
        .filter((part) => typeof part === 'string')
        .join(' '),
    ).not.toMatch(/went wrong|couldn’t open/);
    boundary.state = { ...boundary.state, version: 'new' } as typeof boundary.state;
    // A new element, so a screen reader hears its alert.
    const card = boundary.render() as ReactElement;
    expect([card.type, card.key]).not.toEqual([waitingAs.type, waitingAs.key]);
    const said = drawn(card);
    const words = said.filter((part) => typeof part === 'string').join(' ');
    expect(words).toContain('Waymark has a new version');
    expect(said).toContain(Reload);
    expect(words).not.toContain('saved progress is safe');
  });

  it.each(boundaries)('%s keeps today’s card offline and for an ordinary crash', (_, make) => {
    const boundary = make();
    const type = boundary.constructor as typeof PlaceBoundary;
    vi.stubGlobal('navigator', { onLine: false });
    boundary.state = type.getDerivedStateFromError(lost());
    expect(drawn(boundary.render())).not.toContain(PlaceWait);
    vi.stubGlobal('navigator', { onLine: true });
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const crash = new Error('a bug while drawing');
    boundary.state = type.getDerivedStateFromError(crash);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    boundary.componentDidCatch(crash, {});
    expect(drawn(boundary.render())).not.toContain(PlaceWait);
    expect(fetch).not.toHaveBeenCalled();
  });
});
