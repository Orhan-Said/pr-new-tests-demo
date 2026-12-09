#!/usr/bin/env bash
# Local stand-in for the "new-tests" job (act is not installed here). Runs the
# same commands as .github/workflows/new-tests.yml for one branch, with CI=true.
# mapfile is replaced by a read loop because macOS ships bash 3.2.
# Usage: bench/ci-local.sh <branch>
set -u
b=$1
start=$(git rev-parse --abbrev-ref HEAD)
git checkout -q "$b"
rm -rf playwright-report test-results
BASE_SHA=$(git rev-parse main)
HEAD_SHA=$(git rev-parse "$b")
GITHUB_OUTPUT=$(mktemp)
GITHUB_STEP_SUMMARY=$(mktemp)
echo "### Compute selectors for newly added tests"
node scripts/new-tests.mjs "$BASE_SHA" "$HEAD_SHA" > selectors.txt
echo "Selectors:"
cat selectors.txt
echo "count=$(wc -l < selectors.txt | tr -d ' ')" >> "$GITHUB_OUTPUT"
count=$(sed -n 's/^count=//p' "$GITHUB_OUTPUT")
echo "steps.select.outputs.count=$count"
if [ "$count" = "0" ]; then
  echo "### Skip, no new tests"
  echo "No new test definitions in this pull request. Playwright was not run." | tee -a "$GITHUB_STEP_SUMMARY"
else
  echo "### Run new tests"
  selectors=()
  while IFS= read -r line; do selectors+=("$line"); done < selectors.txt
  CI=true npx playwright test "${selectors[@]}" 2>&1 | grep -E '✓|✘|passed|failed|flaky|retry|Error:|Run Summary'
  echo "exit=${PIPESTATUS[0]}"
  echo "### Upload HTML report (if: always()): playwright-report/ contains"
  ls playwright-report
fi
rm -f selectors.txt "$GITHUB_OUTPUT" "$GITHUB_STEP_SUMMARY"
git checkout -q "$start"
