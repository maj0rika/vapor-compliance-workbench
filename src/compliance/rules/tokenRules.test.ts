import { describe, expect, it } from 'vitest';
import { checkTokens } from './tokenRules.ts';

function src(content: string) {
  return { fileSources: [{ path: 'test.tsx', content }] };
}

describe('checkTokens', () => {
  it('raw hex color #ff0000 → FAIL + location', () => {
    const result = checkTokens(src('const x = "#ff0000";'));
    expect(result.status).toBe('FAIL');
    expect(result.evidence[0].location).toBe('test.tsx:1');
    expect(result.evidence[0].message).toContain('#ff0000');
  });

  it('raw hex shorthand #abc → FAIL', () => {
    const result = checkTokens(src('color: "#abc"'));
    expect(result.status).toBe('FAIL');
  });

  it('rgb() function → FAIL + location', () => {
    const result = checkTokens(src('background: rgb(255, 0, 0);'));
    expect(result.status).toBe('FAIL');
    expect(result.evidence.some((e) => e.message.includes('CSS color function'))).toBe(true);
  });

  it('hsl() function → FAIL', () => {
    const result = checkTokens(src('color: hsl(120, 100%, 50%);'));
    expect(result.status).toBe('FAIL');
  });

  it('oklch() function → FAIL', () => {
    const result = checkTokens(src('fill: oklch(70% 0.15 220);'));
    expect(result.status).toBe('FAIL');
  });

  it('Tailwind arbitrary spacing p-[16px] → WARN', () => {
    const result = checkTokens(src('<Box className="p-[16px]" />'));
    expect(result.status).toBe('WARN');
    expect(result.evidence.some((e) => e.message.includes('spacing'))).toBe(true);
  });

  it('Tailwind arbitrary spacing mt-[8px] → WARN', () => {
    const result = checkTokens(src('<div className="mt-[8px] mb-[4px]" />'));
    expect(result.status).toBe('WARN');
  });

  it('inline style padding: "16px" → WARN', () => {
    const result = checkTokens(src("style={{ padding: '16px' }}"));
    expect(result.status).toBe('WARN');
  });

  it('clean source with no raw values → PASS', () => {
    const result = checkTokens(src(`import { Button } from '@vapor-ui/core'; <Button className="p-v-4 bg-v-primary" />`));
    expect(result.status).toBe('PASS');
    expect(result.evidence.some((e) => e.message.includes('No raw color'))).toBe(true);
  });

  it('hex color takes priority over spacing → FAIL (not WARN)', () => {
    const result = checkTokens(src('color: "#ff0000"; padding: "16px";'));
    expect(result.status).toBe('FAIL');
  });
});

describe('checkTokens — lineOf / snippetAt / regex edge cases (Slice 11 safety net)', () => {
  // Case 1: hex match on line 3 — pins newline counting in lineOf
  it('multi-line content: hex on line 3 → evidence[0].location === "test.tsx:3"', () => {
    const content = "const a = 1;\nconst b = 2;\nconst c = '#ff0000';\n";
    const result = checkTokens({ fileSources: [{ path: 'test.tsx', content }] });
    expect(result.status).toBe('FAIL');
    expect(result.evidence[0].location).toBe('test.tsx:3');
  });

  // Case 2: snippet truncation — line > 60 chars → message ends with '…'
  // trimmed line is 71 chars → slice(0,60) + '…'
  it('long line with hex violation → evidence[0].message ends with "…"', () => {
    const content = 'const someVeryLongVariableNameHere = { color: "#ff0000", bg: "white" };';
    const result = checkTokens({ fileSources: [{ path: 'test.tsx', content }] });
    expect(result.status).toBe('FAIL');
    expect(result.evidence[0].message.endsWith('…')).toBe(true);
  });

  // Case 3: last line with NO trailing newline — lineEnd === -1 branch
  it('hex on last line without trailing newline → correct location and snippet', () => {
    const content = 'const x = 1;\nconst c = "#abc"';
    const result = checkTokens({ fileSources: [{ path: 'test.tsx', content }] });
    expect(result.status).toBe('FAIL');
    expect(result.evidence[0].location).toBe('test.tsx:2');
    expect(result.evidence[0].message).toContain('const c = "#abc"');
  });

  // Case 4: CSS color() function — matches CSS_COLOR_FN_RE
  it('color(display-p3 ...) → FAIL, message contains "Raw CSS color function"', () => {
    const content = 'fill: color(display-p3 1 0 0);';
    const result = checkTokens({ fileSources: [{ path: 'test.tsx', content }] });
    expect(result.status).toBe('FAIL');
    expect(result.evidence.some((e) => e.message.includes('Raw CSS color function'))).toBe(true);
  });

  // Case 5: INLINE_PX_SPACING_RE with rem units — must not contain any color patterns
  it('inline style with rem spacing → WARN, message contains "Hard-coded inline spacing"', () => {
    const content = "style={{ padding: '1rem' }}";
    const result = checkTokens({ fileSources: [{ path: 'test.tsx', content }] });
    expect(result.status).toBe('WARN');
    expect(result.evidence.some((e) => e.message.includes('Hard-coded inline spacing'))).toBe(true);
  });

  // Case 6: violation only in the second fileSource — pins per-file path attribution
  it('multiple fileSources: violation in second file only → evidence[0].location starts with second path', () => {
    const result = checkTokens({
      fileSources: [
        { path: 'clean.tsx', content: 'import React from "react";' },
        { path: 'dirty.tsx', content: 'const x = "#cc0000";' },
      ],
    });
    expect(result.status).toBe('FAIL');
    expect(result.evidence[0].location?.startsWith('dirty.tsx')).toBe(true);
  });

  // Case 7: Tailwind arbitrary spacing with rem unit
  it('gap-[12rem] → WARN, message contains "Arbitrary Tailwind spacing"', () => {
    const content = '<div className="gap-[12rem]" />';
    const result = checkTokens({ fileSources: [{ path: 'test.tsx', content }] });
    expect(result.status).toBe('WARN');
    expect(result.evidence.some((e) => e.message.includes('Arbitrary Tailwind spacing'))).toBe(true);
  });
});
