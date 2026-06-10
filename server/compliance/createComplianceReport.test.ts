import { describe, expect, it } from 'vitest';
import { createComplianceReport } from './createComplianceReport.ts';
import { aggregateGates } from '../../src/compliance/report.ts';
import type { FileSignals } from './types.ts';
import type { Gate } from '../../src/compliance/types.ts';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const gate = (report: ReturnType<typeof createComplianceReport>, id: string) => {
  const g = report.gates.find((g) => g.gateId === id);
  expect(g, `gate "${id}" not found`).toBeDefined();
  return g!;
};

/** Minimal FileSignals — empty sources, no optional fields */
const minimalSignals: FileSignals = {
  combinedSource: '',
  fileSources: [],
  scannedFiles: [],
  readmeContent: undefined,
  vaporComplianceDocExists: false,
  tsconfigText: undefined,
  scriptNames: undefined,
};

// ---------------------------------------------------------------------------
// Case 1 — minimal signals, no ReportInputs
// ---------------------------------------------------------------------------
describe('Case 1: minimal signals + no inputs', () => {
  const report = createComplianceReport(minimalSignals);

  it('returns exactly 7 gates', () => {
    expect(report.gates).toHaveLength(7);
  });

  it('layout-overflow is WARN (skipped — no browser smoke)', () => {
    expect(gate(report, 'layout-overflow').status).toBe('WARN');
  });

  it('responsive-design is WARN (skipped — no browser smoke)', () => {
    expect(gate(report, 'responsive-design').status).toBe('WARN');
  });

  it('accessibility is WARN (skipped — no eslintMessages)', () => {
    expect(gate(report, 'accessibility').status).toBe('WARN');
  });

  it('code-quality is WARN (all inputs undefined)', () => {
    expect(gate(report, 'code-quality').status).toBe('WARN');
  });

  it('design-tokens is PASS (no fileSources → no violations)', () => {
    expect(gate(report, 'design-tokens').status).toBe('PASS');
  });

  it('documentation is FAIL (no readme, no compliance doc)', () => {
    expect(gate(report, 'documentation').status).toBe('FAIL');
  });

  it('vapor-components is FAIL (no vapor imports)', () => {
    expect(gate(report, 'vapor-components').status).toBe('FAIL');
  });

  it('overallStatus is FAIL (at least one gate FAILs)', () => {
    // DISCREPANCY: roadmap guessed 'WARN'; actual is 'FAIL' because
    // documentation and vapor-components both FAIL.
    expect(report.overallStatus).toBe('FAIL');
  });

  it('overallScore is 43 (3/7 points, WARN=0.5, FAIL=0, PASS=1)', () => {
    // accessibility(WARN=0.5) + code-quality(WARN=0.5) + design-tokens(PASS=1)
    // + documentation(FAIL=0) + layout-overflow(WARN=0.5)
    // + responsive-design(WARN=0.5) + vapor-components(FAIL=0) = 3.0/7 → 43
    expect(report.overallScore).toBe(43);
  });
});

// ---------------------------------------------------------------------------
// Case 2 — minimal signals + browserSmoke (no overflow, 2 breakpoints)
// ---------------------------------------------------------------------------
describe('Case 2: minimal signals + browserSmoke', () => {
  const report = createComplianceReport(minimalSignals, {
    browserSmoke: {
      generatedAt: new Date().toISOString(),
      url: 'http://localhost:5173',
      anyOverflow: false,
      testedBreakpoints: ['mobile', 'desktop'],
      viewports: [],
    },
  });

  it('layout-overflow is PASS', () => {
    expect(gate(report, 'layout-overflow').status).toBe('PASS');
  });

  it('responsive-design is PASS', () => {
    expect(gate(report, 'responsive-design').status).toBe('PASS');
  });

  it('accessibility is still WARN (no eslintMessages)', () => {
    expect(gate(report, 'accessibility').status).toBe('WARN');
  });

  it('overallStatus is FAIL (documentation+vapor-components still FAIL)', () => {
    expect(report.overallStatus).toBe('FAIL');
  });

  it('overallScore is 57 (4/7 points)', () => {
    // accessibility(0.5)+code-quality(0.5)+design-tokens(1)+documentation(0)
    // +layout-overflow(1)+responsive-design(1)+vapor-components(0) = 4/7 → 57
    expect(report.overallScore).toBe(57);
  });
});

