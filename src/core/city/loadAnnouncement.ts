import type { SupabaseClient } from '@supabase/supabase-js';

export type Message = { id: number; text: string };

/** The newest current message, or null: a failed load shows nothing, the square never breaks. */
export async function loadAnnouncement(
  client: Pick<SupabaseClient, 'from'>,
): Promise<Message | null> {
  try {
    const { data, error } = await client
      .from('announcements')
      .select('id, text')
      .order('id', { ascending: false })
      .limit(1);
    const row = error ? null : data?.[0];
    return row && typeof row.text === 'string' ? (row as Message) : null;
  } catch {
    return null;
  }
}
