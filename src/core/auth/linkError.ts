// What an emailed link that didn't work says: to a player already signed in (#1146), or on the
// sign-in page (#1414).

/** Our words for the codes we know. Nothing from the address is ever shown. */
export const EXPIRED = 'That email link has expired. Ask for a new one.';
const WORDS = new Map([['otp_expired', EXPIRED]]);

/** Read as the page opens, before anything changes the address. */
const fragment = new URLSearchParams(globalThis.window?.location?.hash.slice(1));
let words = WORDS.get(fragment.get('error_code') ?? '') ?? '';

export const linkError = () => words;
export const forgetLinkError = () => void (words = '');

/** The sign-in page's own copy: the signed-in page's notice is forgotten when nobody is signed in. */
let atGate = words;
export const gateLinkError = () => atGate;
export const forgetGateLinkError = () => void (atGate = '');
