import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { OrNothingYet } from './Arena.tsx';

const view = (challenges: number, friends: number) =>
  renderToStaticMarkup(
    <OrNothingYet challenges={challenges} friends={friends}>
      <p>the boards</p>
    </OrNothingYet>,
  );

describe('the Arena with nothing yet (#1000)', () => {
  it('with friends, has one button that starts a challenge', () => {
    const html = view(0, 2);
    expect(html).toContain('href="/signal-tower?open=words"');
    expect(html.match(/class="btn /g)).toHaveLength(1);
    expect(html).toContain('Nobody wins or loses');
    expect(html).not.toContain('the boards');
  });

  it('without friends, has one button to the Fellowship', () => {
    const html = view(0, 0);
    expect(html).toContain('href="/house#fellowship"');
    expect(html.match(/class="btn /g)).toHaveLength(1);
    expect(html).toContain('nobody wins or loses');
  });

  it('with challenges, shows them and no empty state, friends or not', () => {
    for (const friends of [0, 2]) {
      expect(view(1, friends)).toBe('<div class="arena"><p>the boards</p></div>');
    }
  });
});
