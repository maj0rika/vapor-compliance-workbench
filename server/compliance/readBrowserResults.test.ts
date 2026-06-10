import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readBrowserSmokeResult, type BrowserSmokeResult } from './readBrowserResults.ts';

const STALE_AFTER_MS = 60 * 60 * 1000; // 3_600_000 ms — mirrors source constant

const RESULT_SUBDIR = join('compliance-results', 'smoke');

const FIXTURE: BrowserSmokeResult = {
  generatedAt: '', // filled per test after clock is frozen
  url: 'http://localhost:6006',
  anyOverflow: false,
  testedBreakpoints: ['mobile', 'tablet', 'desktop'],
  viewports: [
    {
      name: 'mobile',
      width: 375,
      height: 667,
      docOverflow: 0,
      bodyOverflow: 0,
      consoleErrors: 0,
      passed: true,
    },
  ],
};

function makeResultDir(projectRoot: string): string {
  const dir = join(projectRoot, RESULT_SUBDIR);
  mkdirSync(dir, { recursive: true });
  return dir;
}

function writeResult(dir: string, content: string): void {
  writeFileSync(join(dir, 'result.json'), content, 'utf-8');
}

describe('readBrowserSmokeResult — characterization (PR1)', () => {
  let projectRoot: string;

  beforeEach(() => {
    projectRoot = mkdtempSync(join(tmpdir(), 'vapor-compliance-test-'));
  });

  afterEach(() => {
    vi.useRealTimers();
    rmSync(projectRoot, { recursive: true, force: true });
  });

  // Cases 1-2 rely on the bare catch → undefined mask in the source.
  // Pinning current behavior: any read/parse failure silently returns undefined.

  it('case 1: result.json absent → returns undefined', () => {
    makeResultDir(projectRoot);
    const result = readBrowserSmokeResult(projectRoot);
    expect(result).toBeUndefined();
  });

  it('case 2: file present but not valid JSON → returns undefined', () => {
    const dir = makeResultDir(projectRoot);
    writeResult(dir, 'not valid json {{{');
    const result = readBrowserSmokeResult(projectRoot);
    expect(result).toBeUndefined();
  });

  it('case 3: valid JSON but generatedAt not parseable (e.g. "not-a-date") → returns undefined', () => {
    const dir = makeResultDir(projectRoot);
    const payload: BrowserSmokeResult = { ...FIXTURE, generatedAt: 'not-a-date' };
    writeResult(dir, JSON.stringify(payload));
    const result = readBrowserSmokeResult(projectRoot);
    expect(result).toBeUndefined();
  });

  it('case 4: valid JSON, clearly stale (age = 2 hours) → returns undefined', () => {
    const now = 1_700_000_000_000;
    vi.useFakeTimers();
    vi.setSystemTime(now);

    const generatedAt = new Date(now - 2 * STALE_AFTER_MS).toISOString();
    const dir = makeResultDir(projectRoot);
    writeResult(dir, JSON.stringify({ ...FIXTURE, generatedAt }));

    const result = readBrowserSmokeResult(projectRoot);
    expect(result).toBeUndefined();
  });

  it('case 5: valid JSON, generatedAt fresh (age = 1 minute) → returns parsed result', () => {
    const now = 1_700_000_000_000;
    vi.useFakeTimers();
    vi.setSystemTime(now);

    const generatedAt = new Date(now - 60_000).toISOString();
    const payload: BrowserSmokeResult = { ...FIXTURE, generatedAt };
    const dir = makeResultDir(projectRoot);
    writeResult(dir, JSON.stringify(payload));

    const result = readBrowserSmokeResult(projectRoot);
    expect(result).toEqual(payload);
  });

  it('case 6: age exactly TTL + 1 ms (3_600_001) → returns undefined', () => {
    const now = 1_700_000_000_000;
    vi.useFakeTimers();
    vi.setSystemTime(now);

    const generatedAt = new Date(now - (STALE_AFTER_MS + 1)).toISOString();
    const dir = makeResultDir(projectRoot);
    writeResult(dir, JSON.stringify({ ...FIXTURE, generatedAt }));

    const result = readBrowserSmokeResult(projectRoot);
    expect(result).toBeUndefined();
  });

  it('case 7: age exactly TTL (3_600_000) — strict greater-than means NOT stale → returns result', () => {
    const now = 1_700_000_000_000;
    vi.useFakeTimers();
    vi.setSystemTime(now);

    const generatedAt = new Date(now - STALE_AFTER_MS).toISOString();
    const payload: BrowserSmokeResult = { ...FIXTURE, generatedAt };
    const dir = makeResultDir(projectRoot);
    writeResult(dir, JSON.stringify(payload));

    // age === STALE_AFTER_MS; source checks age > STALE_AFTER_MS (strict), so this is fresh.
    const result = readBrowserSmokeResult(projectRoot);
    expect(result).toEqual(payload);
  });
});
