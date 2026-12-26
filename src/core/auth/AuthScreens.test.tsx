import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GoodbyeScreen, LoginScreen } from './AuthScreens.tsx';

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
