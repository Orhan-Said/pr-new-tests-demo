#!/usr/bin/env bash
# Run Playwright with the selectors that legacy/posix-port.awk prints for each
# local PR branch, to see what the original program would have run.
# :(glob) is used here so only the AWK step is compared; with the original
# pathspec the program gets no input for files directly in tests/e2e/.
set -u
start=$(git rev-parse --abbrev-ref HEAD)
log=$(mktemp)
for b in pr/todo-filters pr/form-keyboard pr/a11y-spec pr/counter-step; do
  git checkout -q "$b"
  sel=$(git diff -U0 "main...$b" -- ':(glob)tests/e2e/**/*.spec.ts' ':(glob)tests/e2e/**/*.test.ts' | awk -f legacy/posix-port.awk)
  echo "== $b, legacy selectors: $(echo $sel)"
  # shellcheck disable=SC2086
  npx playwright test --reporter=list $sel > "$log" 2>&1
  ec=$?
  grep -E '✓|✘|passed|failed|No tests found' "$log"
  echo "exit=$ec"
done
rm -f "$log"
git checkout -q "$start"
