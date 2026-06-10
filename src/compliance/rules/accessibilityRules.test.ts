import { describe, expect, it } from 'vitest';
import { checkAccessibility } from './accessibilityRules';

describe('checkAccessibility', () => {
  it('no args → WARN, evidence mentions skipped, fixGuide mentions jsx-a11y', () => {
    const gate = checkAccessibility();
    expect(gate.gateId).toBe('accessibility');
    expect(gate.name).toBe('Accessibility (ESLint jsx-a11y)');
    expect(gate.status).toBe('WARN');
    expect(gate.evidence[0].message).toContain('skipped');
    expect(gate.fixGuide[0].title).toContain('jsx-a11y');
  });

  it('empty eslintMessages → PASS, no violations message, empty fixGuide', () => {
    const gate = checkAccessibility({ eslintMessages: [] });
    expect(gate.status).toBe('PASS');
    expect(gate.evidence[0].message).toBe('No jsx-a11y violations found.');
    expect(gate.fixGuide).toEqual([]);
  });

  it('only non-jsx-a11y messages → PASS (filtered out)', () => {
    const gate = checkAccessibility({
      eslintMessages: [
        { ruleId: 'react/no-unused-vars', severity: 2, message: 'unused', line: 1, column: 1 },
      ],
    });
    expect(gate.status).toBe('PASS');
  });

  it('ruleId=null message → PASS (null coalesces to false, filtered)', () => {
    const gate = checkAccessibility({
      eslintMessages: [
        { ruleId: null, severity: 2, message: 'some error', line: 1, column: 1 },
      ],
    });
    expect(gate.status).toBe('PASS');
  });

  it('severity=1 jsx-a11y without filePath → WARN, [WARN] prefix, no location', () => {
    const gate = checkAccessibility({
      eslintMessages: [
        { ruleId: 'jsx-a11y/alt-text', severity: 1, message: 'Missing alt', line: 5, column: 3 },
      ],
    });
    expect(gate.status).toBe('WARN');
    expect(gate.evidence[0].message).toMatch(/^\[WARN\]/);
    expect(gate.evidence[0].location).toBeUndefined();
    expect(gate.fixGuide[0].detail).toContain('1 accessibility warning(s)');
  });

  it('severity=1 jsx-a11y WITH filePath → location includes file:line:col', () => {
    const gate = checkAccessibility({
      eslintMessages: [
        {
          ruleId: 'jsx-a11y/alt-text',
          severity: 1,
          message: 'Missing alt',
          line: 10,
          column: 5,
          filePath: 'src/Foo.tsx',
        },
      ],
    });
    expect(gate.evidence[0].location).toBe('src/Foo.tsx:10:5');
  });

  it('severity=2 jsx-a11y → FAIL, [ERROR] prefix, fixGuide title is Fix jsx-a11y errors', () => {
    const gate = checkAccessibility({
      eslintMessages: [
        {
          ruleId: 'jsx-a11y/no-autofocus',
          severity: 2,
          message: 'No autofocus',
          line: 3,
          column: 2,
        },
      ],
    });
    expect(gate.status).toBe('FAIL');
    expect(gate.evidence[0].message).toMatch(/^\[ERROR\]/);
    expect(gate.fixGuide[0].title).toBe('Fix jsx-a11y errors');
  });

  it('mixed severity=2 + severity=1 → FAIL, errors listed first, fixGuide errors entry first', () => {
    const gate = checkAccessibility({
      eslintMessages: [
        { ruleId: 'jsx-a11y/no-autofocus', severity: 2, message: 'error msg', line: 1, column: 1 },
        { ruleId: 'jsx-a11y/alt-text', severity: 1, message: 'warn msg', line: 2, column: 1 },
      ],
    });
    expect(gate.status).toBe('FAIL');
    expect(gate.evidence[0].message).toMatch(/^\[ERROR\]/);
    expect(gate.evidence[1].message).toMatch(/^\[WARN\]/);
    expect(gate.fixGuide[0].title).toBe('Fix jsx-a11y errors');
    expect(gate.fixGuide[1].title).toBe('Address jsx-a11y warnings');
  });

  it('3 severity=2 messages → fixGuide[0].detail contains "3"', () => {
    const gate = checkAccessibility({
      eslintMessages: [
        { ruleId: 'jsx-a11y/no-autofocus', severity: 2, message: 'e1', line: 1, column: 1 },
        { ruleId: 'jsx-a11y/alt-text', severity: 2, message: 'e2', line: 2, column: 1 },
        { ruleId: 'jsx-a11y/label-has-associated-control', severity: 2, message: 'e3', line: 3, column: 1 },
      ],
    });
    expect(gate.fixGuide[0].detail).toContain('3');
  });
});
