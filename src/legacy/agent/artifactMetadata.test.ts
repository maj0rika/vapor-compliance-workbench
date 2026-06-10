import { describe, expect, it } from 'vitest';
import { validateArtifactMetadata } from './artifactMetadata';
import type { ArtifactMetadata } from './responseParser';

// Characterization slice (PR1) for the legacy artifact-metadata validator.
// Pins the current pass/warn/fail surface AND the DANGEROUS_KEYS
// (__proto__ / constructor / prototype) proto-poisoning detection, so a
// later security-hardening PR has a behavioral baseline. No production edit.
//
// NOTE on proto-poisoning fixtures: an object literal `{ __proto__: {} }`
// sets the prototype — it does NOT create an own enumerable "__proto__"
// key, so Object.keys() (and the validator's findDangerousKey) would miss
// it. JSON.parse DOES create an own data property, so every dangerous-key
// fixture below is built via JSON.parse to faithfully exercise the guard.

const BUTTON_SOURCE = 'export function Button() { return null; }';

function meta(partial: ArtifactMetadata): ArtifactMetadata {
  return partial;
}

describe('validateArtifactMetadata — pass path', () => {
  it('valid metadata with matching export, Default variant, clean props → pass', () => {
    const result = validateArtifactMetadata({
      rawMetadata:
        '{"componentName":"Button","primaryExport":"Button","defaultProps":{"label":"Hi"},"variants":[{"name":"Default","props":{"label":"Hi"}}]}',
      metadata: meta({
        componentName: 'Button',
        primaryExport: 'Button',
        defaultProps: { label: 'Hi' },
        variants: [{ name: 'Default', props: { label: 'Hi' } }],
      }),
      componentSource: BUTTON_SOURCE,
    });
    expect(result.status).toBe('pass');
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.messages).toEqual([]);
  });
});

describe('validateArtifactMetadata — warn paths', () => {
  it('no rawMetadata → warn with heuristic-fallback message', () => {
    const result = validateArtifactMetadata({});
    expect(result.status).toBe('warn');
    expect(result.warnings).toContain('Heuristic props fallback required.');
  });

  it('componentName differs from primaryExport → warn', () => {
    const result = validateArtifactMetadata({
      rawMetadata: '{"componentName":"Btn","primaryExport":"Button","variants":[{"name":"Default"}]}',
      metadata: meta({
        componentName: 'Btn',
        primaryExport: 'Button',
        variants: [{ name: 'Default' }],
      }),
      componentSource: BUTTON_SOURCE,
    });
    expect(result.status).toBe('warn');
    expect(result.warnings).toContain('componentName differs from primaryExport.');
    expect(result.errors).toEqual([]);
  });

  it('variants missing → warn about Default fallback', () => {
    const result = validateArtifactMetadata({
      rawMetadata: '{"primaryExport":"Button"}',
      metadata: meta({ primaryExport: 'Button' }),
      componentSource: BUTTON_SOURCE,
    });
    expect(result.status).toBe('warn');
    expect(result.warnings).toContain(
      'artifact-meta variants are missing; Default fallback will be used.',
    );
  });

  it('variants present but none named Default → warn', () => {
    const result = validateArtifactMetadata({
      rawMetadata: '{"primaryExport":"Button","variants":[{"name":"Primary"}]}',
      metadata: meta({ primaryExport: 'Button', variants: [{ name: 'Primary' }] }),
      componentSource: BUTTON_SOURCE,
    });
    expect(result.status).toBe('warn');
    expect(result.warnings).toContain('Default variant is missing.');
    expect(result.errors).toEqual([]);
  });

  it('defaultProps nested deeper than MAX_PROPS_DEPTH (6) → warn', () => {
    // depth 7 nesting
    const deep = { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } };
    const result = validateArtifactMetadata({
      rawMetadata: '{"primaryExport":"Button","defaultProps":{"a":{"b":{"c":{"d":{"e":{"f":{"g":1}}}}}}}}',
      metadata: meta({ primaryExport: 'Button', defaultProps: deep }),
      componentSource: BUTTON_SOURCE,
    });
    expect(result.status).toBe('warn');
    expect(result.warnings.some((w) => w.includes('deeply nested'))).toBe(true);
    expect(result.errors).toEqual([]);
  });
});

