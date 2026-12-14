import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Hud } from '../player/Hud.tsx';
import type { PlayerState } from '../player/player.ts';
import { adminListed } from './keeper.ts';
import { KeeperSheet } from './KeeperSheet.tsx';

const rpc = (result: { data: unknown; error: unknown } | Error) =>
  ({
    rpc: async (name: string) => {
      expect(name).toBe('admin_listed');
      if (result instanceof Error) throw result;
      return result;
    },
  }) as unknown as Parameters<typeof adminListed>[0];

describe('who is listed', () => {
  it('only a clear yes is a yes; an error, a throw, null or false is no', async () => {
    expect(await adminListed(rpc({ data: true, error: null }))).toBe(true);
    expect(await adminListed(rpc({ data: false, error: null }))).toBe(false);
    expect(await adminListed(rpc({ data: null, error: null }))).toBe(false);
    expect(await adminListed(rpc({ data: true, error: { message: 'boom' } }))).toBe(false);
    expect(await adminListed(rpc(new Error('offline')))).toBe(false);
  });
});

const state: PlayerState = {
  wallet: null,
  today: null,
  profile: null,
  error: null,
  levelUp: null,
  goalReached: null,
  contracts: null,
  chests: [],
  market: null,
} as unknown as PlayerState;
const hud = (keeper?: Parameters<typeof Hud>[0]['keeper']) =>
  renderToStaticMarkup(
    <Hud
      state={state}
      subjects={[]}
      keeper={keeper}
      onGoalChange={async () => true}
      onNameChange={async () => true}
      onSignOut={() => {}}
    />,
  );

describe('the keeper button in the purse', () => {
  it('is absent without the keeper prop (not listed, an error, a guest)', () => {
    expect(hud()).not.toContain('Keeper’s room');
  });

  it('is there for a listed account, shut at first and pressed in when open', () => {
    const shut = hud({ open: false, onOpen: () => {}, sheet: <i id="sheet" /> });
    expect(shut).toContain('aria-label="Keeper’s room"');
    expect(shut).toContain('aria-expanded="false"');
    expect(shut).not.toContain('id="sheet"');
    const open = hud({ open: true, onOpen: () => {}, sheet: <i id="sheet" /> });
    expect(open).toContain('aria-expanded="true"');
    expect(open).toContain('id="sheet"');
  });
});

describe('the sheet', () => {
  it('is a modal dialog with a named close button that takes focus first', () => {
    const html = renderToStaticMarkup(
      <KeeperSheet client={null} lost={<p>Lost?</p>} onClose={() => {}} />,
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toMatch(/<button[^>]*aria-label="Close the keeper’s room"[^>]*data-autofocus/);
  });
});
