// The two content patterns the first load also needs, apart from schema.ts so it needn't carry
// zod (#1611).

/** A media file’s path (schema.ts `Media`). */
export const MEDIA_PATH = /^[a-z0-9][a-z0-9/._-]*$/i;
export const MEDIA_PATH_MAX = 256;
/** A pack’s source, e.g. `waymark` (schema.ts `ContentPack`). */
export const PACK_SOURCE = /^[a-z][a-z0-9-]{1,39}$/;