// ---------------------------------------------------------------------------
// Case 3 — minimal signals + eslintMessages: []
// ---------------------------------------------------------------------------
describe('Case 3: minimal signals + eslintMessages=[]', () => {
  const report = createComplianceReport(minimalSignals, { eslintMessages: [] });

  it('accessibility is PASS (no violations)', () => {
    expect(gate(report, 'accessibility').status).toBe('PASS');
  });

  it('layout-overflow is still WARN', () => {
    expect(gate(report, 'layout-overflow').status).toBe('WARN');
  });

  it('responsive-design is still WARN', () => {
    expect(gate(report, 'responsive-design').status).toBe('WARN');
  });

  it('overallScore is 50 (3.5/7 points)', () => {
    // accessibility(1)+code-quality(0.5)+design-tokens(1)+documentation(0)
    // +layout-overflow(0.5)+responsive-design(0.5)+vapor-components(0) = 3.5/7 → 50
    expect(report.overallScore).toBe(50);
  });
});

// ---------------------------------------------------------------------------
// Case 4 — signals where documentation=PASS + vapor-components=PASS,
//           so one jsx-a11y severity-2 violation is the ONLY gate that can
//           produce FAIL and thus the sole cause of overallStatus=FAIL.
// ---------------------------------------------------------------------------

/** Signals that satisfy documentation and vapor-components so they both PASS */
const passingDocAndVaporSignals: FileSignals = {
  combinedSource: "import { Button } from '@vapor-ui/core';",
  fileSources: [
    {
      path: 'src/App.tsx',
      content: "import { Button } from '@vapor-ui/core';\n<Button>Click</Button>",
    },
  ],
  scannedFiles: ['src/App.tsx'],
  readmeContent: 'Vapor UI Compliance Workbench\n' + 'a'.repeat(500),
  vaporComplianceDocExists: true,
  tsconfigText: undefined,
  scriptNames: undefined,
};

describe('Case 4: one jsx-a11y severity-2 violation flips overallStatus to FAIL', () => {
  // Verify the precondition: without eslintMessages, documentation and
  // vapor-components both PASS, so overallStatus is not FAIL from those gates.
  describe('Case 4 precondition: documentation and vapor-components PASS when no eslint messages', () => {
    const baseReport = createComplianceReport(passingDocAndVaporSignals);

    it('documentation is PASS', () => {
      expect(gate(baseReport, 'documentation').status).toBe('PASS');
    });

    it('vapor-components is PASS', () => {
      expect(gate(baseReport, 'vapor-components').status).toBe('PASS');
    });

    it('overallStatus is WARN (no FAIL gates when no eslint messages)', () => {
      expect(baseReport.overallStatus).toBe('WARN');
    });
  });

  // Now with the severity-2 violation: accessibility becomes the only FAIL gate.
  const report = createComplianceReport(passingDocAndVaporSignals, {
    eslintMessages: [
      {
        ruleId: 'jsx-a11y/alt-text',
        severity: 2,
        message: 'img elements must have an alt prop',
        line: 10,
        column: 5,
        filePath: 'src/App.tsx',
      },
    ],
  });

  it('accessibility is FAIL', () => {
    expect(gate(report, 'accessibility').status).toBe('FAIL');
  });

  it('documentation is PASS (not a cause of FAIL)', () => {
    expect(gate(report, 'documentation').status).toBe('PASS');
  });

  it('vapor-components is PASS (not a cause of FAIL)', () => {
    expect(gate(report, 'vapor-components').status).toBe('PASS');
  });

  it('overallStatus is FAIL (accessibility is the sole FAIL gate)', () => {
    expect(report.overallStatus).toBe('FAIL');
  });
});

