import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Client } from './api.ts';
import { editDraft, forgetDraft, readDraft, submitDraft, watchDraft } from './draft.ts';
import { Report } from './Report.tsx';

beforeEach(() => {
  vi.stubGlobal('__APP_VERSION__', '9.9.9');
  vi.stubGlobal('window', { innerWidth: 412, innerHeight: 915 });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  forgetDraft?.();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Answer = { data: unknown; error: { message: string } | null };
const DOWN: Answer = { data: null, error: { message: 'boom' } };
function fake(...answers: (Answer | Promise<Answer>)[]) {
  const rpc = vi.fn<(fn: string, args: Record<string, unknown>) => object>(() => {
    const next = answers.shift() ?? { data: 'ok', error: null };
    return { abortSignal: () => Promise.resolve(next) };
  });
  return { client: { rpc } as unknown as Client, rpc };
}
const draft = (part: object) => expect.objectContaining(part) as unknown;
/** A form that comes on screen and goes again. */
async function visit() {
  watchDraft(() => {})?.();
  await Promise.resolve();
}
const row = (client: Client) => renderToStaticMarkup(<Report client={client} />);

describe('the message being written', () => {
  it('a send that fails after you left is said on the closed row, and keeps the words', async () => {
    const { client, rpc } = fake(DOWN);
    editDraft?.({ kind: 'idea', words: 'A bell' });
    const going = submitDraft?.(client);
    await visit();
    await going;
    expect(row(client)).toContain('Couldn’t send it. Try again.');
    await visit();
    expect(readDraft?.()).toEqual(draft({ kind: 'idea', words: 'A bell', news: 'failed' }));
    await submitDraft?.(client);
    expect(rpc.mock.calls.map(([, a]) => a.p_id)).toEqual([
      rpc.mock.calls[0]?.[1].p_id,
      rpc.mock.calls[0]?.[1].p_id,
    ]);
    expect(readDraft?.()).toEqual(draft({ words: '', news: 'sent', arrived: 1 }));
  });

  it('sent after you left: said on return, and put away once that is left', async () => {
    let answer: (a: Answer) => void = () => {};
    const { client, rpc } = fake(new Promise<Answer>((done) => (answer = done)));
    editDraft?.({ words: 'Slow' });
    const going = submitDraft?.(client);
    await visit();
    // Back while it is on its way: a second press sends nothing.
    expect(row(client)).toContain('Sending…');
    await submitDraft?.(client);
    answer({ data: 'ok', error: null });
    await going;
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(row(client)).toContain('Sent. Adam will read it');
    await visit();
    expect(readDraft?.()).toEqual(draft({ words: '', news: '', arrived: 1 }));
  });

  it('words typed while one is on its way stay in the box', async () => {
    let answer: (a: Answer) => void = () => {};
    const { client } = fake(new Promise<Answer>((done) => (answer = done)));
    editDraft({ words: 'The first thing' });
    const going = submitDraft(client);
    editDraft({ words: 'A second thought' });
    answer({ data: 'ok', error: null });
    await going;
    expect(readDraft()).toEqual(draft({ words: 'A second thought', news: 'sent' }));
  });

  it('a limit seen is put away once that is left, and the words stay', async () => {
    const { client } = fake({ data: 'limit', error: null }, { data: 'full', error: null });
    for (const [news, line] of [
      ['limit', 'sent 5 in the last day'],
      ['full', 'too many messages today'],
    ]) {
      editDraft?.({ words: 'One more' });
      await submitDraft?.(client);
      // It landed with no form on screen: said on return.
      expect(row(client)).toContain(line);
      expect(readDraft?.()).toEqual(draft({ news }));
      await visit();
      expect(readDraft?.()).toEqual(draft({ words: 'One more', news: '' }));
    }
  });

  it('isn’t left while another form, or the same one put back, still shows it', async () => {
    const { client } = fake();
    editDraft?.({ words: 'Here' });
    const stays = watchDraft?.(() => {});
    await submitDraft?.(client);
    await visit();
    stays?.();
    watchDraft?.(() => {});
    await Promise.resolve();
    expect(readDraft?.()).toEqual(draft({ news: 'sent' }));
  });
});
