import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackLink } from './BackLink.tsx';

const h = vi.hoisted(() => ({
  state: null as unknown,
  goUp: vi.fn(),
  guardTap: vi.fn(),
  guardPage: vi.fn(),
}));
vi.mock('../router.ts', async (real) => ({
  ...(await real()),
  useHistoryState: () => h.state,
  goUp: h.goUp,
}));
vi.mock('../player/useDialogFocus.ts', () => ({ guardTap: h.guardTap, guardPage: h.guardPage }));

interface Drawn {
  href: string;
  children: string;
  onClick: (e: object) => void;
}
/** The sign’s link as drawn on an entry come to from `wmFrom`. */
function sign(
  wmFrom: string | null,
  props: { href: string; takesPlace?: boolean; children?: string },
) {
  h.state = wmFrom && { wmFrom };
  const outer = BackLink(props) as ReactElement;
  return (outer.type as (p: unknown) => ReactElement<Drawn>)(outer.props).props;
}
const press = (more: object = {}) => ({
  button: 0,
  defaultPrevented: false,
  preventDefault: vi.fn(),
  ...more,
});

describe('the way back’s sign (#1678)', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    [null, '/', '← Back to the square'],
    ['/', '/', '← Back to the square'],
    ['/settings', '/settings', '← Back to Settings'],
    ['/settings#stories', '/settings#stories', '← Back to Settings'],
    ['/market', '/', '← Back to the square'], // no screen it names: one level up
  ])('come from %s, leads to %s and says so', (from, href, words) => {
    expect(sign(from, { href: '/' })).toMatchObject({ href, children: words });
  });

  it('keeps its own words and address when it has them', () => {
    const drawn = sign('/settings', { href: '/', children: '← Square' });
    expect(drawn).toMatchObject({ href: '/', children: '← Square' });
  });

  it('goes back by the router on a plain press', () => {
    const e = press();
    sign('/settings', { href: '/' }).onClick(e);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(h.goUp).toHaveBeenCalledWith('/settings', true);
    expect(h.guardTap).toHaveBeenCalled();
    expect(h.guardPage).toHaveBeenCalled();
  });

  it.each([
    [{ href: '/', children: '← Square' }, false],
    [{ href: '/guidebook', takesPlace: true, children: '← All pages' }, true],
  ])('takes the screen’s place only where it is asked to: %o', (props, takesPlace) => {
    sign(null, props).onClick(press());
    expect(h.goUp).toHaveBeenCalledWith(props.href, takesPlace);
  });

  it.each([{ button: 1 }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }])(
    'leaves history alone on a press that opens a tab: %o',
    (how) => {
      const e = press(how);
      sign('/settings', { href: '/' }).onClick(e);
      expect(e.preventDefault).not.toHaveBeenCalled();
      expect(h.goUp).not.toHaveBeenCalled();
    },
  );
});
