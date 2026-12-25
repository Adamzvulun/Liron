import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';

// What a builder reads (#1449): what broke, one line each and first, then what wasn't judged.
export default class implements Reporter {
  private broke: string[] = [];
  private failed: string[] = [];
  /** By screen, device and reason: the names. */
  private skipped = new Map<string, Set<string>>();
  private ran = 0;

  onTestEnd(test: TestCase, result: TestResult) {
    this.ran++;
    const found = result.annotations.filter((a) => a.type === 'broke');
    this.broke.push(...found.map((a) => `BROKE: ${a.description ?? ''}`));
    for (const a of result.annotations.filter((a) => a.type === 'skipped')) {
      const [where, why, name] = JSON.parse(a.description ?? '[]') as string[];
      const key = `${where}: ${why}`;
      this.skipped.set(key, (this.skipped.get(key) ?? new Set()).add(name ?? ''));
    }
    // A screen that didn't open or crashed: the first line, without the stack.
    for (const e of result.errors) {
      const line = (e.message ?? String(e.value)).split('\n')[0] ?? '';
      if (!line.includes('see the BROKE lines')) this.failed.push(`FAILED: ${test.title}: ${line}`);
    }
  }

  onError(error: { message?: string }) {
    this.failed.push(`FAILED: ${(error.message ?? '').split('\n')[0]}`);
  }

  onEnd(result: FullResult) {
    const notes = [...this.skipped].map(([key, names]) => {
      const some = [...names].slice(0, 3).join(' ');
      return `  not judged, ${key}: ${some}${names.size > 3 ? ` +${names.size - 3}` : ''}`;
    });
    console.log([...this.broke, ...this.failed, ...notes].join('\n'));
    console.log(`${this.broke.length} broke, ${this.ran} goes run, ${result.status}.`);
  }
}
