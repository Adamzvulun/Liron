import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RequestsView } from './Requests.tsx';
import { declineRequest, loadRequests, type Request } from './requests.ts';

const ROWS: Request[] = [
  { id: 'a', name: 'Dana', email: 'd@x.com', learn: 'Arabic', created_at: '2027-03-02T10:00:00Z' },
  { id: 'b', name: 'Lee', email: 'l@x.com', learn: null, created_at: '2027-03-01T10:00:00Z' },
];
const draw = (rows: Parameters<typeof RequestsView>[0]['rows'], asking: string | null = null) =>
  renderToStaticMarkup(
    <RequestsView
      rows={rows}
      asking={asking}
      failed={false}
      onAsk={() => {}}
      onDecline={() => {}}
    />,
  );

describe('the Requests panel', () => {
  it('lists each request and counts them', () => {
    const html = draw(ROWS);
    expect(html).toContain('2 waiting');
    for (const t of ['Dana', 'd@x.com', 'Arabic', '2027-03-02', 'Lee', 'Didn’t say']) {
      expect(html).toContain(t);
    }
    expect(html).not.toContain('Yes, decline');
  });
  it('asks before declining, for that row only', () => {
    const html = draw(ROWS, 'b');
    expect(html).toContain('Decline Lee?');
    expect(html).not.toContain('Decline Dana?');
    expect(html.match(/Yes, decline/g)).toHaveLength(1);
  });
  it('shows loading, empty and error states', () => {
    expect(draw(null)).toContain('Loading requests…');
    expect(draw([])).toContain('No one is waiting.');
    expect(draw([])).toContain('0 waiting');
    expect(draw('error')).toContain('Couldn’t load the requests');
  });
  it('calls the two rpcs, and an error from either throws', async () => {
    const calls: unknown[][] = [];
    const ok = { rpc: async (...a: unknown[]) => (calls.push(a), { data: ROWS, error: null }) };
    expect(await loadRequests(ok as never)).toEqual(ROWS);
    await declineRequest(ok as never, 'a');
    expect(calls).toEqual([['admin_requests'], ['admin_decline_request', { p_id: 'a' }]]);
    const bad = { rpc: async () => ({ data: null, error: { message: 'no' } }) } as never;
    await expect(loadRequests(bad)).rejects.toThrow('no');
    await expect(declineRequest(bad, 'a')).rejects.toThrow('no');
  });
});
