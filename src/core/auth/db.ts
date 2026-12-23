import type { SupabaseClient } from '@supabase/supabase-js';

// A file of its own: what imports the type must not drag in the client and its browser settings.

/**
 * All the app asks of the database library (ADR 0072). The live connection and file storage are
 * asked for by name, so they can load when first needed.
 */
export interface Db {
  auth: SupabaseClient['auth'];
  from: SupabaseClient['from'];
  rpc: SupabaseClient['rpc'];
  /** The live connection: the wire, and visiting together. */
  live(): Promise<Pick<SupabaseClient['realtime'], 'channel' | 'removeChannel' | 'setAuth'>>;
  /** File storage: private recordings. */
  files(): Promise<Pick<SupabaseClient['storage'], 'from'>>;
}
