import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { RequestsView } from './Requests.tsx';
import {
  acceptRequest,
  declineRequest,
  loadRequests,
  manageUser,
  type SignUp,
} from './requests.ts';

const ROWS: SignUp[] = [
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
    for (const t of [
      'Dana',
      'd@x.com',
      'Arabic',
      '2027-03-02',
      'Lee',
      'Didn’t say what they’d learn',
    ]) {
      expect(html).toContain(t);
    }
    expect(html).not.toContain('Yes, decline');
    expect(html).toContain('Wants to learn <b>Arabic</b>');
    expect(html.match(/<h3 /g)).toHaveLength(2);
  });
  it('asks before declining, for that row only', () => {
    const html = draw(ROWS, 'b');
    expect(html).toContain('Decline Lee?');
    expect(html).not.toContain('Decline Dana?');
    expect(html.match(/Yes, decline/g)).toHaveLength(1);
  });
  const answered = (answers: Parameters<typeof RequestsView>[0]['answers']) =>
    renderToStaticMarkup(
      <RequestsView
        rows={ROWS}
        asking={null}
        failed={false}
        answers={answers}
        onAsk={() => {}}
        onDecline={() => {}}
      />,
    );
  it('offers Accept beside Decline, and holds that card’s buttons while it sends', () => {
    const html = answered({ a: 'sending' });
    expect(html).toContain('Accept Lee');
    expect(html).toContain('Sending…');
    expect(html).not.toContain('Accept Dana');
    expect(html.match(/disabled="/g)).toHaveLength(2);
  });
  it('says each card’s answer on it, and counts only those still waiting', () => {
    const html = answered({ a: 'sent', b: 'failed' });
    expect(html).toContain('1 waiting');
    expect(html).toContain('Invite sent.');
    expect(html).toContain('Couldn’t send the invite. Try again.');
    expect(html).not.toContain('Accept Dana');
    expect(html).toContain('Accept Lee');
    expect(answered({ a: 'silent' })).toContain('No answer yet. The invite may have gone out.');
  });
  it('shows two cards, and offers the rest', () => {
    const many = [...ROWS, { ...(ROWS[0] as SignUp), id: 'c', name: 'Kim' }];
    expect(draw(many)).toContain('Show all 3');
    expect(draw(many)).not.toContain('Kim');
    expect(draw(ROWS)).not.toContain('Show all');
  });
  it('acceptRequest sends only the id and the token, and reads already', async () => {
    const fetchFn = vi.fn(async () => Response.json({ already: true }));
    expect(await acceptRequest('a', 'tok', fetchFn as never)).toEqual({ already: true });
    expect(fetchFn).toHaveBeenCalledWith('/api/admin', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: '{"action":"accept","id":"a"}',
    });
    const no = vi.fn(async () => new Response('{}', { status: 403 }));
    await expect(acceptRequest('a', 'tok', no as never)).rejects.toThrow('403');
    const plain = vi.fn(async () => Response.json({ ok: true }));
    expect(await acceptRequest('a', 'tok', plain as never)).toEqual({ already: false });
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

describe('manageUser', () => {
  it('sends the action and the user with the token, and throws on an error', async () => {
    const yes = vi.fn(async () => new Response('{}'));
    await manageUser('ban', 'u1', 'tok', yes as never);
    expect(yes).toHaveBeenCalledWith('/api/admin', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: '{"action":"ban","user":"u1"}',
    });
    const no = vi.fn(async () => new Response('{}', { status: 403 }));
    await expect(manageUser('delete', 'u1', 'tok', no as never)).rejects.toThrow('delete: 403');
  });
});
