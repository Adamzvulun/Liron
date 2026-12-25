import type { AuthClient } from '@supabase/auth-js';
import type { PostgrestClient } from '@supabase/postgrest-js';
import type { RealtimeClient } from '@supabase/realtime-js';
import type { StorageClient } from '@supabase/storage-js';

// A file of its own: what imports the type must not drag in the client and its browser settings.

/**
 * All the app asks of the database library (ADR 0072). The live connection and file storage are
 * asked for by name, and load when first needed.
 */
export interface Db {
  auth: InstanceType<typeof AuthClient>;
  from: PostgrestClient['from'];
  rpc: PostgrestClient['rpc'];
  /** The live connection: the wire, and visiting together. */
  live(): Promise<Pick<RealtimeClient, 'channel' | 'removeChannel' | 'setAuth'>>;
  /** File storage: private recordings. */
  files(): Promise<Pick<StorageClient, 'from'>>;
}
