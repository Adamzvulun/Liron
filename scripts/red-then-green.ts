// New tests must fail on the old code first (#1088): a test that also passes without the change
// proves nothing. ci.yml runs this on each pull request into dev; docs/process/CI.md says the rest.
//   node scripts/red-then-green.ts BASE HEAD
//   node scripts/red-then-green.ts --zone BASE HEAD   (#1539)
// The changed test files run twice, in two temporary checkouts: HEAD (all must pass), and BASE with
// HEAD's tests in it (each file needs a test that fails on an assertion).
// `--zone` instead runs those files once, here as checked out, fourteen hours ahead of UTC.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import ts from 'typescript';
import { markdown, oneLine } from './untrusted.ts';

type Kind = 'function' | 'async' | 'class' | 'const';
type Result = {
  name: string;
  message: string;
  status: string;
  assertionResults: { title: string; status: string; failureMessages: string[] | null }[];
};

const PROOF = /^(src\/.*\.test\.tsx?|(supabase\/tests|tests)\/.*\.test\.ts)$/;
// What tests lean on: the old code gets HEAD's copy.
const HELPER = /^(supabase\/)?tests\/|(^|\/)__snapshots__\/|^src\/.*\.fixture\.tsx?$/;
const CODE =
  /^(src|api|scripts|public|welcome|supabase\/migrations|\.claude\/hooks)\/.*\.(ts|tsx|sql|sh|js)$/;
const SPEC = /^tests\/e2e\/.*\.spec\.ts$/;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const git = (...args: string[]) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 26 });

const command = (s: string) =>
  s.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');

const lines: { text: string; level?: 'error' | 'notice' }[] = [];
const say = (text: string, level?: 'error' | 'notice') => lines.push({ text, level });
// Test files proven, counted where each is: a printed line can quote a test title, which is untrusted.
let proved = 0;
/** For the `proof` job (proof-summary.ts): counted here, and cut so the output stays small. */
const report = () => {
  const failed = lines.filter((l) => l.level === 'error');
  const excused = lines.filter((l) => l.level === 'notice');
  const rest = lines.filter((l) => !l.level);
  const all = [...failed, ...excused, ...rest];
  const shown = all.slice(0, 30).map((l) => ({ text: oneLine(l.text) }));
  if (all.length > 30)
    shown.push({ text: `and ${all.length - 30} more, in the check job’s summary` });
  return {
    proved,
    excused: excused.length,
    failed: failed.length,
    lines: shown,
  };
};
const finish = () => {
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, `newtests=${JSON.stringify(report())}\n`);
  for (const { text, level } of lines)
    console.log(level ? `::${level} title=New tests on the old code::${command(text)}` : text);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### New tests on the old code\n\n${lines.map((l) => `- ${markdown(l.text)}`).join('\n')}\n`,
    );
  process.exitCode = lines.some((l) => l.level === 'error') ? 1 : 0;
};

