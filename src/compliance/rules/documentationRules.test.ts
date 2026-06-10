import { describe, expect, it } from 'vitest';
import { checkDocumentation, WORKBENCH_TEXT } from './documentationRules';

describe('checkDocumentation', () => {
  it('pins gateId and name constants', () => {
    const gate = checkDocumentation({});
    expect(gate.gateId).toBe('documentation');
    expect(gate.name).toBe('Documentation');
  });

  it('case 1: no inputs → FAIL, 2 fixGuide entries, evidence[0] README not found', () => {
    const gate = checkDocumentation({});
    expect(gate.status).toBe('FAIL');
    expect(gate.fixGuide).toHaveLength(2);
    expect(gate.fixGuide[0].title).toBe('Create README.md');
    expect(gate.fixGuide[1].title).toBe('Create docs/vapor-compliance.md');
    expect(gate.evidence[0].message).toBe('README.md not found or empty.');
  });

  it('case 2: readme present but no sentinel, vaporComplianceDocExists=false → FAIL, 2 fixGuide entries, evidence[0] does not contain', () => {
    const gate = checkDocumentation({
      readmeContent: 'Some readme without the sentinel text',
      vaporComplianceDocExists: false,
    });
    expect(gate.status).toBe('FAIL');
    expect(gate.fixGuide).toHaveLength(2);
    expect(gate.evidence[0].message).toContain('does not contain');
  });

  it('case 3: readme without sentinel, vaporComplianceDocExists=true → FAIL, 1 fixGuide entry (README), evidence includes docs exist', () => {
    const gate = checkDocumentation({
      readmeContent: 'Some readme without the sentinel text',
      vaporComplianceDocExists: true,
    });
    expect(gate.status).toBe('FAIL');
    expect(gate.fixGuide).toHaveLength(1);
    expect(gate.fixGuide[0].title).toContain('README');
    const docEvidence = gate.evidence.find((e) => e.message.includes('docs/vapor-compliance.md exists.'));
    expect(docEvidence).toBeDefined();
  });

  it('case 4: readme WITH sentinel, vaporComplianceDocExists=false → FAIL, 1 fixGuide entry (Create docs/vapor-compliance.md)', () => {
    const gate = checkDocumentation({
      readmeContent: `This project uses the ${WORKBENCH_TEXT} tool.`,
      vaporComplianceDocExists: false,
    });
    expect(gate.status).toBe('FAIL');
    expect(gate.fixGuide).toHaveLength(1);
    expect(gate.fixGuide[0].title).toBe('Create docs/vapor-compliance.md');
  });

  it('case 5: readme WITH sentinel, vaporComplianceDocExists=true → PASS, no fixGuide, 2 positive evidence entries', () => {
    const gate = checkDocumentation({
      readmeContent: `This project uses the ${WORKBENCH_TEXT} tool.`,
      vaporComplianceDocExists: true,
    });
    expect(gate.status).toBe('PASS');
    expect(gate.fixGuide).toHaveLength(0);
    expect(gate.evidence).toHaveLength(2);
    expect(gate.evidence[0].message).toContain(`README.md contains "${WORKBENCH_TEXT}".`);
    expect(gate.evidence[1].message).toBe('docs/vapor-compliance.md exists.');
  });
});