describe('validateArtifactMetadata — fail paths', () => {
  it('parseError on under-limit rawMetadata → fail, returns before later checks', () => {
    // The byte-size check (line 37) runs BEFORE the parseError branch (line 41);
    // an oversized+malformed input would accumulate BOTH errors. This fixture is
    // 4 bytes (under MAX_METADATA_BYTES), so the parse error is the only one, and
    // the parseError branch then returns before primaryExport/variant/props checks.
    const result = validateArtifactMetadata({
      rawMetadata: '{bad',
      parseError: 'Unexpected token b',
    });
    expect(result.status).toBe('fail');
    expect(result.errors).toEqual(['artifact-meta must be valid JSON: Unexpected token b']);
  });

  it('rawMetadata is valid JSON but not an object → fail', () => {
    const result = validateArtifactMetadata({ rawMetadata: '[1,2]' });
    expect(result.status).toBe('fail');
    expect(result.errors).toContain('artifact-meta must contain a metadata object.');
  });

  it('rawMetadata valid object but metadata undefined → fail', () => {
    const result = validateArtifactMetadata({ rawMetadata: '{"a":1}' });
    expect(result.status).toBe('fail');
    expect(result.errors).toContain('artifact-meta must contain a metadata object.');
  });

  it('primaryExport missing → fail (and messages order errors-then-warnings)', () => {
    const result = validateArtifactMetadata({
      rawMetadata: '{"componentName":"X"}',
      metadata: meta({ componentName: 'X' }),
    });
    expect(result.status).toBe('fail');
    expect(result.errors).toEqual([
      'artifact-meta primaryExport is required for strict preview.',
    ]);
    expect(result.warnings).toEqual([
      'artifact-meta variants are missing; Default fallback will be used.',
    ]);
    // messages === [...errors, ...warnings]
    expect(result.messages).toEqual([
      'artifact-meta primaryExport is required for strict preview.',
      'artifact-meta variants are missing; Default fallback will be used.',
    ]);
  });

  it('primaryExport does not match a component export → fail', () => {
    const result = validateArtifactMetadata({
      rawMetadata: '{"primaryExport":"Card"}',
      metadata: meta({ primaryExport: 'Card' }),
      componentSource: BUTTON_SOURCE,
    });
    expect(result.status).toBe('fail');
    expect(result.errors).toContain(
      'primaryExport "Card" does not match a component export.',
    );
  });

  it('duplicate variant names → fail', () => {
    const result = validateArtifactMetadata({
      rawMetadata: '{"primaryExport":"Button","variants":[{"name":"Default"},{"name":"Default"}]}',
      metadata: meta({
        primaryExport: 'Button',
        variants: [{ name: 'Default' }, { name: 'Default' }],
      }),
      componentSource: BUTTON_SOURCE,
    });
    expect(result.status).toBe('fail');
    expect(result.errors).toContain('Duplicate variant name "Default".');
  });

  it('raw defaultProps not a plain object → fail', () => {
    const result = validateArtifactMetadata({
      rawMetadata: '{"primaryExport":"Button","defaultProps":42}',
      metadata: meta({ primaryExport: 'Button' }),
      componentSource: BUTTON_SOURCE,
    });
    expect(result.status).toBe('fail');
    expect(result.errors).toContain('defaultProps must be a plain object.');
  });

  it('rawMetadata exceeds the byte size limit (8192 bytes) → fail', () => {
    const big = 'a'.repeat(8200);
    const result = validateArtifactMetadata({
      rawMetadata: `{"primaryExport":"Button","defaultProps":{"x":"${big}"}}`,
      metadata: meta({ primaryExport: 'Button', defaultProps: { x: big } }),
      componentSource: BUTTON_SOURCE,
    });
    expect(result.status).toBe('fail');
    expect(result.errors).toContain(
      'artifact-meta exceeds the supported metadata size limit.',
    );
  });
});

