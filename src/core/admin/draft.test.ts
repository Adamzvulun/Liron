import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdDraft, leaveWords } from './draft.ts';

describe('the leave question’s words', () => {
  beforeEach(() => void vi.stubGlobal('window', new EventTarget()));
  afterEach(() => void vi.unstubAllGlobals());
  const held = (...all: Parameters<typeof holdDraft>[]) => all.map((d) => holdDraft(...d));
  const release = (all: (() => void)[]) => all.forEach((r) => r?.());

  it('speak of the message only when the message is being dropped', () => {
    const all = held(['message', true], ['setting']);
    expect(leaveWords(1)?.body).toContain('hasn’t been saved');
    expect(leaveWords(0)?.body).toContain('may be up');
    release(all);
  });

  it('say a delete is on its way, and what else would go', () => {
    const before = leaveWords(0);
    const all = held(['delete']);
    const alone = leaveWords(0);
    all.push(...held(['message']));
    const both = leaveWords(0);
    release(all);
    // Nothing of an earlier test is still held.
    expect(before?.head).toBe('Leave it unsent?');
    expect(alone).toEqual({
      head: 'Leave anyway?',
      body: 'The delete is still on its way.',
      stay: 'Stay',
      go: 'Leave',
    });
    expect(both?.body).toBe(
      'The delete is still on its way. Leaving now throws away what you’ve typed.',
    );
  });
});
