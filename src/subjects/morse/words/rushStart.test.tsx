// A reloaded rush has had no press, so the browser plays nothing until one: it says so (#1394).
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { Rush } from './Rush.tsx';
import { parseProgress } from '../lesson/progress.ts';

const taken = vi.hoisted(() => ({ now: null as null | object }));
vi.mock('../../../core/fellowship/challenges.ts', () => ({ takenOn: () => taken.now }));
const sound = vi.hoisted(() => ({
  unlock: vi.fn(() => Promise.resolve()),
  press: undefined as undefined | (() => void),
}));
vi.mock('../player.ts', () => ({
  MorsePlayer: class {
    unlock = sound.unlock;
  },
}));
vi.mock('../../../core/ui/Button.tsx', () => ({
  Button: ({ onClick, children }: { onClick: () => void; children: string }) => {
    sound.press = onClick;
    return <button>{children}</button>;
  },
}));

const rush = (hasBeenActive: boolean) => {
  vi.stubGlobal('navigator', { userActivation: { hasBeenActive } });
  return renderToStaticMarkup(
    <Rush progress={{ ...parseProgress(null), unlocked: 24 }} onDone={() => {}} />,
  );
};
afterEach(() => {
  vi.unstubAllGlobals();
  sound.press = undefined;
  taken.now = null;
});

it('with no press on the page yet, offers to play the call, and its button wakes the sound', () => {
  expect(rush(false)).toContain('Play the call');
  sound.press?.();
  expect(sound.unlock).toHaveBeenCalledTimes(1);
});

it('after a press, only says to listen', () => {
  const html = rush(true);
  expect(html).not.toContain('Play the call');
  expect(html).toContain('Listen to the whole call…');
});

it('says the score to beat of a rush taken on, not of a word round', () => {
  taken.now = { kind: 'rush', name: 'Basma', theirs: 534 };
  expect(rush(true)).toContain('To beat: 534, set by <span>Basma</span>');
  taken.now = { kind: 'words', name: 'Basma', theirs: 534 };
  expect(rush(true)).not.toContain('To beat');
});