// ---------------------------------------------------------------------------
// Case 5 — gates sorted lexicographically by gateId
// ---------------------------------------------------------------------------
describe('Case 5: gates array sorted lexicographically by gateId', () => {
  const report = createComplianceReport(minimalSignals);
  const expectedOrder = [
    'accessibility',
    'code-quality',
    'design-tokens',
    'documentation',
    'layout-overflow',
    'responsive-design',
    'vapor-components',
  ];

  it('gate IDs match expected lexicographic order', () => {
    expect(report.gates.map((g) => g.gateId)).toEqual(expectedOrder);
  });
});

// ---------------------------------------------------------------------------
// Case 6 — score arithmetic via aggregateGates directly
// (documentation cannot WARN so we assert via aggregateGates with synthetic gates)
// ---------------------------------------------------------------------------
describe('Case 6: score arithmetic in aggregateGates', () => {
  const makeGates = (statuses: Array<'PASS' | 'WARN' | 'FAIL'>): Gate[] =>
    statuses.map((status, i) => ({
      gateId: `gate-${i}`,
      name: `Gate ${i}`,
      status,
      evidence: [],
      fixGuide: [],
    }));

  it('7 PASS → overallScore=100', () => {
    const r = aggregateGates(makeGates(['PASS', 'PASS', 'PASS', 'PASS', 'PASS', 'PASS', 'PASS']));
    expect(r.overallScore).toBe(100);
  });

  it('1 FAIL + 6 PASS → overallScore=86', () => {
    const r = aggregateGates(makeGates(['FAIL', 'PASS', 'PASS', 'PASS', 'PASS', 'PASS', 'PASS']));
    expect(r.overallScore).toBe(86);
  });

  it('7 WARN → overallScore=50', () => {
    const r = aggregateGates(makeGates(['WARN', 'WARN', 'WARN', 'WARN', 'WARN', 'WARN', 'WARN']));
    expect(r.overallScore).toBe(50);
  });

  it('1 FAIL + 6 PASS → overallStatus=FAIL', () => {
    const r = aggregateGates(makeGates(['FAIL', 'PASS', 'PASS', 'PASS', 'PASS', 'PASS', 'PASS']));
    expect(r.overallStatus).toBe('FAIL');
  });

  it('7 WARN → overallStatus=WARN', () => {
    const r = aggregateGates(makeGates(['WARN', 'WARN', 'WARN', 'WARN', 'WARN', 'WARN', 'WARN']));
    expect(r.overallStatus).toBe('WARN');
  });
});

// ---------------------------------------------------------------------------
// Case 7 — full signals: documentation=PASS, code-quality=PASS
// ---------------------------------------------------------------------------
describe('Case 7: full signals → documentation=PASS, code-quality=PASS', () => {
  // README must contain the magic string AND be >= 500 chars
  const readmeContent =
    'Vapor UI Compliance Workbench\n' + 'a'.repeat(500);

  const fullSignals: FileSignals = {
    combinedSource: '',
    fileSources: [],
    scannedFiles: [],
    readmeContent,
    vaporComplianceDocExists: true,
    tsconfigText: '{ "compilerOptions": { "strict": true } }',
    scriptNames: ['typecheck', 'lint', 'test', 'build', 'verify:compliance'],
  };

  const report = createComplianceReport(fullSignals);

  it('documentation is PASS', () => {
    expect(gate(report, 'documentation').status).toBe('PASS');
  });

  it('code-quality is PASS', () => {
    expect(gate(report, 'code-quality').status).toBe('PASS');
  });

  it('vapor-components is FAIL (fileSources still empty)', () => {
    // No fileSources means no @vapor-ui/core imports → FAIL
    expect(gate(report, 'vapor-components').status).toBe('FAIL');
  });

  it('design-tokens is PASS (no fileSources → no violations)', () => {
    expect(gate(report, 'design-tokens').status).toBe('PASS');
  });
});
