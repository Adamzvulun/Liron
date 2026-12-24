// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// GitHub's branch rule requires one check, `all checks` (#1085), so it must cover every CI job.
const ADD = 'Add the new job’s id to `needs` of `all-checks` in .github/workflows/ci.yml.';

const yml = readFileSync('.github/workflows/ci.yml', 'utf8');
// Each job's id and its lines: the two-space keys under `jobs:`.
const parts = yml.slice(yml.indexOf('\njobs:\n')).split(/^ {2}([\w-]+):[ \t]*(?:#.*)?$/m);
const jobs = new Map<string, string>();
for (let i = 1; i < parts.length; i += 2) jobs.set(parts[i] ?? '', parts[i + 1] ?? '');
const gate = jobs.get('all-checks') ?? '';

/** The check names a job makes on a pull request: its name, once per matrix part. */
const checkNames = ([id, body]: [string, string]) => {
  const name = /^ {4}name: (.+)$/m.exec(body)?.[1] ?? id;
  const each = [...body.matchAll(/^ +- part: (.+)$/gm)].map((m) => m[1] ?? '');
  return each.length ? each.map((p) => name.replace('${{ matrix.part }}', p)) : [name];
};

describe('the `all checks` job', () => {
  it('needs every other job', () => {
    const needs = /^ {4}needs: \[(.*)\]$/m.exec(gate)?.[1]?.split(', ') ?? [];
    const others = [...jobs.keys()].filter((id) => id !== 'all-checks');
    expect(others).toContain('check');
    expect(needs.sort(), ADD).toEqual(others.sort());
  });

  it('runs even after a failed or cancelled job', () => {
    // `inputs` is empty on a pull request, so the second half is true there.
    expect(gate).toMatch(/^ {4}if: always\(\) && !inputs\.unit-only$/m);
  });

  it('is given every needed job’s result, and no job hides a failure from it', () => {
    expect(gate).toContain("RESULTS: ${{ join(needs.*.result, ' ') }}");
    // Such a job reports success to `needs` while its own check is red.
    expect(yml).not.toContain('continue-on-error');
  });

  it.each([
    ['success success', 0],
    ['success failure', 1],
    ['cancelled success', 1],
    ['success skipped', 1],
    ['', 1],
  ])('given “%s” exits %i', (RESULTS, status) => {
    const script = gate.split('run: |\n')[1] ?? '';
    expect(script).toContain('RESULTS');
    expect(spawnSync('bash', ['-e', '-c', script], { env: { RESULTS } }).status).toBe(status);
  });

  it('is all the branch rule asks for, and every check it names is one ci.yml makes', () => {
    const rules = JSON.parse(readFileSync('.github/rulesets/checked-work-only.json', 'utf8')) as {
      rules: { parameters?: { required_status_checks?: { context: string }[] } }[];
    };
    const required = rules.rules.flatMap(
      (r) => r.parameters?.required_status_checks?.map((c) => c.context) ?? [],
    );
    const made = [...jobs].flatMap(checkNames);
    expect(made).toContain('browser (timing)');
    for (const name of required) expect(made, `the rule asks for “${name}”`).toContain(name);
    expect(required).toEqual(['all checks']);
  });
});

describe('the browser tests’ parts', () => {
  it('are shards 1/M to M/M, each once', () => {
    const shards = [...yml.matchAll(/--shard (\d+\/\d+)/g)].map((m) => m[1]);
    expect(shards.length).toBeGreaterThan(0);
    expect(shards).toEqual(shards.map((_, i) => `${i + 1}/${shards.length}`));
  });
});
