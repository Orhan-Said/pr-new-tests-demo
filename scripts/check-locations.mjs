#!/usr/bin/env node
// Check that the lines scripts/new-tests.mjs reports for each definition are
// the lines Playwright itself reports, for every spec file in the suite.
// `playwright test --list` loads the files without starting a browser.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';

import { findDefinitions } from './new-tests.mjs';

const json = JSON.parse(
  execFileSync('npx', ['playwright', 'test', '--list', '--reporter=json'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }),
);
const testDir = json.config.rootDir;

const fromPlaywright = new Set();
const visit = (suite) => {
  // File-level suites have no line; describe suites and specs do.
  if (suite.line) fromPlaywright.add(`${suite.file}:${suite.line}`);
  for (const spec of suite.specs ?? []) fromPlaywright.add(`${spec.file}:${spec.line}`);
  for (const child of suite.suites ?? []) visit(child);
};
json.suites.forEach(visit);

const files = new Set([...fromPlaywright].map((loc) => loc.slice(0, loc.lastIndexOf(':'))));
const fromScript = new Set();
for (const file of files) {
  for (const def of findDefinitions(readFileSync(resolve(testDir, file), 'utf8'))) fromScript.add(`${file}:${def.line}`);
}

const missing = [...fromPlaywright].filter((loc) => !fromScript.has(loc));
const extra = [...fromScript].filter((loc) => !fromPlaywright.has(loc));
console.log(`${fromPlaywright.size} locations from Playwright, ${fromScript.size} from the script (${relative(process.cwd(), testDir) || '.'})`);
if (missing.length || extra.length) {
  console.error('Playwright only:', missing);
  console.error('script only:', extra);
  process.exitCode = 1;
}
