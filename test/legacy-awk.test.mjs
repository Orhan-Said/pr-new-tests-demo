// Documents how the page's original AWK selector behaves, so the claims about
// it can be checked. These tests assert the old behaviour, faults included.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';

const legacy = (name) => fileURLToPath(new URL(`../legacy/${name}`, import.meta.url));
const awkVersion = spawnSync('awk', ['--version'], { encoding: 'utf8' });
const isGawk = /GNU Awk/.test(`${awkVersion.stdout}${awkVersion.stderr}`);

const run = (program, diff) => execFileSync('awk', ['-f', legacy(program)], { input: diff, encoding: 'utf8' }).trim().split('\n').filter(Boolean);

const header = ['diff --git a/e2e/cart.spec.ts b/e2e/cart.spec.ts', '--- a/e2e/cart.spec.ts', '+++ b/e2e/cart.spec.ts'];

describe('original AWK selector (legacy/original.awk)', () => {
  test('does not run on a non-GNU awk: three-argument match() is a gawk extension', { skip: isGawk && 'system awk is gawk' }, () => {
    const result = spawnSync('awk', ['-f', legacy('original.awk')], { input: '', encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /syntax error/);
  });
});

describe('POSIX port of the original logic (legacy/posix-port.awk)', () => {
  test('a blank added line is not counted, so later selectors are off by one', () => {
    const diff = [...header, '@@ -11,0 +12,3 @@', '+', "+  test('new', async () => {", '+  });'].join('\n');
    // The test( call is on line 13 of the new file; the program prints 12.
    assert.deepEqual(run('posix-port.awk', diff), ['e2e/cart.spec.ts:12']);
  });

  test('a comment containing test( is selected (false positive)', () => {
    const diff = [...header, '@@ -4,0 +5 @@', "+    // test('just a note')"].join('\n');
    assert.deepEqual(run('posix-port.awk', diff), ['e2e/cart.spec.ts:5']);
  });

  test('test.step, test.beforeEach and look-alike names are selected (false positives)', () => {
    const diff = [...header, '@@ -4,0 +5,3 @@', "+    await test.step('open', async () => {});", '+  test.beforeEach(async () => {});', "+  latest('x');"].join('\n');
    assert.deepEqual(run('posix-port.awk', diff), ['e2e/cart.spec.ts:5', 'e2e/cart.spec.ts:6', 'e2e/cart.spec.ts:7']);
  });

  test('a multi-line definition whose first line is test( is found', () => {
    const diff = [...header, '@@ -11,0 +12,3 @@', '+  test(', "+    'long title',", '+    async () => {});'].join('\n');
    assert.deepEqual(run('posix-port.awk', diff), ['e2e/cart.spec.ts:12']);
  });

  test('a chained definition (test.describe then .serial on the next line) is reported at the wrong line', () => {
    const diff = [...header, '@@ -11,0 +12,2 @@', '+test.describe', "+  .serial('chained', () => {});"].join('\n');
    // Playwright reports this describe at line 13; the program prints 12.
    assert.deepEqual(run('posix-port.awk', diff), ['e2e/cart.spec.ts:12']);
  });
});