/** The values a module exports, and every value name it has at its top level. */
function names(file: string, source: string) {
  const exported = new Map<string, Kind>();
  const local = new Map<string, Kind>();
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const has = (node: ts.Node, kind: ts.SyntaxKind) =>
    ts.canHaveModifiers(node) && !!ts.getModifiers(node)?.some((m) => m.kind === kind);
  const fn = (node: ts.SignatureDeclaration): Kind =>
    has(node, ts.SyntaxKind.AsyncKeyword) || node.type?.getText().startsWith('Promise')
      ? 'async'
      : 'function';
  const add = (statement: ts.Node, name: string, kind: Kind) => {
    local.set(name, kind);
    if (has(statement, ts.SyntaxKind.ExportKeyword))
      exported.set(has(statement, ts.SyntaxKind.DefaultKeyword) ? 'default' : name, kind);
  };
  const bind = (statement: ts.Node, name: ts.BindingName, kind: Kind) => {
    if (ts.isIdentifier(name)) add(statement, name.text, kind);
    else
      for (const e of name.elements) if (ts.isBindingElement(e)) bind(statement, e.name, 'const');
  };
  for (const s of tree.statements) {
    if (has(s, ts.SyntaxKind.DeclareKeyword)) continue;
    if (ts.isFunctionDeclaration(s) && s.body) add(s, s.name?.text ?? 'default', fn(s));
    else if (ts.isClassDeclaration(s)) add(s, s.name?.text ?? 'default', 'class');
    else if (ts.isEnumDeclaration(s)) add(s, s.name.text, 'const');
    else if (ts.isVariableStatement(s))
      for (const d of s.declarationList.declarations) {
        const init = d.initializer;
        const isFn = init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init));
        bind(s, d.name, isFn ? fn(init) : 'const');
      }
    else if (ts.isImportDeclaration(s) && !s.importClause?.phaseModifier) {
      const { name, namedBindings } = s.importClause ?? {};
      if (name) local.set(name.text, 'const');
      if (namedBindings && ts.isNamespaceImport(namedBindings))
        local.set(namedBindings.name.text, 'const');
      else
        for (const e of namedBindings?.elements ?? [])
          if (!e.isTypeOnly) local.set(e.name.text, 'const');
    }
  }
  for (const s of tree.statements) {
    if (ts.isExportAssignment(s)) exported.set('default', 'function');
    if (!ts.isExportDeclaration(s) || s.isTypeOnly || !s.exportClause) continue;
    if (ts.isNamespaceExport(s.exportClause)) exported.set(s.exportClause.name.text, 'const');
    else
      for (const e of s.exportClause.elements) {
        if (e.isTypeOnly) continue;
        const own = s.moduleSpecifier ? undefined : (e.propertyName ?? e.name).text;
        // A type in this file, exported without `type`: not a value.
        if (own && !local.has(own)) continue;
        exported.set(e.name.text, (own && local.get(own)) || 'function');
      }
  }
  return { exported, local };
}

/** What the old file needs so that a test of something new reaches its assertion. */
function standIns(file: string, before: string, after: string) {
  const old = names(file, before);
  return [...names(file, after).exported]
    .filter(([name]) => !old.exported.has(name))
    .map(([name, kind]) => {
      const async = kind === 'async' ? 'async ' : '';
      if (name === 'default') return `export default ${async}function () {}`;
      if (old.local.has(name)) return `export { ${name} };`;
      if (kind === 'class') return `export class ${name} {}`;
      if (kind === 'const') return `export const ${name} = undefined;`;
      return `export ${async}function ${name}() {}`;
    });
}

/** Whether a title could come from a test in this source, `it.each` patterns included. */
function titled(file: string, source: string) {
  const known: RegExp[] = [];
  const visit = (node: ts.Node) => {
    const title = ts.isCallExpression(node) && node.arguments[0];
    if (title && /^(it|test)\b/.test(node.expression.getText())) {
      const parts = ts.isStringLiteralLike(title)
        ? title.text.split(/%[a-z#$]|\$[\w.]+/i)
        : ts.isTemplateExpression(title)
          ? [title.head.text, ...title.templateSpans.map((s) => s.literal.text)]
          : undefined;
      if (parts) known.push(new RegExp(`^${parts.map(escape).join('.*')}$`, 's'));
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true));
  return (title: string) => known.some((k) => k.test(title));
}

function vitest(tree: string, files: string[], out: string): Map<string, Result> {
  // This script's own tests run it from inside vitest: the inner run must not think it's a worker.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([k]) => !k.startsWith('VITEST') && k !== 'GITHUB_STEP_SUMMARY',
    ),
  );
  const run = spawnSync(
    process.execPath,
    ['node_modules/vitest/vitest.mjs', 'run', ...files, '--reporter=json', `--outputFile=${out}`],
    { cwd: tree, env, encoding: 'utf8', maxBuffer: 1 << 26 },
  );
  if (!existsSync(out))
    throw new Error(
      `vitest wrote no results (${run.error?.message ?? `exit ${run.status}`}): ${run.stderr?.slice(-2000)}`,
    );
  const { testResults } = JSON.parse(readFileSync(out, 'utf8')) as { testResults: Result[] };
  return new Map(testResults.map((r) => [relative(tree, r.name), r]));
}

// `.resolves`, `.rejects` and snapshots throw a plain Error: the stack or the message names them.
// A missing snapshot reads like a wrong one, so the old code gets HEAD's snapshot files (HELPER).
const isAssertion = (m: string) =>
  m.startsWith('AssertionError: ') ||
  /^Error: Snapshot (`.*`|properties) mismatched/.test(m) ||
  (m.startsWith('Error: ') && /__VITEST_(RESOLVES|REJECTS)__/.test(m));

