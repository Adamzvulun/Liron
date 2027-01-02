// What an emailed link that didn't work says: to a player already signed in (#1146), or on the
// sign-in page (#1414). And one that couldn't be checked (#1917).

/** Our words for the codes we know. Nothing from the address is ever shown. */
export const EXPIRED = 'That email link has expired. Ask for a new one.';
const WORDS = new Map([['otp_expired', EXPIRED]]);

/** Read as the page opens, before anything changes the address. */
const fragment = new URLSearchParams(globalThis.window?.location?.hash?.slice(1));
let words = WORDS.get(fragment.get('error_code') ?? '') ?? '';

export const linkError = () => words;
export const forgetLinkError = () => void (words = '');

/** The sign-in page's own copy: the signed-in page's notice is forgotten when nobody is signed in. */
let atGate = words;
export const gateLinkError = () => atGate;
export const forgetGateLinkError = () => void (atGate = '');

/** The sign-in service refused the link’s token, which the address says nothing of. */
export const linkRefused = () => void (atGate = EXPIRED);

/** The token in the address, null for none. */
export const addressToken = () =>
  new URLSearchParams(globalThis.window?.location?.hash?.slice(1)).get('access_token');

/** How long the sign-in service has to answer about a link. */
export const CHECK_MS = 10_000;

/** An answer that says nothing against the link: too many asks, or the service is down. */
export const passing = (status: number) => status === 429 || status >= 500;

let unchecked: { token: string; why: 'offline' | 'busy' } | null = null;
export const linkNotChecked = (token: string, why: 'offline' | 'busy') =>
  void (unchecked = { token, why });
/** Why the link still in the address couldn't be checked (#1917); '' otherwise. */
export const linkUnchecked = () =>
  unchecked && unchecked.token === addressToken() ? unchecked.why : '';
