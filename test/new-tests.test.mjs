// Unit tests for scripts/new-tests.mjs. Run with: node --test test/
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';

import { blankCommentsAndStrings, findDefinitions, parseAddedLines, selectNewTests } from '../scripts/new-tests.mjs';

const BASE_SPEC = `import { expect, test } from '@playwright/test';

test.describe('cart', () => {
  test('adds an item', async ({ page }) => {
    await page.goto('/');
    expect(1).toBe(1);
  });

  test('removes an item', async ({ page }) => {
    await page.goto('/');
  });
});
`;

describe('parseAddedLines', () => {
  test('reads start and count from hunk headers, including blank added lines', () => {
    const diff = [
      'diff --git a/tests/e2e/a.spec.ts b/tests/e2e/a.spec.ts',
      '--- a/tests/e2e/a.spec.ts',
      '+++ b/tests/e2e/a.spec.ts',
      '@@ -3,0 +4,3 @@ test.describe',
      "+  test('x', async () => {",
      '+',
      '+  });',
      '@@ -9 +12 @@',
      "+  test('y', async () => {});",
    ].join('\n');
    assert.deepEqual([...parseAddedLines(diff).get('tests/e2e/a.spec.ts')], [4, 5, 6, 12]);
  });

  test('a hunk with +N,0 adds nothing and a deleted file is ignored', () => {
    const diff = [
      '--- a/tests/e2e/a.spec.ts',
      '+++ b/tests/e2e/a.spec.ts',
      '@@ -4,2 +3,0 @@',
      '--- a/tests/e2e/gone.spec.ts',
      '+++ /dev/null',
      '@@ -1,3 +0,0 @@',
    ].join('\n');
    const added = parseAddedLines(diff);
    assert.deepEqual([...(added.get('tests/e2e/a.spec.ts') ?? [])], []);
    assert.equal(added.has('/dev/null'), false);
    assert.equal(added.has('tests/e2e/gone.spec.ts'), false);
  });
});

describe('findDefinitions', () => {
  const lines = (src) => findDefinitions(src).map((d) => `${d.line}:${d.call}`);

  test('finds test and describe calls with their line', () => {
    assert.deepEqual(lines(BASE_SPEC), ['3:test.describe', '4:test', '9:test']);
  });

  test('finds the only, skip, fixme, fail, serial and parallel variants', () => {
    const src = [
      "test.only('a', async () => {});",
      "test.skip('b', async () => {});",
      "test.fixme('c', async () => {});",
      "test.fail('d', async () => {});",
      "test.describe.only('e', () => {});",
      "test.describe.skip('f', () => {});",
      "test.describe.fixme('g', () => {});",
      "test.describe.serial('h', () => {});",
      "test.describe.parallel('i', () => {});",
      'test(`template title`, async () => {});',
      'test("double quotes", async () => {});',
    ].join('\n');
    assert.deepEqual(lines(src), [
      '1:test.only',
      '2:test.skip',
      '3:test.fixme',
      '4:test.fail',
      '5:test.describe.only',
      '6:test.describe.skip',
      '7:test.describe.fixme',
      '8:test.describe.serial',
      '9:test.describe.parallel',
      '10:test',
      '11:test',
    ]);
  });

  test('ignores hooks, steps, config, conditional skips and look-alikes', () => {
    const src = [
      'test.beforeEach(async ({ page }) => {});',
      "test.use({ locale: 'en' });",
      "test.describe.configure({ mode: 'serial' });",
      "test.skip(browserName === 'webkit', 'not supported');",
      'test.skip();',
      "await test.step('open', async () => {});",
      "attest('x');",
      "mytest('x', () => {});",
      "obj.test('x', () => {});",
    ].join('\n');
    assert.deepEqual(lines(src), []);
  });

  test('ignores test( inside line and block comments', () => {
    const src = [
      "// test('commented out', async () => {});",
      '/* test.describe(\'old\', () => {',
      "   test('also old', async () => {}); */",
      "const x = 1; // test('trailing comment')",
    ].join('\n');
    assert.deepEqual(lines(src), []);
  });

  test('ignores test( inside strings, templates and regex literals', () => {
    const src = [
      "const a = \"test('in a string')\";",
      "const b = `test('in a template') ${'test(\"nested\")'}`;",
      "const c = /test\\('in a regex'/;",
      "test('real one', async () => {});",
    ].join('\n');
    assert.deepEqual(lines(src), ['4:test']);
  });

  test('finds a definition split over several lines', () => {
    const src = [
      'test(',
      "  'a title on its own line',",
      '  async ({ page }) => {',
      '    await page.goto(`/${1}`);',
      '  },',
      ');',
      'test.describe',
      "  .only('chained over lines', () => {});",
    ].join('\n');
    assert.deepEqual(lines(src), ['1:test', '8:test.describe.only']);
  });

  test('keeps line numbers stable after blanking', () => {
    const src = "/* a\nb */\nconst s = 'x';\n// c\ntest('t', () => {});\n";
    assert.equal(blankCommentsAndStrings(src).split('\n').length, src.split('\n').length);
    assert.deepEqual(lines(src), ['5:test']);
  });
});