const failed = (r: Result) => r.assertionResults.filter((a) => a.status === 'failed');
const firstFailure = (r: Result) =>
  oneLine(failed(r)[0]?.failureMessages?.[0]?.split('\n    at ')[0] ?? r.message);

const show = { encoding: 'utf8', maxBuffer: 1 << 26 } as const;

function compare(base: string, head: string, files: string[], changed: [string, string][]) {
  const root = git('rev-parse', '--show-toplevel').trim();
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'red-then-green-')));
  const trees = { head: join(temp, 'head'), old: join(temp, 'old') };
  try {
    for (const [name, sha] of [
      ['head', head],
      ['old', base],
    ] as const) {
      git('worktree', 'add', '--quiet', '--detach', trees[name], sha);
      symlinkSync(join(root, 'node_modules'), join(trees[name], 'node_modules'));
    }
    const put = (file: string, text: string) => {
      mkdirSync(dirname(join(trees.old, file)), { recursive: true });
      writeFileSync(join(trees.old, file), text);
    };
    for (const [status, file] of changed) {
      const inOld = join(trees.old, file);
      if (PROOF.test(file) || HELPER.test(file)) {
        if (status === 'D') rmSync(inOld, { force: true });
        else cpSync(join(trees.head, file), inOld);
      } else if (status === 'D') continue;
      else if (status === 'A' && file.endsWith('.json')) put(file, '{}\n');
      // A new shell script does nothing, so a test that runs it reaches its assertion.
      else if (status === 'A' && file.endsWith('.sh')) {
        put(file, '#!/bin/sh\n');
        chmodSync(inOld, 0o755);
      } else if (CODE.test(file) && /(?<!\.d)\.tsx?$/.test(file)) {
        const before = existsSync(inOld) ? readFileSync(inOld, 'utf8') : '';
        const added = standIns(file, before, readFileSync(join(trees.head, file), 'utf8'));
        if (added.length || status === 'A') put(file, [before, ...added, ''].join('\n'));
      }
    }
    return {
      now: vitest(trees.head, files, join(temp, 'head.json')),
      then: vitest(trees.old, files, join(temp, 'old.json')),
    };
  } finally {
    // Removed first, then forgotten by git; this never follows the node_modules link.
    rmSync(temp, { recursive: true, force: true });
    for (const tree of Object.values(trees))
      spawnSync('git', ['worktree', 'remove', '--force', tree]);
  }
}

/** Where the branch left the base, and what it changed since: [status, file]. */
function since(base: string, head: string) {
  // Where the branch left the base: what the base gained since is not the branch’s change.
  base = git('merge-base', base, head).trim();
  const parts = git('diff', '--name-status', '--no-renames', '-z', base, head, '--').split('\0');
  const changed: [string, string][] = [];
  for (let i = 0; i + 1 < parts.length; i += 2)
    changed.push([String(parts[i]), String(parts[i + 1])]);
  const present = changed.filter(([status]) => status !== 'D').map(([, file]) => file);
  return { base, changed, present };
}

/** A test that counts days in UTC passes here and fails on `dev`’s checkpoint: found before. */
function zone(base: string, head: string) {
  process.chdir(git('rev-parse', '--show-toplevel').trim());
  const files = since(base, head).present.filter((f) => PROOF.test(f));
  if (!files.length) return console.log('No unit test file changed: nothing to run.');
  // No shell: a file’s name comes from the pull request.
  const { status } = spawnSync(
    process.execPath,
    ['node_modules/vitest/vitest.mjs', 'run', ...files, '--maxWorkers=2'],
    { stdio: 'inherit', env: { ...process.env, TZ: 'Pacific/Kiritimati' } },
  );
  process.exitCode = status === 0 ? 0 : 1;
}

