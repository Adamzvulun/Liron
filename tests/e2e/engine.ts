import type { LaunchOptions } from '@playwright/test';

/** The run on Safari's engine (safari.yml), for the iPhones our players use. */
export const safari = process.env.SAFARI === '1';

/** Chromium's switches stop WebKit from starting. */
export const onChromium = (options: LaunchOptions): LaunchOptions => (safari ? {} : options);
