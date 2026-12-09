#!/usr/bin/env node
// Print a Playwright `file:line` selector for every test or describe block
// that a pull request adds.
//
// Usage: node scripts/new-tests.mjs <base> <head> [pathspec...]
//
// It reads `git diff <base>...<head>` (three dots: the diff from the merge base
// to <head>, so commits that landed on <base> later are not included), takes the
// added line ranges from the hunk headers, then reads each changed spec file at
// <head> and keeps only the definitions whose first line is an added line.
// Comments and string contents are blanked before matching, so `// test(` is
// not a definition, and a definition split over several lines is still found.

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// :(glob) makes ** match zero or more directories. Without it git treats
// 'tests/e2e/**/*.spec.ts' as needing at least one subdirectory, so a spec file
// directly in tests/e2e/ would be skipped.
export const DEFAULT_PATHSPECS = [':(glob)tests/e2e/**/*.spec.ts', ':(glob)tests/e2e/**/*.test.ts'];

const git = (args, cwd) =>
  execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });

/**
 * Parse a unified diff made with --unified=0 into the added line numbers of
 * each file, keyed by the file's path on the new side.
 * @param {string} diff
 * @returns {Map<string, Set<number>>}
 */
export function parseAddedLines(diff) {
  const added = new Map();
  let file = null;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) {
      const target = line.slice(4).replace(/^"(.*)"$/, '$1');
      file = target === '/dev/null' ? null : target.replace(/^b\//, '');
      continue;
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk && file) {
      const start = Number(hunk[1]);
      const count = hunk[2] === undefined ? 1 : Number(hunk[2]);
      const lines = added.get(file) ?? new Set();
      for (let n = start; n < start + count; n += 1) lines.add(n);
      added.set(file, lines);
    }
  }
  return added;
}

const REGEX_START = new Set(['', '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^']);

/**
 * Replace comments with spaces and the contents of string, template and regex
 * literals with spaces. Quote characters and newlines stay, so line numbers and
 * "the first argument is a string" checks still work on the result.
 * @param {string} source
 * @returns {string}
 */
export function blankCommentsAndStrings(source) {
  const out = [];
  const stack = []; // open template literals: the brace depth of each ${ ... }
  let i = 0;
  let lastSignificant = '';
  const blank = (ch) => (ch === '\n' ? '\n' : ' ');

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') {
        out.push(' ');
        i += 1;
      }
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      const stop = end === -1 ? source.length : end + 2;
      for (; i < stop; i += 1) out.push(blank(source[i]));
      continue;
    }
    if (ch === '"' || ch === "'") {
      out.push(ch);
      i += 1;
      while (i < source.length && source[i] !== ch && source[i] !== '\n') {
        if (source[i] === '\\') {
          out.push(' ');
          i += 1;
        }
        if (i < source.length) out.push(blank(source[i]));
        i += 1;
      }
      if (i < source.length) out.push(source[i]);
      i += 1;
      lastSignificant = ch;
      continue;
    }
    if (ch === '`' || (ch === '}' && stack.length > 0 && stack[stack.length - 1] === 0)) {
      // Start of a template, or the end of a ${ } that resumes one.
      if (ch === '}') stack.pop();
      out.push(ch);
      i += 1;
      let opened = false;
      while (i < source.length && source[i] !== '`') {
        if (source[i] === '\\') {
          out.push(' ');
          i += 1;
        } else if (source[i] === '$' && source[i + 1] === '{') {
          out.push('${');
          i += 2;
          stack.push(0);
          opened = true;
          break;
        }
        if (i < source.length) out.push(blank(source[i]));
        i += 1;
      }
      if (!opened) {
        if (i < source.length) out.push('`');
        i += 1;
      }
      lastSignificant = '`';
      continue;
    }
    if (ch === '/' && REGEX_START.has(lastSignificant)) {
      out.push('/');
      i += 1;
      let inClass = false;
      while (i < source.length && source[i] !== '\n') {
        const c = source[i];
        if (c === '\\') {
          out.push('  ');
          i += 2;
          continue;
        }
        if (c === '[') inClass = true;
        else if (c === ']') inClass = false;
        else if (c === '/' && !inClass) break;
        out.push(' ');
        i += 1;
      }
      if (i < source.length && source[i] === '/') {
        out.push('/');
        i += 1;
      }
      lastSignificant = '/';
      continue;
    }
    if (stack.length > 0) {
      if (ch === '{') stack[stack.length - 1] += 1;
      else if (ch === '}') stack[stack.length - 1] -= 1;
    }
    out.push(ch);
    if (!/\s/.test(ch)) lastSignificant = /[\w$)\]]/.test(ch) ? 'x' : ch;
    i += 1;
  }
  return out.join('');
}