function main(base: string, head: string) {
  process.chdir(git('rev-parse', '--show-toplevel').trim());
  const { base: from, changed, present } = since(base, head);
  base = from;
  let proof = present.filter((f) => PROOF.test(f));
  const code = changed.some(([, f]) => CODE.test(f) && !HELPER.test(f) && !/\.test\.tsx?$/.test(f));
  if (!proof.length && !code)
    return say(
      'Nothing to prove: no unit test changed, and no file this check counts as code (docs/process/CI.md).',
    );

  const message = git(
    'log',
    '-1',
    '--no-merges',
    '--topo-order',
    '--format=%B',
    `${base}..${head}`,
  );
  // Two wordings, one rule: a removal is a change of behavior, so it needs its own.
  const all = /^(No behavior change|Removed):[ \t]*(\S.*)$/m.exec(message);
  if (all) {
    const more = proof.length > 5 ? ` and ${proof.length - 5} more` : '';
    const unrun = proof.length
      ? `Not run on the old code: ${proof.slice(0, 5).map(oneLine).join(', ')}${more}.`
      : 'Code changed with no test.';
    return say(
      `${all[1]} (the whole pull request), says the commit: ${oneLine(String(all[2]))}. ${unrun}`,
      'notice',
    );
  }

  const one = /^(No behavior change|Removed) in (\S+):[ \t]*(\S.*)$/gm;
  for (const [, label, file, why] of message.matchAll(one)) {
    if (!proof.includes(String(file))) continue;
    say(
      `${file}: not run on the old code. ${label}, says the commit: ${oneLine(String(why))}`,
      'notice',
    );
    proof = proof.filter((f) => f !== file);
  }

  const specs = present.some((f) => SPEC.test(f));
  if (!proof.length) {
    if (!code) return;
    if (specs)
      return say(
        'Code changed, with browser specs and no unit tests to run on the old code. ' +
          'The specs were not run on the old code.',
        'notice',
      );
    return say(
      'Code changed and no test proves it. Add a test that fails without the change, or put ' +
        '“No behavior change: <why>”, or “Removed: <why>” for a removal, in the newest commit message.',
      'error',
    );
  }

  const { now, then } = compare(base, head, proof, changed);
  for (const file of proof) {
    const fresh = now.get(file);
    const old = then.get(file);
    if (!fresh || !old) {
      say(`${file}: vitest did not run it.`, 'error');
      continue;
    }
    const count = fresh.assertionResults.length;
    if (fresh.status !== 'passed') {
      say(
        `${file}: fails on the new code, so fix that first. ${firstFailure(fresh)}`.trim(),
        'error',
      );
      continue;
    }
    const red = failed(old).filter((a) => a.failureMessages?.some(isAssertion)).length;
    if (!red) {
      const other = failed(old).length || old.status === 'failed';
      say(
        `${file}: none of ${count} tests failed on an assertion on the old code, so none proves ` +
          'the change. Assert on the call, then on its value (that it exists proves little); for ' +
          'a crash fix, expect(() => f()).not.toThrow(). Where there is nothing to prove, put ' +
          `“No behavior change in ${file}: <why>”, or “Removed in ${file}: <why>”, in the ` +
          'newest commit message.' +
          (other
            ? ` It failed another way: ${firstFailure(old)}. Only a failed assertion counts. If ` +
              'the old code lacks what the test calls, it returns nothing there (for .resolves, ' +
              'that needs async or a written Promise type).'
            : ''),
        'error',
      );
      continue;
    }
    proved++;
    say(
      `${file}: ${red} of ${count} tests failed on the old code, as they should; all pass on the new code.`,
    );
    const known = titled(file, spawnSync('git', ['show', `${base}:${file}`], show).stdout);
    const weak = old.assertionResults.filter((a) => a.status === 'passed' && !known(a.title));
    if (weak.length)
      say(
        `${file}: new, but also passes on the old code: ${weak
          .slice(0, 5)
          .map((a) => oneLine(a.title))
          .join('; ')}${weak.length > 5 ? `; and ${weak.length - 5} more` : ''}`,
      );
  }
  if (specs) say('Browser specs changed too: they were not run on the old code.');
}

const args = process.argv.slice(2);
if (args[0] === '--zone') {
  const [, base, head] = args;
  if (!base || !head) throw new Error('usage: node scripts/red-then-green.ts --zone BASE HEAD');
  zone(base, head);
} else {
  const [base, head] = args;
  try {
    if (!base || !head) throw new Error('usage: node scripts/red-then-green.ts BASE HEAD');
    main(base, head);
  } catch (error) {
    say(`Could not check: ${error instanceof Error ? error.message : String(error)}`, 'error');
  }
  finish();
}
