import { describe, it, expect } from 'vitest';
import { BoxGeometry, CylinderGeometry } from 'three';
import { toGeometryDescriptor } from './helpers/threeGeometry.js';
import { detectCandidates } from '../src/detect.js';
import { validateSidecar } from '../src/schema.js';

describe('detectCandidates - box', () => {
  it('produces 6 flat-face candidates, each a schema-valid, unclassified 2x2 square', () => {
    const geometry = toGeometryDescriptor(new BoxGeometry(2, 2, 2));
    const { candidates } = detectCandidates(geometry);

    const flatCandidates = candidates.filter((c) => c.type.class === 'face');
    expect(flatCandidates).toHaveLength(6);

    for (const candidate of flatCandidates) {
      expect(candidate.role).toBeNull();
      expect(candidate.reviewed).toBe(false);
      expect(candidate.type.size.w).toBeCloseTo(2, 4);
      expect(candidate.type.size.h).toBeCloseTo(2, 4);
      expect(candidate.confidence).toBeGreaterThan(0.9);
    }

    expect(validateSidecar({ candidates }).valid).toBe(true);
  });

  it('produces no circular candidates for a box', () => {
    const geometry = toGeometryDescriptor(new BoxGeometry(2, 2, 2));
    const { candidates } = detectCandidates(geometry);
    expect(candidates.filter((c) => c.type.class === 'circular')).toHaveLength(0);
  });
});

describe('detectCandidates - open-ended cylinder', () => {
  it('produces 2 circular candidates matching the cylinder radius', () => {
    const radius = 0.75;
    const geometry = toGeometryDescriptor(new CylinderGeometry(radius, radius, 2, 24, 1, true));
    const { candidates } = detectCandidates(geometry);

    const circularCandidates = candidates.filter((c) => c.type.class === 'circular');
    expect(circularCandidates).toHaveLength(2);

    for (const candidate of circularCandidates) {
      expect(candidate.type.size).toBeCloseTo(radius, 2);
      expect(candidate.confidence).toBeGreaterThan(0.9);
    }
  });
});

describe('detectCandidates - config overrides', () => {
  it('respects a tightened minArea to exclude small flat clusters', () => {
    const geometry = toGeometryDescriptor(new BoxGeometry(2, 2, 2));
    const { candidates } = detectCandidates(geometry, { flatFace: { minArea: 100 } });
    expect(candidates.filter((c) => c.type.class === 'face')).toHaveLength(0);
  });
});