// test(, test.only(, test.skip(, test.fixme(, test.fail(, test.describe(,
// test.describe.only|skip|fixme|serial|parallel(, with whitespace or newlines
// allowed around the dots, and a string or template literal as first argument.
// test.step(, test.use(, test.beforeEach(, test.describe.configure( and
// test.skip(condition) do not match.
const DEFINITION =
  /(?<![\w$.])test((?:\s*\.\s*(?:describe|only|skip|fixme|fail|serial|parallel))*)\s*\(\s*['"`]/g;

/**
 * Find Playwright test and describe definitions in a spec file.
 * The line is the one Playwright reports as the location: the line of `test`,
 * or of the last chained name (`.only`, `.serial`) when the chain spans lines.
 * @param {string} source
 * @returns {{ line: number, call: string }[]}
 */
export function findDefinitions(source) {
  const code = blankCommentsAndStrings(source);
  const lineStarts = [0];
  for (let i = 0; i < code.length; i += 1) if (code[i] === '\n') lineStarts.push(i + 1);
  const lineOf = (index) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= index) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  const found = [];
  for (const match of code.matchAll(DEFINITION)) {
    // Playwright reports the line of the last name in the chain, so for
    // `test.describe\n  .serial(` the location is the `.serial` line.
    const chain = match[1];
    const last = chain ? chain.slice(chain.lastIndexOf('.') + 1).trim() : '';
    const offset = last ? 'test'.length + chain.lastIndexOf(last) : 0;
    found.push({ line: lineOf(match.index + offset), call: `test${chain.replace(/\s+/g, '')}` });
  }
  return found;
}

/**
 * Selectors for the definitions a diff adds.
 * @param {{ diff: string, readFile: (path: string) => string }} input
 * @returns {string[]}
 */
export function selectorsFromDiff({ diff, readFile }) {
  const selectors = [];
  for (const [file, lines] of parseAddedLines(diff)) {
    for (const def of findDefinitions(readFile(file))) {
      if (lines.has(def.line)) selectors.push(`${file}:${def.line}`);
    }
  }
  return [...new Set(selectors)].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

/**
 * Run git and return the selectors for tests added between base and head.
 * @param {{ base: string, head: string, cwd?: string, pathspecs?: string[] }} options
 * @returns {string[]}
 */
export function selectNewTests({ base, head, cwd = process.cwd(), pathspecs = DEFAULT_PATHSPECS }) {
  const diff = git(
    ['diff', '--no-color', '--no-ext-diff', '--unified=0', '--find-renames', '--diff-filter=AMR', `${base}...${head}`, '--', ...pathspecs],
    cwd,
  );
  return selectorsFromDiff({ diff, readFile: (file) => git(['show', `${head}:${file}`], cwd) });
}

function main(argv) {
  const [base, head, ...pathspecs] = argv;
  if (!base || !head) {
    console.error('usage: node scripts/new-tests.mjs <base> <head> [pathspec...]');
    return 2;
  }
  const selectors = selectNewTests({ base, head, pathspecs: pathspecs.length ? pathspecs : DEFAULT_PATHSPECS });
  if (selectors.length) process.stdout.write(`${selectors.join('\n')}\n`);
  console.error(`${selectors.length} new test definition(s) between ${base} and ${head}`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
