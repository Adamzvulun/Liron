import { describe, expect, it } from 'vitest';
import { claudeAllowed } from '../api/song.ts';
import { CLAUDE_CAP_MICRO, rows, type Usage } from '../src/core/admin/usage-rows.ts';

// The caps that live in SQL come from admin_usage() (supabase/tests/admin-usage.test.ts). The songs
// budget lives in api/song.ts and the api imports nothing from the app, so the panel's number is
// pinned here: a changed budget fails this test.
describe('the Claude budget cap the Stats panel shows', () => {
  it('is where claudeAllowed stops, to the micro-dollar', () => {
    expect(claudeAllowed(CLAUDE_CAP_MICRO - 1, {})).toBe(true);
    expect(claudeAllowed(CLAUDE_CAP_MICRO, {})).toBe(false);
    expect(rows({ songs_spent_micro: 0 } as Usage)[0]?.cap).toBe(CLAUDE_CAP_MICRO);
  });
});
