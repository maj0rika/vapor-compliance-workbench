// Placement: server/**/*.test.{ts,tsx} is the only vitest project that runs under Node.
// A root-level test file is never included by either vitest project (browser: src/**,
// server: server/**), so this characterization test lives here intentionally.

import { describe, it, expect, beforeAll } from 'vitest';
import { ESLint } from 'eslint';
import { join } from 'path';

// vitest runs with cwd at the repo root (where vitest.config.ts lives).
const ROOT = process.cwd();

/** Return no-restricted-imports error count for a virtual file + import specifier. */
async function lint(
  eslint: ESLint,
  virtualPath: string,
  specifier: string,
): Promise<number> {
  const code = `import foo from '${specifier}';\n`;
  const results = await eslint.lintText(code, {
    filePath: join(ROOT, virtualPath),
  });
  const messages = results[0]?.messages ?? [];
  return messages.filter((m) => m.ruleId === 'no-restricted-imports').length;
}

// ─────────────────────────────────────────────────────────────────────────────
// (A) Vapor-consumer boundary
// ─────────────────────────────────────────────────────────────────────────────
describe('(A) Vapor-consumer boundary', () => {
  let eslint: ESLint;

  beforeAll(() => {
    eslint = new ESLint({ cwd: ROOT });
  });

  it('src/lib/x.ts importing @vapor-ui/core → ERROR', async () => {
    expect(await lint(eslint, 'src/lib/x.ts', '@vapor-ui/core')).toBeGreaterThan(0);
  });

  it('src/components/prompt/x.tsx importing @vapor-ui/core → CLEAN', async () => {
    expect(await lint(eslint, 'src/components/prompt/x.tsx', '@vapor-ui/core')).toBe(0);
  });

  it('src/main.tsx importing @vapor-ui/core → CLEAN', async () => {
    expect(await lint(eslint, 'src/main.tsx', '@vapor-ui/core')).toBe(0);
  });

  it('src/components/chat/x.tsx importing @vapor-ui/core → CLEAN (vapor off, agent rule only)', async () => {
    expect(await lint(eslint, 'src/components/chat/x.tsx', '@vapor-ui/core')).toBe(0);
  });

  it('src/app/x.tsx importing @vapor-ui/core → ERROR', async () => {
    expect(await lint(eslint, 'src/app/x.tsx', '@vapor-ui/core')).toBeGreaterThan(0);
  });

  it('src/compliance/x.ts importing @vapor-ui/core → CLEAN (compliance block replaces vapor block)', async () => {
    // Block 5 (compliance) overwrites block 1 (vapor) in flat-config cascade.
    // @vapor-ui/core is NOT in block 5's pattern list, so it is CLEAN here.
    expect(await lint(eslint, 'src/compliance/x.ts', '@vapor-ui/core')).toBe(0);
  });

  it('src/app/CompliancePage.tsx importing @vapor-ui/core → CLEAN (compliance block replaces app-block vapor ban)', async () => {
    // CompliancePage.tsx is explicitly listed in the compliance block, whose
    // no-restricted-imports entry replaces the earlier app-block ban for this file.
    expect(await lint(eslint, 'src/app/CompliancePage.tsx', '@vapor-ui/core')).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// (B) Agent-internal barrel boundary
// ─────────────────────────────────────────────────────────────────────────────
describe('(B) Agent-internal barrel boundary', () => {
  let eslint: ESLint;

  beforeAll(() => {
    eslint = new ESLint({ cwd: ROOT });
  });

  it('src/components/chat/x.tsx deep-importing ../../agent/foo → ERROR', async () => {
    expect(await lint(eslint, 'src/components/chat/x.tsx', '../../agent/foo')).toBeGreaterThan(0);
  });

  it('src/components/chat/x.tsx barrel-importing ../agent (no trailing segment) → CLEAN', async () => {
    expect(await lint(eslint, 'src/components/chat/x.tsx', '../agent')).toBe(0);
  });

  it('src/app/x.tsx deep-importing ../agent/foo → ERROR', async () => {
    expect(await lint(eslint, 'src/app/x.tsx', '../agent/foo')).toBeGreaterThan(0);
  });

  it('src/app/x.tsx barrel-importing ../agent → CLEAN', async () => {
    expect(await lint(eslint, 'src/app/x.tsx', '../agent')).toBe(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// (C) Compliance must-not-import-legacy boundary
// ─────────────────────────────────────────────────────────────────────────────
describe('(C) Compliance must-not-import-legacy boundary', () => {
  let eslint: ESLint;

  beforeAll(() => {
    eslint = new ESLint({ cwd: ROOT });
  });

  it('src/compliance/x.ts importing ../agent/foo → ERROR', async () => {
    expect(await lint(eslint, 'src/compliance/x.ts', '../agent/foo')).toBeGreaterThan(0);
  });

  it('src/compliance/x.ts importing ../components/chat/foo → ERROR', async () => {
    expect(await lint(eslint, 'src/compliance/x.ts', '../components/chat/foo')).toBeGreaterThan(0);
  });

  it('src/compliance/x.ts importing ../components/prompt/foo → ERROR', async () => {
    expect(await lint(eslint, 'src/compliance/x.ts', '../components/prompt/foo')).toBeGreaterThan(0);
  });

  it('src/compliance/x.ts importing server/deepseek/foo → ERROR', async () => {
    expect(await lint(eslint, 'src/compliance/x.ts', 'server/deepseek/foo')).toBeGreaterThan(0);
  });

  it('src/compliance/x.ts importing server/preview/foo → ERROR', async () => {
    expect(await lint(eslint, 'src/compliance/x.ts', 'server/preview/foo')).toBeGreaterThan(0);
  });

  it('src/app/CompliancePage.tsx importing ../agent/subfolder/foo → ERROR', async () => {
    expect(await lint(eslint, 'src/app/CompliancePage.tsx', '../agent/subfolder/foo')).toBeGreaterThan(0);
  });

  it('src/components/compliance/x.tsx importing ../components/chat/foo → ERROR', async () => {
    expect(await lint(eslint, 'src/components/compliance/x.tsx', '../components/chat/foo')).toBeGreaterThan(0);
  });
});
