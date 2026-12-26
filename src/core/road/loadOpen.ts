import { adminFor } from '../admin/level.ts';
import type { OpenStep, SubjectInfo } from '../subject.ts';

/** The hall's steps, for the keeper alone: a no, an error or no answer is null. */
export const loadOpen = (
  client: Parameters<typeof adminFor>[0],
  subject: Pick<SubjectInfo, 'openStep'>,
): Promise<OpenStep | null> =>
  adminFor(client, 1)
    .then(async (yes) => (yes ? ((await subject.openStep?.()) ?? null) : null))
    .catch((e: unknown) => {
      console.error(e);
      return null;
    });
