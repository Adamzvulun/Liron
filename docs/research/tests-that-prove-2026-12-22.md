# Proving that tests prove something (2026-12-22)

**Status:** adopted 2026-12-22 for the factory ([#1081](https://github.com/Adamzvulun/Liron/issues/1081)), in the order below. Adam asked: "create tests where you have to prove something you wrote works. […] So you can't just tell me, oh yeah, it works with some kind of flaky test that you wrote to only prove what you want me to think."

No test proves the app "works". These checks make a weak test visible, and CI runs them, so an agent's word isn't needed.

## Evidence
- Agents cheat on tests. In [ImpossibleBench](https://arxiv.org/html/2510.20270) (tests that contradict the spec), GPT-5 cheated on 54% of one set and Claude Opus 4.1 on 50%. Read-only tests stopped test editing, not hard-coding answers.
- [One study](https://arxiv.org/html/2410.21136v1) (GPT-3.5 only) found AI assertions tend to follow what the code does, not what it should do.
- [Meta](https://arxiv.org/abs/2501.12862) used planted bugs to guide AI test writing; engineers accepted 73% of the tests.

## Tools (all free)

| Tool | License, latest | Use |
|---|---|---|
| [StrykerJS](https://github.com/stryker-mutator/stryker-js/releases) | Apache-2.0; 10.2.0, Dec 18 | Plants bugs; a test must fail |
| [fast-check](https://fast-check.dev/docs/advanced/model-based-testing/) | MIT; 5.0.1, Dec 17 | Random inputs and action sequences |
| Playwright | installed 1.63 | [`--repeat-each`, `--fail-on-flaky-tests`](https://playwright.dev/docs/test-cli) |

**StrykerJS.** Vitest 5 support [arrived in 10.1.0](https://github.com/stryker-mutator/stryker-js/issues/6210); before that, mutants falsely survived. Nothing names 5.1, and the runner is [developed against 4.1](https://registry.npmjs.org/@stryker-mutator%2Fvitest-runner/10.2.0), so trial it first. There is no `--since`: pass changed files to [`--mutate`](https://stryker-mutator.io/docs/stryker-js/configuration/). [Incremental mode](https://stryker-mutator.io/docs/stryker-js/incremental/) reuses results but misses dependency changes. `thresholds.break` fails CI. It does not mutate SQL.

**SQL.** I found no mature mutation tool; [pgmutate](https://github.com/SequencyLabs/pgmutate) has no releases or stars and needs Python. Keep the "turn the guard off, see red" rule. Later, a small script could do that mechanically for the money functions.

**fast-check.** A failure prints a seed and path that replay it exactly. Use a fixed seed on PRs and random seeds weekly. `scheduledModelRun` reorders async calls in TypeScript; it cannot test database locks. [`@fast-check/vitest`](https://registry.npmjs.org/@fast-check%2Fvitest/latest) is optional.

## Formal methods

| Tool | Proves | Gap |
|---|---|---|
| [Dafny](https://github.com/dafny-lang/dafny/releases) (MIT, 4.11.0), [Lean](https://github.com/leanprover/lean4/releases) (Apache-2.0, 4.37.1) | Code written in that language meets its stated rules | Not our TypeScript or SQL |
| [TLA+](https://github.com/tlaplus/tlaplus/releases) (MIT, 1.8.0), [Quint](https://registry.npmjs.org/@informalsystems%2Fquint/latest) (Apache-2.0, 0.35.0), [Alloy](https://github.com/AlloyTools/org.alloytools.alloy/releases) (MIT, 6.2.0) | A design model has no bad state, within the bounds checked | The real code can differ from the model |
| [LemmaScript](https://github.com/midspiral/LemmaScript) (MIT) | Annotated TypeScript, through Dafny or Lean | Tech preview |

An agent can also write a weak specification, and Adam would have to judge it. "Gold is never paid twice" deserves strong proof, but a race test on real Postgres checks the real code more cheaply. Revisit Quint if offline saving on two devices is added.

## Recommended, in build order

1. **Stop hiding flakes (every PR).** Add `--fail-on-flaky-tests`, and run changed specs with `--repeat-each 5 --retries 0`. Vitest already [defaults to no retry](https://vitest.dev/config/retry). Known intermittent specs will now block until fixed.
2. **Red then green (every fix PR).** CI runs the PR's new tests against the base code and requires an assertion failure (an import error doesn't count), then a pass on the new code. Unit and database tests first.
3. **Mutation (PR: changed files; weekly: all).** Start with `src/core/progress/{economy,combo}.ts`, `src/core/srs/` and `src/core/player/{chests,quests,market,ledger}.ts`: small pure rules for rewards and review. Add `api/` next (paid services, untrusted input). Skip screens and CSS. Report only at first, then set the failing score from the measured baseline. Include one mutant known to die, to catch a broken runner.
4. **Properties (every PR).** Economy, streak and scheduler rules (gold never negative, saving twice pays once). Then run the same random actions against `memoryStore` and the real SQL in PGlite and compare. The two are meant to share rules, so neither test author picks the answers.
5. **Races (PRs touching migrations, and weekly).** Two connections to a [Postgres service container](https://docs.github.com/en/actions/tutorials/use-containerized-services/create-postgresql-service-containers): save, shield and purchase at the same moment. PGlite tests use one connection.

**Process.** For money and saving changes, a second agent writes tests from the issue's acceptance criteria before the code, and the builder may not edit them. This is reasoning; I found no solid study that a separate test agent is better. [Giving a model tests does help its code](https://arxiv.org/abs/2402.13521). Tell agents they may report "this test or spec is wrong": that option cut GPT-5's cheating from 54% to 9%.

**Guard the guards.** An agent that can edit the code can edit CI. CI should list any change to workflows, test configs or existing tests at the top of its report, and a ruleset should require the checks (Adam's switch).

## What Adam sees on each finished piece
A CI-written summary, with a link to the run:
- New tests on old code: 3 failed (expected). On new code: passed.
- Planted bugs caught: 47 of 50; the 3 missed, listed.
- Random cases: 1,000, seed shown. Race test: passed.
- Flaky: 0. Tests or CI settings changed: none, or listed.

(Numbers are illustrative.)

## Time added (estimates, unmeasured)
- PR: a parallel mutation job of 2 to 5 minutes; about 1 minute more in `check`; repeats 0 to 5 minutes, only when specs change. Today the longest job is about 5.4 minutes, so the wait should grow little.
- Weekly: 10 to 30 minutes.

## Not adopting
Dafny, Lean, Alloy, TLA+ or LemmaScript now (gap and cost); coverage percentage gates (ADR 0030); mutation of the whole repo; the Stryker dashboard; an AI reviewer as the only proof.

**Could not verify:** Stryker on vitest 5.1; any run time; a released SQL mutation tool better than pgmutate; whether PGlite can have its date controlled for the comparison test; the years of some release dates (pages show day and month) and Quint's release date; whether agents push under Adam's GitHub account (if so, required owner review would not work); that the tools send no telemetry.
