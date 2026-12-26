import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import { PlayerActionsView } from './PlayerActions.tsx';
import { send } from './messageApi.ts';
import { giftArgs, giftFor, giftPaid, giftRefusal, refusalText, unpaid } from './playerGift.ts';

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
      giving={false}
      giftResult={null}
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
    expect(draw({ result: { card: 'reset', ok: true, text: 'Done' } })).toContain(
      'role="status">Done',
    );
    expect(draw({ result: { card: 'reset', ok: false, text: 'No' } })).toContain('role="alert">No');
  });
});

describe('access and delete', () => {
  it('offers Switch off, Switch on and Delete account, and busy turns the switches off', () => {
    const html = draw();
    for (const t of ['Switch off', 'Switch on', 'Delete account']) expect(html).toContain(t);
    expect(draw({ busy: true })).toMatch(/<button[^>]*disabled[^>]*>Switch off/);
  });
  it('offers only the switch that applies, and both where the room can’t know (#1415)', () => {
    expect(draw({ banned: false })).not.toContain('>Switch on<');
    expect(draw({ banned: true })).not.toContain('>Switch off<');
    for (const t of ['>Switch off<', '>Switch on<'])
      expect(draw({ banned: false, unsure: true })).toContain(t);
  });
  it('asks before switching access off (#1415)', () => {
    const html = draw({ banned: false, switchingOff: true });
    for (const t of ['Switch off access for Noa?', 'Yes, switch off', '>Keep<'])
      expect(html).toContain(t);
    // The question is the buttons’ description, so it is read as focus lands.
    expect(html).toContain('id="access-ask"');
    expect(html.match(/aria-describedby="access-ask"/g)).toHaveLength(2);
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
  it('shows a gift’s answer beside Give, inside the gift card', () => {
    const card = (o: Parameters<typeof draw>[0]) => draw(o).split('</section>')[0];
    expect(card({ giftResult: { ok: true, text: 'Gave' } })).toContain('role="status">Gave');
    expect(card({ giftResult: { ok: false, text: 'No' } })).toContain('role="alert">No');
    expect(card({ giving: true, busy: true, valid: true })).toMatch(
      /<button[^>]*aria-disabled="true"[^>]*>Giving…/,
    );
  });
  it('shows each action’s answer inside its own card', () => {
    for (const [card, id] of [
      ['reset', 'act-reset'],
      ['access', 'act-access'],
      ['delete', 'act-danger'],
    ] as const) {
      const html = draw({ result: { card, ok: false, text: 'No' } });
      const section = html.split('</section>').find((s) => s.includes(`id="${id}"`));
      expect(section, card).toContain('role="alert">No');
      expect(html.match(/role="alert"/g)).toHaveLength(1);
    }
  });
  it('after a delete shows only the status line', () => {
    const html = draw({ gone: true, result: { card: 'delete', ok: true, text: 'Deleted Noa.' } });
    expect(html).toBe('<p id="deleted-note" role="status" tabindex="-1">Deleted Noa.</p>');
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

describe('a gift that may already be paid', () => {
  beforeEach(() => unpaid.clear());
  it('keeps every unconfirmed key until its own gift is paid', () => {
    const a = giftFor({ p_gold: 1 }).key;
    const b = giftFor({ p_gold: 2 }).key;
    expect(b).not.toBe(a);
    expect(giftFor({ p_gold: 1 }).key).toBe(a);
    giftPaid({ p_gold: 2 });
    expect(giftFor({ p_gold: 1 }).key).toBe(a);
    expect(giftFor({ p_gold: 2 }).key).not.toBe(b);
  });
  // A client that never settles: the request, or the sign-in token it waits for first.
  const stuck = { rpc: () => ({ abortSignal: () => new Promise(() => {}) }) };
  it('stops waiting at the limit even when the call itself never settles', async () => {
    const stop = new AbortController();
    const sent = send(stuck as never, 'admin_gift', {}, stop.signal);
    stop.abort();
    await expect(sent).rejects.toThrow('AbortError');
  });
  it('says it couldn’t confirm, unless the sign-in is what failed', () => {
    for (const m of ['AbortError', 'canceling statement due to statement timeout', ''])
      expect(giftRefusal(m, '5 gold'), m).toContain('Couldn’t confirm the gift of 5 gold');
    for (const m of ['JWT expired', 'permission denied for function admin_gift'])
      expect(giftRefusal(m, '5 gold'), m).toContain('Sign in again');
    expect(giftRefusal('player not found', '5 gold')).toContain('5 gold was refused');
  });
  it('says a refused retry speaks of this try only', () => {
    for (const m of ['player not found', 'JWT expired']) {
      expect(giftRefusal(m, '5 gold', true), m).toContain('this try only');
      expect(giftRefusal(m, '5 gold'), m).not.toContain('this try only');
    }
    expect(giftRefusal('', '5 gold', true)).toContain('same reason');
  });
});