describe('validateArtifactMetadata — DANGEROUS_KEYS proto-poisoning (security core)', () => {
  it('defaultProps with own "__proto__" key → fail with dangerous-key error', () => {
    const result = validateArtifactMetadata({
      rawMetadata: '{"primaryExport":"Button","defaultProps":{"__proto__":{}}}',
      metadata: meta({
        primaryExport: 'Button',
        defaultProps: JSON.parse('{"__proto__": {}}'),
      }),
      componentSource: BUTTON_SOURCE,
    });
    expect(result.status).toBe('fail');
    expect(result.errors).toContain('defaultProps contains dangerous key "__proto__".');
  });

  it('defaultProps with own "constructor" key → fail', () => {
    const result = validateArtifactMetadata({
      rawMetadata: '{"primaryExport":"Button","defaultProps":{"constructor":{}}}',
      metadata: meta({
        primaryExport: 'Button',
        defaultProps: JSON.parse('{"constructor": {}}'),
      }),
      componentSource: BUTTON_SOURCE,
    });
    expect(result.status).toBe('fail');
    expect(result.errors).toContain('defaultProps contains dangerous key "constructor".');
  });

  it('defaultProps with own "prototype" key → fail', () => {
    const result = validateArtifactMetadata({
      rawMetadata: '{"primaryExport":"Button","defaultProps":{"prototype":{}}}',
      metadata: meta({
        primaryExport: 'Button',
        defaultProps: JSON.parse('{"prototype": {}}'),
      }),
      componentSource: BUTTON_SOURCE,
    });
    expect(result.status).toBe('fail');
    expect(result.errors).toContain('defaultProps contains dangerous key "prototype".');
  });

  it('nested dangerous key reports the dotted path', () => {
    const result = validateArtifactMetadata({
      rawMetadata: '{"primaryExport":"Button","defaultProps":{"safe":{"__proto__":{}}}}',
      metadata: meta({
        primaryExport: 'Button',
        defaultProps: JSON.parse('{"safe": {"__proto__": {}}}'),
      }),
      componentSource: BUTTON_SOURCE,
    });
    expect(result.status).toBe('fail');
    expect(result.errors).toContain(
      'defaultProps contains dangerous key "safe.__proto__".',
    );
  });

  it('variant props with dangerous key → fail, labeled with variant name', () => {
    const result = validateArtifactMetadata({
      rawMetadata:
        '{"primaryExport":"Button","variants":[{"name":"Default","props":{"__proto__":{}}}]}',
      metadata: meta({
        primaryExport: 'Button',
        variants: [{ name: 'Default', props: JSON.parse('{"__proto__": {}}') }],
      }),
      componentSource: BUTTON_SOURCE,
    });
    expect(result.status).toBe('fail');
    expect(result.errors).toContain(
      'variant "Default" props contains dangerous key "__proto__".',
    );
  });
});

describe('validateArtifactMetadata — primaryExport extraction surface', () => {
  it('matches "export const X"', () => {
    const result = validateArtifactMetadata({
      rawMetadata: '{"primaryExport":"Widget","variants":[{"name":"Default"}]}',
      metadata: meta({ primaryExport: 'Widget', variants: [{ name: 'Default' }] }),
      componentSource: 'export const Widget = () => null;',
    });
    expect(result.status).toBe('pass');
    expect(result.errors).toEqual([]);
  });

  it('matches renamed "export { Internal as Public }"', () => {
    const result = validateArtifactMetadata({
      rawMetadata: '{"primaryExport":"Public","variants":[{"name":"Default"}]}',
      metadata: meta({ primaryExport: 'Public', variants: [{ name: 'Default' }] }),
      componentSource: 'function Internal() {}\nexport { Internal as Public };',
    });
    expect(result.status).toBe('pass');
    expect(result.errors).toEqual([]);
  });

  it('matches the named identifier in "export default function Foo"', () => {
    const result = validateArtifactMetadata({
      rawMetadata: '{"primaryExport":"Foo","variants":[{"name":"Default"}]}',
      metadata: meta({ primaryExport: 'Foo', variants: [{ name: 'Default' }] }),
      componentSource: 'export default function Foo() { return null; }',
    });
    expect(result.status).toBe('pass');
    expect(result.errors).toEqual([]);
  });
});
