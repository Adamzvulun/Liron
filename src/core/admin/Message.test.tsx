import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MessageView } from './Message.tsx';
import { send } from './messageApi.ts';

const draw = (o: Partial<Parameters<typeof MessageView>[0]> = {}) =>
  renderToStaticMarkup(
    <MessageView
      text=""
      days="7"
      asking={false}
      note={null}
      onText={() => {}}
      onDays={() => {}}
      onPost={() => {}}
      onAsk={() => {}}
      onClear={() => {}}
      {...o}
    />,
  );

describe('the Message panel', () => {
  it('labels the field, counts characters and disables Post when empty', () => {
    const html = draw();
    expect(html).toContain('for="msg-text"');
    expect(html).toContain('0 of 280 characters');
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Post/);
  });
  it('enables Post for valid text and days, and disables it for bad days', () => {
    expect(draw({ text: ' hi ' })).not.toMatch(/disabled/);
    expect(draw({ text: 'hi', days: '31' })).toMatch(/disabled/);
    expect(draw({ text: 'hi', days: '0' })).toMatch(/disabled/);
  });
  it('disables Post for 281 characters, blank text and a fractional day count', () => {
    expect(draw({ text: 'x'.repeat(280) })).not.toMatch(/disabled/);
    expect(draw({ text: 'x'.repeat(281) })).toMatch(/<button[^>]*disabled[^>]*>Post/);
    expect(draw({ text: '   ' })).toMatch(/<button[^>]*disabled[^>]*>Post/);
    expect(draw({ text: 'hi', days: '1.5' })).toMatch(/<button[^>]*disabled[^>]*>Post/);
  });
  it('announces the count only near the limit', () => {
    expect(draw({ text: 'x'.repeat(259) })).not.toContain('role="status"');
    expect(draw({ text: 'x'.repeat(260) })).toContain('role="status"');
  });
  it('makes Post the one brass button', () => {
    expect(draw().match(/admin__tab--go/g)).toHaveLength(1);
  });
  it('asks before clearing', () => {
    expect(draw()).not.toContain('Yes, clear');
    expect(draw({ asking: true })).toContain('Yes, clear');
  });
  it('shows an error as an alert; send throws on an rpc error', async () => {
    expect(draw({ note: 'failed' })).toContain('role="alert"');
    const bad = { rpc: async () => ({ data: null, error: { message: 'no' } }) } as never;
    await expect(send(bad, 'admin_clear_announcement')).rejects.toThrow('no');
  });
});

describe('the replace question', () => {
  it('is its buttons’ description, so it is read as focus lands (#1415)', () => {
    const html = draw({ replacing: 'up' });
    expect(html).toContain('id="msg-post-ask"');
    expect(html.match(/aria-describedby="msg-post-ask"/g)).toHaveLength(2);
  });
});
