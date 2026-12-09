#!/usr/bin/env bash
# For each local PR branch: print the selectors from scripts/new-tests.mjs and,
# for comparison, from the POSIX port of the original AWK program, then run
# only the selected tests. Run from the repository root with a clean tree.
set -u
branches=("$@")
[ ${#branches[@]} -gt 0 ] || branches=(pr/todo-filters pr/form-keyboard pr/a11y-spec pr/counter-step pr/no-new-tests)
start=$(git rev-parse --abbrev-ref HEAD)
for b in "${branches[@]}"; do
  echo "=================== $b"
  git checkout -q "$b" || exit 1
  node scripts/new-tests.mjs main "$b" > selectors.txt
  echo "--- scripts/new-tests.mjs"
  cat selectors.txt
  echo "--- legacy/posix-port.awk, original pathspec (no :(glob))"
  git diff -U0 "main...$b" -- 'tests/e2e/**/*.spec.ts' 'tests/e2e/**/*.test.ts' | awk -f legacy/posix-port.awk
  echo "--- legacy/posix-port.awk, :(glob) pathspec"
  git diff -U0 "main...$b" -- ':(glob)tests/e2e/**/*.spec.ts' ':(glob)tests/e2e/**/*.test.ts' | awk -f legacy/posix-port.awk
  if [ -s selectors.txt ]; then
    echo "--- npx playwright test <selectors>"
    # shellcheck disable=SC2046
    npx playwright test --reporter=list $(cat selectors.txt) 2>&1 | grep -E '✓|✘|-  |passed|failed|skipped|Error:' | grep -v '^\s*at '
    echo "exit=${PIPESTATUS[0]}"
  else
    echo "--- no new test definitions, Playwright not run"
  fi
done
rm -f selectors.txt
git checkout -q "$start"
