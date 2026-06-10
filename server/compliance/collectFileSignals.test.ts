import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { collectFileSignals } from './collectFileSignals.ts';

// ---------------------------------------------------------------------------
// Fixture helpers
// ---------------------------------------------------------------------------

function writeFile(absPath: string, content: string): void {
  mkdirSync(absPath.replace(/\/[^/]+$/, ''), { recursive: true });
  writeFileSync(absPath, content, 'utf-8');
}

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

describe('collectFileSignals characterization', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'cfs-test-'));
  });

  afterEach(() => {
    // Restore any chmod-restricted files before cleanup so rmSync succeeds.
    try {
      chmodSync(join(root, 'src', 'lib', 'unreadable.ts'), 0o644);
    } catch {
      // file may not exist in this test case — that's fine
    }
    rmSync(root, { recursive: true, force: true });
  });

  // -------------------------------------------------------------------------
  // 1. scope='all' — source file inclusion / exclusion
  // -------------------------------------------------------------------------
  describe("scope='all'", () => {
    it('includes .ts and .tsx source files under src/', () => {
      writeFile(join(root, 'src', 'lib', 'utils.ts'), 'export const a = 1;');
      writeFile(join(root, 'src', 'components', 'Button.tsx'), 'export const B = () => null;');

      const { scannedFiles } = collectFileSignals(root);

      expect(scannedFiles.sort()).toEqual(
        ['src/lib/utils.ts', 'src/components/Button.tsx'].sort(),
      );
    });

    it('excludes directories named node_modules, dist, .git, coverage inside src/', () => {
      writeFile(join(root, 'src', 'app', 'App.ts'), 'good');
      writeFile(join(root, 'src', 'node_modules', 'lib', 'index.ts'), 'excluded-nm');
      writeFile(join(root, 'src', 'dist', 'bundle.ts'), 'excluded-dist');
      writeFile(join(root, 'src', '.git', 'HEAD.ts'), 'excluded-git');
      writeFile(join(root, 'src', 'coverage', 'report.ts'), 'excluded-cov');

      const { scannedFiles } = collectFileSignals(root);

      expect(scannedFiles).toEqual(['src/app/App.ts']);
    });

    it('excludes .test.ts and .spec.tsx files', () => {
      writeFile(join(root, 'src', 'lib', 'utils.ts'), 'src');
      writeFile(join(root, 'src', 'lib', 'utils.test.ts'), 'test');
      writeFile(join(root, 'src', 'lib', 'utils.spec.tsx'), 'spec');

      const { scannedFiles } = collectFileSignals(root);

      expect(scannedFiles).toEqual(['src/lib/utils.ts']);
    });

    it('excludes mock-prefixed files (mockSomething.ts, mockReport.ts)', () => {
      writeFile(join(root, 'src', 'lib', 'real.ts'), 'real');
      writeFile(join(root, 'src', 'lib', 'mockSomething.ts'), 'mock');
      writeFile(join(root, 'src', 'lib', 'mockReport.ts'), 'mock');

      const { scannedFiles } = collectFileSignals(root);

      expect(scannedFiles).toEqual(['src/lib/real.ts']);
    });

    it('excludes paths containing __fixtures__/', () => {
      writeFile(join(root, 'src', 'lib', 'real.ts'), 'real');
      writeFile(join(root, 'src', '__fixtures__', 'data.ts'), 'fixture');

      const { scannedFiles } = collectFileSignals(root);

      expect(scannedFiles).toEqual(['src/lib/real.ts']);
    });

    it('does not include non-.ts/.tsx files (.css, .md, .json)', () => {
      writeFile(join(root, 'src', 'styles', 'main.css'), '.app {}');
      writeFile(join(root, 'src', 'docs', 'notes.md'), '# notes');
      writeFile(join(root, 'src', 'config', 'data.json'), '{}');

      const { scannedFiles } = collectFileSignals(root);

      expect(scannedFiles).toEqual([]);
    });

    it('does not include files outside src/ (root-level .ts files are ignored)', () => {
      writeFile(join(root, 'server', 'index.ts'), 'outside');
      writeFile(join(root, 'src', 'app', 'main.ts'), 'inside');

      const { scannedFiles } = collectFileSignals(root);

      expect(scannedFiles).toEqual(['src/app/main.ts']);
    });
  });

  // -------------------------------------------------------------------------
  // 2. scope='governed'
  // -------------------------------------------------------------------------
  describe("scope='governed'", () => {
    it('returns only files under governed scan paths', () => {
      // governed: src/components/compliance (dir), src/app/CompliancePage.tsx, src/app/App.tsx
      writeFile(join(root, 'src', 'components', 'compliance', 'Gate.tsx'), 'gate');
      writeFile(join(root, 'src', 'app', 'CompliancePage.tsx'), 'page');
      writeFile(join(root, 'src', 'app', 'App.tsx'), 'app');
      // extra file that should NOT be picked up
      writeFile(join(root, 'src', 'lib', 'extra.ts'), 'extra');

      const { scannedFiles } = collectFileSignals(root, { scope: 'governed' });

      expect(scannedFiles.sort()).toEqual(
        [
          'src/components/compliance/Gate.tsx',
          'src/app/CompliancePage.tsx',
          'src/app/App.tsx',
        ].sort(),
      );
    });

    it('silently skips a missing governed path (no throw)', () => {
      // only CompliancePage.tsx exists; the compliance dir and App.tsx do not
      writeFile(join(root, 'src', 'app', 'CompliancePage.tsx'), 'page');

      expect(() => collectFileSignals(root, { scope: 'governed' })).not.toThrow();

      const { scannedFiles } = collectFileSignals(root, { scope: 'governed' });
      expect(scannedFiles).toEqual(['src/app/CompliancePage.tsx']);
    });

    it('does not include src/lib files in governed scope', () => {
      writeFile(join(root, 'src', 'lib', 'helper.ts'), 'helper');
      writeFile(join(root, 'src', 'app', 'App.tsx'), 'app');

      const { scannedFiles } = collectFileSignals(root, { scope: 'governed' });

      expect(scannedFiles).toEqual(['src/app/App.tsx']);
    });
  });

  // -------------------------------------------------------------------------
  // 3. combinedSource invariant (THE GUARD FOR SLICE 10)
  // -------------------------------------------------------------------------
  describe('combinedSource invariant', () => {
    it("combinedSource === fileSources.map(s => s.content).join('\\n') for scope='all'", () => {
      writeFile(join(root, 'src', 'a.ts'), 'const a = 1;');
      writeFile(join(root, 'src', 'b.tsx'), 'const b = 2;');

      const { combinedSource, fileSources } = collectFileSignals(root);

      expect(combinedSource).toBe(fileSources.map((s) => s.content).join('\n'));
    });

    it("combinedSource === fileSources.map(s => s.content).join('\\n') for scope='governed'", () => {
      writeFile(join(root, 'src', 'app', 'App.tsx'), 'export default App;');
      writeFile(join(root, 'src', 'app', 'CompliancePage.tsx'), 'export default CP;');

      const { combinedSource, fileSources } = collectFileSignals(root, { scope: 'governed' });

      expect(combinedSource).toBe(fileSources.map((s) => s.content).join('\n'));
    });

    it('invariant holds when src/ is empty (both strings are empty)', () => {
      mkdirSync(join(root, 'src'), { recursive: true });

      const { combinedSource, fileSources } = collectFileSignals(root);

      expect(fileSources).toEqual([]);
      expect(combinedSource).toBe('');
      expect(combinedSource).toBe(fileSources.map((s) => s.content).join('\n'));
    });
  });

  // -------------------------------------------------------------------------
  // 4. Optional-file domain signals
  // -------------------------------------------------------------------------
  describe('optional domain signals', () => {
    it('README.md present → readmeContent equals exact file text', () => {
      const text = '# My Project\nHello';
      writeFile(join(root, 'README.md'), text);

      const { readmeContent } = collectFileSignals(root);

      expect(readmeContent).toBe(text);
    });

    it('README.md absent → readmeContent is undefined', () => {
      const { readmeContent } = collectFileSignals(root);
      expect(readmeContent).toBeUndefined();
    });

    it('docs/vapor-compliance.md present → vaporComplianceDocExists === true', () => {
      writeFile(join(root, 'docs', 'vapor-compliance.md'), '# Vapor');

      const { vaporComplianceDocExists } = collectFileSignals(root);

      expect(vaporComplianceDocExists).toBe(true);
    });

    it('docs/vapor-compliance.md absent → vaporComplianceDocExists === false', () => {
      const { vaporComplianceDocExists } = collectFileSignals(root);
      expect(vaporComplianceDocExists).toBe(false);
    });

    it('tsconfig.app.json present → tsconfigText equals exact file text', () => {
      const text = '{"compilerOptions":{}}';
      writeFile(join(root, 'tsconfig.app.json'), text);

      const { tsconfigText } = collectFileSignals(root);

      expect(tsconfigText).toBe(text);
    });

    it('tsconfig.app.json absent → tsconfigText is undefined', () => {
      const { tsconfigText } = collectFileSignals(root);
      expect(tsconfigText).toBeUndefined();
    });

    it('package.json with scripts → scriptNames equals Object.keys order', () => {
      const pkg = { scripts: { build: 'tsc', test: 'vitest', lint: 'eslint .' } };
      writeFile(join(root, 'package.json'), JSON.stringify(pkg));

      const { scriptNames } = collectFileSignals(root);

      expect(scriptNames).toEqual(['build', 'test', 'lint']);
    });

    it('package.json absent → scriptNames is undefined', () => {
      const { scriptNames } = collectFileSignals(root);
      expect(scriptNames).toBeUndefined();
    });

    it('package.json malformed JSON → scriptNames is undefined', () => {
      writeFile(join(root, 'package.json'), '{ not valid json }');

      const { scriptNames } = collectFileSignals(root);

      expect(scriptNames).toBeUndefined();
    });

    it('package.json without scripts key → scriptNames is [] (empty array, not undefined)', () => {
      writeFile(join(root, 'package.json'), JSON.stringify({ name: 'myapp', version: '1.0.0' }));

      const { scriptNames } = collectFileSignals(root);

      // pkg.scripts ?? {} → Object.keys({}) === []
      expect(scriptNames).toEqual([]);
    });
  });

  // -------------------------------------------------------------------------
  // 5. Read-failure mask pin (PR5-deferred behavior)
  // -------------------------------------------------------------------------
  describe('read-failure mask', () => {
    it('unreadable .ts file → content is empty string, combinedSource invariant still holds', () => {
      const goodPath = join(root, 'src', 'lib', 'good.ts');
      const badPath = join(root, 'src', 'lib', 'unreadable.ts');

      writeFile(goodPath, 'export const ok = true;');
      writeFile(badPath, 'export const secret = 42;');

      // Make the file unreadable
      chmodSync(badPath, 0o000);

      const { combinedSource, fileSources, scannedFiles } = collectFileSignals(root);

      // Both files are discovered
      expect(scannedFiles.sort()).toEqual(
        ['src/lib/good.ts', 'src/lib/unreadable.ts'].sort(),
      );

      // The unreadable file's content is masked to ''
      const badSource = fileSources.find((s) => s.path === 'src/lib/unreadable.ts');
      expect(badSource).toBeDefined();
      expect(badSource!.content).toBe('');

      // combinedSource invariant still holds
      expect(combinedSource).toBe(fileSources.map((s) => s.content).join('\n'));

      // Restore permissions before afterEach cleanup
      chmodSync(badPath, 0o644);
    });
  });
});
