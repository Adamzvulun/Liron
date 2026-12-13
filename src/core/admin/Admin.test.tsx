import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AdminView } from './Admin.tsx';
import { isAdmin, TABS } from './gate.ts';

// No DOM library is installed (it would need an ADR), so the gate is tested as its two halves:
// the question put to the database, and what each answer draws.
const rpc = (result: { data: unknown; error: unknown }) =>
  ({ rpc: async () => result }) as unknown as Parameters<typeof isAdmin>[0];
const LOST = <p>Lost?</p>;

describe('the admin gate', () => {
  it('asks is_admin, and only a clear yes is a yes', async () => {
    expect(await isAdmin(rpc({ data: true, error: null }))).toBe(true);
    expect(await isAdmin(rpc({ data: false, error: null }))).toBe(false);
    expect(await isAdmin(rpc({ data: null, error: null }))).toBe(false);
    expect(await isAdmin(rpc({ data: true, error: { message: 'no' } }))).toBe(false);
  });

  it('true shows every tab with its panel, and not the lost page', () => {
    const html = renderToStaticMarkup(<AdminView admin lost={LOST} />);
    for (const name of TABS) expect(html).toContain(`>${name}</button>`);
    expect(html).toContain('role="tablist"');
    expect(html.match(/role="tabpanel"/g)).toHaveLength(TABS.length);
    expect(html).not.toContain('Lost?');
  });

  it('false (or an error, or signed out) shows the lost page and no tabs', () => {
    const html = renderToStaticMarkup(<AdminView admin={false} lost={LOST} />);
    expect(html).toContain('Lost?');
    expect(html).not.toContain('tablist');
  });

  it('shows neither while still asking', () => {
    const html = renderToStaticMarkup(<AdminView admin={null} lost={LOST} />);
    expect(html).not.toContain('Lost?');
    expect(html).not.toContain('tablist');
  });
});
