import { describe, it, expect } from 'vitest';
import { validateCandidate, validateSidecar } from '../src/schema.js';

function validFaceCandidate(overrides = {}) {
  return {
    id: 'flat_000',
    type: { class: 'face', size: { w: 1, h: 1 } },
    position: [0, 1, 0],
    normal: [0, 1, 0],
    confidence: 0.9,
    exposure: 1,
    role: null,
    source: { faceIndices: [1, 2] },
    reviewed: false,
    ...overrides,
  };
}

describe('validateCandidate', () => {
  it('accepts a well-formed face candidate', () => {
    expect(validateCandidate(validFaceCandidate())).toEqual({ valid: true, errors: [] });
  });

  it('accepts a well-formed circular candidate', () => {
    const candidate = validFaceCandidate({
      type: { class: 'circular', size: 0.5 },
      source: { edgeLoop: [1, 2, 3, 4] },
    });
    expect(validateCandidate(candidate).valid).toBe(true);
  });

  it('rejects a missing id', () => {
    const result = validateCandidate(validFaceCandidate({ id: '' }));
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toMatch(/id/);
  });

  it('rejects an unknown type class', () => {
    const result = validateCandidate(validFaceCandidate({ type: { class: 'hexagonal' } }));
    expect(result.valid).toBe(false);
  });

  it('rejects confidence outside 0-1', () => {
    const result = validateCandidate(validFaceCandidate({ confidence: 1.5 }));
    expect(result.valid).toBe(false);
  });

  it('rejects exposure outside 0-1', () => {
    const result = validateCandidate(validFaceCandidate({ exposure: -0.1 }));
    expect(result.valid).toBe(false);
  });

  it('rejects a missing exposure', () => {
    const candidate = validFaceCandidate();
    delete candidate.exposure;
    expect(validateCandidate(candidate).valid).toBe(false);
  });

  it('accepts exposure at the boundary values 0 and 1', () => {
    expect(validateCandidate(validFaceCandidate({ exposure: 0 })).valid).toBe(true);
    expect(validateCandidate(validFaceCandidate({ exposure: 1 })).valid).toBe(true);
  });

  it('rejects a non-null, non-string role', () => {
    const result = validateCandidate(validFaceCandidate({ role: 42 }));
    expect(result.valid).toBe(false);
  });

  it('accepts a populated string role (post-promotion state)', () => {
    const result = validateCandidate(validFaceCandidate({ role: 'structural-mount' }));
    expect(result.valid).toBe(true);
  });

  it('accepts each circular feature label', () => {
    for (const feature of ['hole', 'boss', 'opening']) {
      const candidate = validFaceCandidate({
        type: { class: 'circular', size: 0.5, feature },
        source: { edgeLoop: [1, 2, 3, 4] },
      });
      expect(validateCandidate(candidate).valid).toBe(true);
    }
  });

  it('rejects an unknown circular feature label', () => {
    const candidate = validFaceCandidate({
      type: { class: 'circular', size: 0.5, feature: 'dimple' },
      source: { edgeLoop: [1, 2, 3, 4] },
    });
    expect(validateCandidate(candidate).valid).toBe(false);
  });

  it('still accepts a circular candidate with no feature (sidecars from before it existed)', () => {
    const candidate = validFaceCandidate({
      type: { class: 'circular', size: 0.5 },
      source: { edgeLoop: [1, 2, 3, 4] },
    });
    expect(validateCandidate(candidate).valid).toBe(true);
  });

  it('rejects a source with neither faceIndices nor edgeLoop', () => {
    const result = validateCandidate(validFaceCandidate({ source: {} }));
    expect(result.valid).toBe(false);
  });
});

describe('validateSidecar', () => {
  it('validates a document containing several candidates', () => {
    const doc = { candidates: [validFaceCandidate(), validFaceCandidate({ id: 'flat_001' })] };
    expect(validateSidecar(doc).valid).toBe(true);
  });

  it('reports the index of an invalid candidate', () => {
    const doc = { candidates: [validFaceCandidate(), validFaceCandidate({ confidence: 2 })] };
    const result = validateSidecar(doc);
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toMatch(/candidates\[1\]/);
  });
});
