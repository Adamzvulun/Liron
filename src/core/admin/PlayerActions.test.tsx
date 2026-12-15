import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PlayerActionsView } from './PlayerActions.tsx';
import { giftArgs, refusalText } from './playerGift.ts';

const draw = (o: Partial<Parameters<typeof PlayerActionsView>[0]> = {}) =>
  renderToStaticMarkup(
    <PlayerActionsView
      name="Noa"
      deleting={false}
      typed=""
      gone={false}
      busy={false}
      roads={[{ subject: 'morse' }]}
      asking={null}
      gold=""
      gems=""
      note=""
      valid={false}
      result={null}
      onAsk={() => {}}
      onReset={() => {}}
      onField={() => {}}
      onGift={() => {}}
      onAccess={() => {}}
      onDeleteAsk={() => {}}
      onTyped={() => {}}
      onDelete={() => {}}
      {...o}
    />,
  );

describe('giftArgs', () => {
  it('builds the rpc args, trimming the note and reading blanks as 0', () => {
    expect(giftArgs('p', '100', '', ' bug ')).toEqual({
      p_player: 'p',
      p_gold: 100,
      p_gems: 0,
      p_note: 'bug',
    });
  });
  it('refuses the edges: over cap, negative, fractions, both zero, no note, long note', () => {
    for (const [g = '', m = '', n = ''] of [
      ['1001', '0', 'x'],
      ['0', '51', 'x'],
      ['-1', '1', 'x'],
      ['1.5', '0', 'x'],
      ['0', '0', 'x'],
      ['5', '0', '  '],
      ['5', '0', 'x'.repeat(121)],
    ])
      expect(giftArgs('p', g, m, n), `${g}/${m}/${n}`).toBeNull();
    expect(giftArgs('p', '1000', '50', 'x'.repeat(120))).not.toBeNull();
  });
});

describe('the player actions', () => {
  it('labels the fields, disables Give until valid and offers a reset per road', () => {
    const html = draw();
    expect(html).toContain('for="gift-gold"');
    expect(html).toContain('for="gift-note"');
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Give/);
    expect(html).toContain('Reset Morse road');
    expect(draw({ valid: true })).not.toMatch(/disabled/);
  });
  it('asks before a reset, and shows the result as status or alert', () => {
    const html = draw({ asking: 'morse' });
    expect(html).toContain('Reset Morse road for this player?');
    expect(html).toContain('Yes, reset');
    expect(html).toContain('>Keep<');
    expect(draw({ result: { ok: true, text: 'Done' } })).toContain('role="status">Done');
    expect(draw({ result: { ok: false, text: 'No' } })).toContain('role="alert">No');
  });
});

describe('access and delete', () => {
  it('offers Switch off, Switch on and Delete account, and busy turns the switches off', () => {
    const html = draw();
    for (const t of ['Switch off', 'Switch on', 'Delete account']) expect(html).toContain(t);
    expect(draw({ busy: true })).toMatch(/<button[^>]*disabled[^>]*>Switch off/);
  });
  it('keeps Yes, delete disabled until the name is typed exactly', () => {
    const yes = /<button[^>]*disabled[^>]*>Yes, delete/;
    expect(draw({ deleting: true })).toMatch(yes);
    expect(draw({ deleting: true })).toContain('for="delete-name"');
    for (const typed of ['noa', 'Noa ', 'No']) expect(draw({ deleting: true, typed })).toMatch(yes);
    expect(draw({ deleting: true, typed: 'Noa' })).not.toMatch(yes);
    expect(draw({ deleting: true, typed: 'Noa', busy: true })).toMatch(yes);
  });
  it('asks for the word delete when the player has no name', () => {
    const yes = /<button[^>]*disabled[^>]*>Yes, delete/;
    expect(draw({ name: '', deleting: true, typed: '' })).toMatch(yes);
    expect(draw({ name: '', deleting: true, typed: 'delete' })).not.toMatch(yes);
  });
  it('puts Delete account in its own danger box, apart from the other actions', () => {
    const html = draw();
    const danger = html.slice(html.indexOf('admin-danger"'));
    expect(danger).toContain('Delete account');
    expect(danger).not.toContain('Switch off');
    expect(html.slice(0, html.indexOf('admin-danger"'))).not.toContain('Delete account');
  });
  it('shows the result after the danger box, not inside the gift card', () => {
    const html = draw({ result: { ok: false, text: 'No' } });
    expect(html.indexOf('role="alert"')).toBeGreaterThan(html.indexOf('admin-danger"'));
    expect(html.indexOf('role="status"></p>')).toBeGreaterThan(html.indexOf('admin-danger"'));
  });
  it('after a delete shows only the status line', () => {
    const html = draw({ gone: true, result: { ok: true, text: 'Deleted Noa.' } });
    expect(html).toBe('<p role="status">Deleted Noa.</p>');
  });
});

describe('refusalText', () => {
  it('maps the database refusals to clear text and keeps the rest generic', () => {
    expect(refusalText('player not found')).toContain('no wallet');
    expect(refusalText('no progress for that player and subject')).toContain('hasn’t started');
    expect(refusalText('cannot target an admin')).toContain('admin');
    expect(refusalText('gold must be 0 to 1000 and gems 0 to 50, not both 0')).toContain('1,000');
    expect(refusalText('note must be 1 to 120 characters')).toContain('120');
    expect(refusalText('admins only')).toContain('two-factor');
    expect(refusalText('boom')).toBe('Couldn’t do that. Try again later.');
    expect(refusalText('')).toBe('Couldn’t do that. Try again later.');
  });
  it('always renders the status region, empty until there is a result', () => {
    expect(draw()).toContain('<p role="status"></p>');
  });
});
