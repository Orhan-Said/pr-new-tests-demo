# pr-new-tests-demo

A GitHub Actions workflow that runs only the Playwright tests a pull request
adds. It is a small public demo of a workflow first built for a private
project.

On each pull request the workflow has two jobs:

1. **Lint and typecheck.** ESLint, `tsc --noEmit`, the selector's unit tests,
   and a check that the selector's line numbers match Playwright's.
2. **Playwright, new tests only.** It diffs the pull request against its base,
   turns every added `test(...)` or `test.describe(...)` into a `file:line`
   selector, and passes those to `npx playwright test`. If the pull request
   adds no test definitions, the job says so and stops. The HTML report is
   uploaded even when tests fail.

The workflow is in [.github/workflows/new-tests.yml](.github/workflows/new-tests.yml).
The selection logic is in [scripts/new-tests.mjs](scripts/new-tests.mjs), so you
can run it on your machine.

## Try it locally

You need Node 20 or later and git.

```sh
npm ci
npx playwright install chromium
npm run test:e2e                         # the whole suite (35 tests)
npm run test:selector                    # unit tests for the selector
npm run select -- main my-branch         # print selectors for my-branch
```

To run only what a branch adds, the same way CI does:

```sh
node scripts/new-tests.mjs main my-branch > selectors.txt
npx playwright test $(cat selectors.txt)
```

The demo app is a few static pages in `app/public/`, served by
`app/server.mjs` on `127.0.0.1:4173`. Playwright starts it for you. Nothing
leaves your machine.

## How tests are picked

`scripts/new-tests.mjs <base> <head>`:

1. Runs `git diff --unified=0 --find-renames <base>...<head>` on
   `tests/e2e/**/*.spec.ts` and `tests/e2e/**/*.test.ts`. The three dots mean
   "from the point where the branch left `<base>`", so tests that landed on
   `<base>` later are not picked up.
2. Reads the added line numbers from the hunk headers (`@@ -a,b +c,d @@`).
3. Reads each changed file as it is at `<head>`, blanks out comments and the
   inside of strings, and finds calls to `test`, `test.only`, `test.skip`,
   `test.fixme`, `test.fail`, `test.describe` and
   `test.describe.only|skip|fixme|serial|parallel` whose first argument is a
   string.
4. Keeps the calls that start on an added line and prints `file:line` for each.

What this means in practice:

| Change in the pull request | Selected? |
|---|---|
| New `test(...)` or `test.describe(...)` | Yes |
| New `test.only`, `test.skip`, `test.fixme`, `test.describe.serial`, ... | Yes |
| Definition split over several lines | Yes, at the line Playwright reports |
| Changed line inside an existing test | No |
| Comment or string that contains `test(` | No |
| `test.step`, `test.beforeEach`, `test.use`, `test.skip(condition)` | No |
| Deleted test or deleted spec file | No |
| Spec file renamed, nothing else changed | No |
| Existing test whose title line changed | Yes (it looks new) |

`npm run check:locations` compares the script's line for every definition in
the suite with the line Playwright reports in `playwright test --list`. They
must match, or `file:line` would point at nothing.

## Proof on local branches

Five local branches stand in for pull requests. `bench/prove.sh` prints the
selectors for each and runs only those tests. Output: `bench/prove.log`.

| Branch | What it adds | Selected | Result |
|---|---|---|---|
| `pr/todo-filters` | 3 tests in an existing describe | 3 | 3 passed |
| `pr/form-keyboard` | a describe with 2 tests (one written over several lines), a comment containing `test(`, and an edited line in an existing test | 3 (describe + 2 tests) | 2 passed |
| `pr/a11y-spec` | a new spec file with 3 tests | 3 | 3 passed |
| `pr/counter-step` | 2 tests, one wrong on purpose | 2 | 1 passed, 1 failed (exit 1) |
| `pr/no-new-tests` | an edit inside an existing test | 0 | Playwright not run |

The first version of `pr/todo-filters` failed for a real reason: the locator
`getByRole('button', { name: 'Done' })` also matched "Clear done". The selected
run caught it; the second commit on that branch fixes it.

`bench/ci-local.sh <branch>` runs the job's commands with `CI=true` (act is
not used). Output: `bench/ci-local.log`.

## Timing

`bench/time.sh` times each command 5 times with `scripts/bench.mjs`. Raw data:
`bench/results.jsonl`. Wall-clock seconds, median (min to max), N = 5,
Apple M3 Max, 16 logical CPUs, Node v24.18.0, Playwright 1.65.1, Chromium
only, default workers. The machine was busy with other work during the run
(load average about 19).

| Branch | Full suite | Selected only |
|---|---|---|
| `main` (35 tests) | 4.06 (3.93 to 4.15) | n/a |
| `pr/todo-filters` (38 tests, 3 new) | 4.36 (4.26 to 4.44) | 2.04 (1.97 to 2.12) |
| `pr/form-keyboard` (37 tests, 2 new) | 4.30 (4.19 to 4.38) | 1.66 (1.63 to 1.75) |
| `pr/a11y-spec` (38 tests, 3 new) | 4.34 (4.17 to 4.45) | 1.88 (1.87 to 1.93) |
| `pr/counter-step` (37 tests, 2 new, 1 failing) | 4.70 (4.67 to 5.13) | 3.69 (3.58 to 3.74) |

The selector script itself took 0.07 to 0.09 s. `npm run lint` plus
`npm run typecheck` took 1.58 s median (1.47 to 1.69) on `main`.

This suite is small, so most of each run is Playwright and web server start-up.
These numbers do not say how much time the workflow saves on a large suite or
on a GitHub runner. The failing branch's selected run includes a 2 s assertion
timeout.

## Compared with the original AWK version

The original used a one-line AWK program. `legacy/` keeps it, and
`test/legacy-awk.test.mjs` records how it behaves:

- It calls `match()` with three arguments, which only GNU awk supports. On
  macOS awk it stops with a syntax error.
- It counts added lines by hand and skips blank ones, so every blank added line
  shifts later selectors up by one. Playwright then either finds no test at
  that line and fails with "No tests found", or, if other selectors are valid,
  runs those and quietly skips the new test.
- It also selects comments that contain `test(`, and lines with `test.step(`
  or `test.beforeEach(`.

The original also filtered with the pathspec `e2e/**/*.spec.ts`. Without
`:(glob)`, git reads that as "at least one folder below `e2e/`", so spec files
directly in `e2e/` were never diffed. This version uses `:(glob)`.

## Limits

- It runs new tests alone. A new test that only fails next to other tests, or
  an existing test broken by the pull request, is not caught here. Keep a full
  run on `main` or on a schedule.
- Changing a test's body does not re-run it. Only new definitions run.
- Detection is a scan, not a parser. Unusual code, such as a custom wrapper
  around `test` or a regular expression right after `return`, can fool it.
- It only looks under `tests/e2e/`. Change `DEFAULT_PATHSPECS` for another
  layout.
- With `CI` set, `forbidOnly` is on, so a pull request that adds `test.only`
  fails on purpose.

## Layout

```
app/                    static demo app and its server
tests/e2e/              the Playwright suite (5 spec files)
scripts/new-tests.mjs   diff to file:line selectors
scripts/check-locations.mjs
scripts/bench.mjs       wall-clock timing helper
test/                   unit tests for the selector (node:test)
legacy/                 the original AWK program, for comparison
.github/workflows/      the workflow
```

## Licence

MIT. See [LICENSE](LICENSE).
