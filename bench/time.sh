#!/usr/bin/env bash
# Wall-clock timings: full suite vs only the selected new tests, on each local
# PR branch, plus the lint/typecheck gate and the selector script itself.
# Writes one JSON line per measurement to bench/results.jsonl.
# Run from the repository root with a clean tree and nothing on port 4173.
set -u
RUNS=${RUNS:-5}
out=bench/results.jsonl
start=$(git rev-parse --abbrev-ref HEAD)
{
  echo "{\"machine\":\"$(sysctl -n machdep.cpu.brand_string 2>/dev/null || uname -m)\",\"logicalCpus\":$(sysctl -n hw.logicalcpu 2>/dev/null || nproc),\"node\":\"$(node -v)\",\"playwright\":\"$(npx playwright --version)\",\"date\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"loadavg\":\"$(sysctl -n vm.loadavg 2>/dev/null)\",\"runs\":$RUNS}"
  git checkout -q main
  node scripts/bench.mjs "$RUNS" "gate main: lint+typecheck" -- bash -c 'npm run -s lint && npm run -s typecheck'
  node scripts/bench.mjs "$RUNS" "full main" -- npx playwright test --reporter=dot
  for b in pr/todo-filters pr/form-keyboard pr/a11y-spec pr/counter-step; do
    git checkout -q "$b"
    node scripts/bench.mjs "$RUNS" "select $b" -- node scripts/new-tests.mjs main "$b"
    node scripts/new-tests.mjs main "$b" > /tmp/selectors.$$ 2>/dev/null
    # shellcheck disable=SC2046
    node scripts/bench.mjs "$RUNS" "selected $b ($(wc -l < /tmp/selectors.$$ | tr -d ' ') selectors)" -- npx playwright test --reporter=dot $(cat /tmp/selectors.$$)
    node scripts/bench.mjs "$RUNS" "full $b" -- npx playwright test --reporter=dot
  done
  rm -f /tmp/selectors.$$
} | tee "$out"
git checkout -q "$start"
