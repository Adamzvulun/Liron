/**
 * The answer for a file under /assets/ that isn't there (#990): a tab left open across a release
 * asks for files the release removed. `vercel.json` sends those here (a file that exists is served
 * first), because its year-long Cache-Control for /assets/ also lands on Vercel's own 404, and a
 * browser would remember the miss for a year. A function's Cache-Control wins over `vercel.json`'s.
 */
export default {
  fetch: () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } }),
};
