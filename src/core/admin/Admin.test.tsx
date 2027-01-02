import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AdminView } from './Admin.tsx';
import { isAdmin, nextTab, TABS } from './gate.ts';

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
    const html = renderToStaticMarkup(
      <AdminView step={{ kind: 'tabs' }} lost={LOST} client={null} onStep={() => {}} />,
    );
    expect(TABS).toEqual(['Home', 'People', 'Health', 'Tools', 'Log']);
    for (const name of TABS) expect(html).toContain(`id="admin-tab-${name}"`);
    expect(html.match(/role="tab"/g)).toHaveLength(5);
    expect(html).toContain('role="tablist"');
    expect(html.match(/role="tabpanel"/g)).toHaveLength(TABS.length);
    expect(html).not.toContain('Lost?');
    expect(html).not.toContain('6-digit code');
  });

  it('false (or an error, or signed out) shows the lost page and no tabs', () => {
    const html = renderToStaticMarkup(
      <AdminView step={{ kind: 'lost' }} lost={LOST} client={null} onStep={() => {}} />,
    );
    expect(html).toContain('Lost?');
    expect(html).not.toContain('tablist');
  });

  it('shows neither while still asking', () => {
    const html = renderToStaticMarkup(
      <AdminView step={null} lost={LOST} client={null} onStep={() => {}} />,
    );
    expect(html).not.toContain('Lost?');
    expect(html).not.toContain('tablist');
  });
});

describe('the section tabs', () => {
  it('arrows wrap both ways, Home and End jump, other keys do nothing', () => {
    expect(nextTab('ArrowRight', 3, 4)).toBe(0);
    expect(nextTab('ArrowDown', 0, 4)).toBe(1);
    expect(nextTab('ArrowLeft', 0, 4)).toBe(3);
    expect(nextTab('ArrowUp', 2, 4)).toBe(1);
    expect(nextTab('Home', 2, 4)).toBe(0);
    expect(nextTab('End', 1, 4)).toBe(3);
    expect(nextTab('a', 1, 4)).toBeNull();
  });
});