describe('selectNewTests against a real git history', () => {
  const root = mkdtempSync(join(tmpdir(), 'new-tests-'));
  after(() => rmSync(root, { recursive: true, force: true }));
  let n = 0;

  // Each case gets its own repository: main holds BASE_SPEC, branch "pr" gets the change.
  function repoWith(change, { files = { 'tests/e2e/cart.spec.ts': BASE_SPEC } } = {}) {
    n += 1;
    const dir = join(root, `repo-${n}`);
    mkdirSync(dir);
    const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
    const write = (path, text) => {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    };
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    for (const [path, text] of Object.entries(files)) write(path, text);
    git('add', '-A');
    git('commit', '-q', '-m', 'base');
    git('checkout', '-q', '-b', 'pr');
    change({ dir, git, write });
    git('add', '-A');
    git('commit', '-q', '--allow-empty', '-m', 'change');
    return { dir, git, select: () => selectNewTests({ base: 'main', head: 'pr', cwd: dir }) };
  }

  const insertAfterLine = (text, lineNumber, insert) => {
    const lines = text.split('\n');
    lines.splice(lineNumber, 0, ...insert);
    return lines.join('\n');
  };

  test('an added test is selected', () => {
    const { select } = repoWith(({ write }) =>
      write(
        'tests/e2e/cart.spec.ts',
        insertAfterLine(BASE_SPEC, 11, ['', "  test('empties the cart', async ({ page }) => {", "    await page.goto('/');", '  });']),
      ),
    );
    assert.deepEqual(select(), ['tests/e2e/cart.spec.ts:13']);
  });

  test('an added describe is selected together with its tests', () => {
    const { select } = repoWith(({ write }) =>
      write(
        'tests/e2e/cart.spec.ts',
        `${BASE_SPEC}\ntest.describe('checkout', () => {\n  test('pays', async () => {});\n  test('shows receipt', async () => {});\n});\n`,
      ),
    );
    assert.deepEqual(select(), ['tests/e2e/cart.spec.ts:14', 'tests/e2e/cart.spec.ts:15', 'tests/e2e/cart.spec.ts:16']);
  });

  test('a new spec file has all its definitions selected', () => {
    const { select } = repoWith(({ write }) =>
      write('tests/e2e/nested/search.spec.ts', "import { test } from '@playwright/test';\n\ntest('finds', async () => {});\n"),
    );
    assert.deepEqual(select(), ['tests/e2e/nested/search.spec.ts:3']);
  });

  test('test.only, test.skip and test.describe.serial variants are selected', () => {
    const { select } = repoWith(({ write }) =>
      write(
        'tests/e2e/cart.spec.ts',
        `${BASE_SPEC}test.only('o', async () => {});\ntest.skip('s', async () => {});\ntest.describe.serial('ser', () => {});\n`,
      ),
    );
    assert.deepEqual(select(), ['tests/e2e/cart.spec.ts:13', 'tests/e2e/cart.spec.ts:14', 'tests/e2e/cart.spec.ts:15']);
  });

  test('a modified line inside an existing test is not selected', () => {
    const { select } = repoWith(({ write }) =>
      write('tests/e2e/cart.spec.ts', BASE_SPEC.replace('expect(1).toBe(1);', 'expect(2).toBe(2);\n    expect(3).toBe(3);')),
    );
    assert.deepEqual(select(), []);
  });

  test('an added comment containing test( is not selected', () => {
    const { select } = repoWith(({ write }) =>
      write('tests/e2e/cart.spec.ts', insertAfterLine(BASE_SPEC, 4, ["    // test('this is only a note', () => {})"])),
    );
    assert.deepEqual(select(), []);
  });

  test('an added test.step, hook or conditional skip is not selected', () => {
    const { select } = repoWith(({ write }) =>
      write(
        'tests/e2e/cart.spec.ts',
        insertAfterLine(BASE_SPEC, 4, ["    test.skip(process.env.CI === undefined, 'needs CI');", "    await test.step('open', async () => {});"]),
      ),
    );
    assert.deepEqual(select(), []);
  });

  test('a multi-line definition is selected at the line of test(', () => {
    const { select } = repoWith(({ write }) =>
      write(
        'tests/e2e/cart.spec.ts',
        insertAfterLine(BASE_SPEC, 11, ['', '  test(', "    'a long title on its own line',", '    async ({ page }) => {', "      await page.goto('/');", '    },', '  );']),
      ),
    );
    assert.deepEqual(select(), ['tests/e2e/cart.spec.ts:13']);
  });

  test('a deleted test selects nothing', () => {
    const { select } = repoWith(({ write }) =>
      write('tests/e2e/cart.spec.ts', BASE_SPEC.replace("\n  test('removes an item', async ({ page }) => {\n    await page.goto('/');\n  });\n", '\n')),
    );
    assert.deepEqual(select(), []);
  });

  test('a deleted spec file selects nothing', () => {
    const { select } = repoWith(({ dir }) => unlinkSync(join(dir, 'tests/e2e/cart.spec.ts')));
    assert.deepEqual(select(), []);
  });

  test('a renamed file with no other change selects nothing', () => {
    const { select } = repoWith(({ git }) => git('mv', 'tests/e2e/cart.spec.ts', 'tests/e2e/basket.spec.ts'));
    assert.deepEqual(select(), []);
  });

  test('a renamed file with an added test selects it under the new path', () => {
    const { select } = repoWith(({ git, write }) => {
      git('mv', 'tests/e2e/cart.spec.ts', 'tests/e2e/basket.spec.ts');
      write('tests/e2e/basket.spec.ts', `${BASE_SPEC}test('new in renamed file', async () => {});\n`);
    });
    assert.deepEqual(select(), ['tests/e2e/basket.spec.ts:13']);
  });

  test('a renamed test title counts as new (the definition line changed)', () => {
    const { select } = repoWith(({ write }) => write('tests/e2e/cart.spec.ts', BASE_SPEC.replace("'removes an item'", "'removes one item'")));
    assert.deepEqual(select(), ['tests/e2e/cart.spec.ts:9']);
  });

  test('tests added to main after the branch point are not selected (three-dot diff)', () => {
    const { git, dir, select } = repoWith(({ write }) =>
      write('tests/e2e/cart.spec.ts', `${BASE_SPEC}test('on the branch', async () => {});\n`),
    );
    git('checkout', '-q', 'main');
    writeFileSync(join(dir, 'tests/e2e/other.spec.ts'), "import { test } from '@playwright/test';\ntest('landed on main', async () => {});\n");
    git('add', '-A');
    git('commit', '-q', '-m', 'main moves on');
    git('checkout', '-q', 'pr');
    assert.deepEqual(select(), ['tests/e2e/cart.spec.ts:13']);
  });

  test('spec files directly in tests/e2e and in subfolders are both read', () => {
    const { select } = repoWith(({ write }) => {
      write('tests/e2e/top.spec.ts', "test('top', async () => {});\n");
      write('tests/e2e/a/b/deep.test.ts', "test('deep', async () => {});\n");
    });
    assert.deepEqual(select(), ['tests/e2e/a/b/deep.test.ts:1', 'tests/e2e/top.spec.ts:1']);
  });

  test('files outside the pathspecs are ignored', () => {
    const { select } = repoWith(({ write }) => write('src/helpers.spec.ts', "test('not under tests/e2e', () => {});\n"));
    assert.deepEqual(select(), []);
  });

  test('no change gives an empty list', () => {
    const { select } = repoWith(() => {});
    assert.deepEqual(select(), []);
  });
});
