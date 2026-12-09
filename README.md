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
