import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { GoodbyeScreen, LoginScreen } from './AuthScreens.tsx';

const link = vi.hoisted(() => ({ words: '' }));
vi.mock('./linkError.ts', async (real) => ({
  ...(await real<typeof import('./linkError.ts')>()),
  gateLinkError: () => link.words,
}));

describe('the gate behind the screens before the square (#1047)', () => {
  it('is shut at sign-in and open on the way out, each as a picture', () => {
    const signIn = renderToStaticMarkup(<LoginScreen />);
    expect(signIn).toMatch(/<source [^>]*srcSet="[^" ]*gate-780[^" ]*\.avif"/);
    expect(signIn).toMatch(/<img src="[^"]*gate-1920[^"]*\.avif"/);
    expect(renderToStaticMarkup(<GoodbyeScreen onDone={() => {}} />)).toMatch(
      /<img src="[^"]*gate-open-1920[^"]*\.avif"/,
    );
  });
});

describe('an emailed link that didn’t work, signed out (#1414, 33)', () => {
  it('is said on the sign-in page', () => {
    link.words = 'That email link has expired. Ask for a new one.';
    expect(renderToStaticMarkup(<LoginScreen />)).toContain(link.words);
    link.words = '';
  });
});
