import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Button, ButtonLink } from './Button.tsx';

describe('Button', () => {
  it('is gold unless told otherwise, and never sends a form by accident', () => {
    expect(renderToStaticMarkup(<Button>Next</Button>)).toBe(
      '<button type="button" class="btn btn--main">Next</button>',
    );
  });

  it('wears its kind, and keeps the class its place gives it', () => {
    expect(
      renderToStaticMarkup(
        <Button kind="danger" className="room__sell" type="submit" disabled>
          Sell
        </Button>,
      ),
    ).toBe('<button disabled="" type="submit" class="btn btn--danger room__sell">Sell</button>');
  });

  it('refuses a press while busy, and says so to a screen reader', () => {
    const pressed = vi.fn();
    const props = { busy: true, onClick: pressed, type: 'submit' as const };
    const html = renderToStaticMarkup(<Button {...props}>Saving…</Button>);
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-disabled="true"');
    const press = { preventDefault: vi.fn() };
    Button(props).props.onClick(press);
    expect(pressed).not.toHaveBeenCalled();
    expect(press.preventDefault).toHaveBeenCalled(); // so a form isn't sent either
    Button({ ...props, busy: false }).props.onClick(press);
    expect(pressed).toHaveBeenCalledOnce();
  });

  it('stays a link when it leads somewhere', () => {
    expect(
      renderToStaticMarkup(
        <ButtonLink kind="plain" href="/market">
          To the Market
        </ButtonLink>,
      ),
    ).toBe('<a class="btn btn--plain" href="/market">To the Market</a>');
  });
});
