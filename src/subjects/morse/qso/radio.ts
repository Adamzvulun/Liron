// What the Radio Room remembers (E16): your station and the logbook. Kept apart from onAir.ts so
// the Morse progress can hold it without importing the cast. Design: docs/game/radio-qso.md.

import * as z from 'zod/mini';

/** Contacts the logbook keeps. */
export const LOG_KEEP = 100;

export const radioSchema = z.catch(
  z.object({
    call: z.catch(z.nullable(z.string().check(z.regex(/^[A-Z0-9]+$/))), null),
    name: z.catch(z.nullable(z.string().check(z.regex(/^[A-Z]{1,8}$/))), null),
    qth: z.catch(z.nullable(z.string().check(z.regex(/^[A-Z]{1,10}$/))), null),
    /** Contacts logged, all time. */
    contacts: z.catch(z.number().check(z.int(), z.minimum(0)), 0),
    /** A contact logged at 25 wpm or faster with no repeats asked: the Signal Master's QSO. */
    cleanFast: z.catch(z.boolean(), false),
    /** The latest contacts, newest last: the operator, the day and whether it made the log. */
    log: z.catch(
      z
        .array(z.object({ op: z.string(), day: z.string(), ok: z.boolean() }))
        .check(z.maxLength(LOG_KEEP)),
      [],
    ),
    /**
     * Each operator's own news lines with you, newest last (E15, ADR 0036): their memory of you,
     * so a story carries on. Kept here, in Supabase, never at the AI provider.
     */
    notes: z.catch(
      z.optional(
        z.record(z.string(), z.array(z.string().check(z.maxLength(80))).check(z.maxLength(3))),
      ),
      undefined,
    ),
    /** What you keyed as your own news to each operator, newest last (ADR 0037). */
    told: z.catch(
      z.optional(
        z.record(z.string(), z.array(z.string().check(z.maxLength(60))).check(z.maxLength(3))),
      ),
      undefined,
    ),
  }),
  { call: null, name: null, qth: null, contacts: 0, cleanFast: false, log: [] },
);

export type Radio = z.infer<typeof radioSchema>;
