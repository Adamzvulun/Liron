import { afterEach, expect, it, vi } from 'vitest';

const open = async (hash: string) => {
  vi.resetModules(); // a new page
  vi.stubGlobal('window', { location: { hash } });
  return (await import('./linkError.ts')).linkError();
};
afterEach(() => vi.unstubAllGlobals());

it('has our own words for an expired link, and none for anything else in the address', async () => {
  expect(await open('#error=access_denied&error_code=otp_expired')).toBe(
    'That email link has expired. Ask for a new one.',
  );
  expect(await open('#error_code=nonsense&error_description=Call+this+number')).toBe('');
  expect(await open('#error_code=__proto__')).toBe('');
  expect(await open('')).toBe('');
});

it('keeps the sign-in page’s copy when the signed-in page’s is forgotten (#1414)', async () => {
  vi.resetModules();
  vi.stubGlobal('window', { location: { hash: '#error_code=otp_expired' } });
  const link = await import('./linkError.ts');
  link.forgetLinkError();
  expect(link.gateLinkError()).toBe('That email link has expired. Ask for a new one.');
  link.forgetGateLinkError();
  expect(link.gateLinkError()).toBe('');
});
