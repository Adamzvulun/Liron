import type { Db } from '../auth/db.ts';
import { send } from './messageApi.ts';
import { waiting } from './noAnswer.ts';

/** One row of admin_messages(): open ones first, newest first within each. */
export interface PlayerMessage {
  id: string;
  name: string | null;
  kind: 'bug' | 'idea' | 'other';
  body: string;
  place: string | null;
  version: string | null;
  user_agent: string | null;
  screen: string | null;
  created_at: string;
  closed_at: string | null;
  answer: string | null;
}

export async function loadMessages(client: Pick<Db, 'rpc'>): Promise<PlayerMessage[]> {
  const { data, error } = await client.rpc('admin_messages');
  if (error) throw new Error(error.message);
  return (data ?? []) as PlayerMessage[];
}

export const closeMessage = (client: Pick<Db, 'rpc'>, id: string, answer: string) =>
  send(client, 'admin_close_message', { p_id: id, p_answer: answer.trim() }, waiting());

export const deleteMessage = (client: Pick<Db, 'rpc'>, id: string) =>
  send(client, 'admin_delete_message', { p_id: id }, waiting());

/** “Chrome on Android” from a user agent; one it can’t read is shown as it came. */
export function browserOf(ua: string): string {
  const first = (list: [RegExp, string][]) => list.find(([re]) => re.test(ua))?.[1];
  // Order matters: most engines also claim to be Chrome or Safari, and Android to be Linux.
  const browser = first([
    [/Edg(e|A|iOS)?\//, 'Edge'],
    [/OPR\//, 'Opera'],
    [/SamsungBrowser\//, 'Samsung Internet'],
    [/Firefox\/|FxiOS\//, 'Firefox'],
    [/Chrome\/|CriOS\//, 'Chrome'],
    [/Safari\//, 'Safari'],
  ]);
  const system = first([
    [/Android/, 'Android'],
    [/iPhone/, 'iPhone'],
    [/iPad/, 'iPad'],
    [/Windows/, 'Windows'],
    [/Mac OS X/, 'Mac'],
    [/CrOS/, 'ChromeOS'],
    [/Linux/, 'Linux'],
  ]);
  return browser ? [browser, system].filter(Boolean).join(' on ') : ua;
}
