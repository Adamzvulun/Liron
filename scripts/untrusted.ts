// File names, test names, failure and commit messages in a pull request are untrusted. CI's reports
// (red-then-green.ts, proof-summary.ts, safari-summary.ts) print them through these.

/** Kept to one line, so it can't start a workflow command of its own. */
export const oneLine = (s: string) =>
  s
    .replace(/[\r\n]+/g, ' ')
    .replaceAll('##[', '# #[')
    .slice(0, 300);

/** Shown as typed in a job's summary: no markdown, HTML, table cell or math of its own. */
export const markdown = (s: string) => s.replace(/[\\`*_[\]<>|&#~!$]/g, '\\$&');
