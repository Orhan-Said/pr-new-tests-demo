#!/usr/bin/env node
// Time a command several times and print each wall-clock duration plus the
// median and range.
// Usage: node scripts/bench.mjs <runs> <label> -- <command> [args...]
import { spawnSync } from 'node:child_process';

const [runsArg, label, sep, command, ...args] = process.argv.slice(2);
const runs = Number(runsArg);
if (!Number.isInteger(runs) || runs < 1 || !label || sep !== '--' || !command) {
  console.error('usage: node scripts/bench.mjs <runs> <label> -- <command> [args...]');
  process.exit(2);
}

const seconds = [];
const exitCodes = [];
for (let i = 0; i < runs; i += 1) {
  const start = process.hrtime.bigint();
  const result = spawnSync(command, args, { stdio: 'ignore' });
  seconds.push(Number(process.hrtime.bigint() - start) / 1e9);
  exitCodes.push(result.status);
}
const sorted = [...seconds].sort((a, b) => a - b);
const mid = sorted.length >> 1;
const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
const round = (x) => Math.round(x * 100) / 100;
console.log(
  JSON.stringify({
    label,
    command: [command, ...args].join(' '),
    runs,
    seconds: seconds.map(round),
    exitCodes,
    median: round(median),
    min: round(sorted[0]),
    max: round(sorted[sorted.length - 1]),
  }),
);
