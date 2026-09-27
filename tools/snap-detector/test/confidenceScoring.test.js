import { describe, it, expect } from 'vitest';
import { scoreFlatFace, scoreCircular } from '../src/geometry/confidenceScoring.js';

describe('scoreFlatFace', () => {
  it('scores a perfectly flat, generously sized cluster near 1', () => {
    const score = scoreFlatFace({ angleSpreadDeg: 0, angleToleranceDeg: 8, area: 4, minArea: 0.02 });
    expect(score).toBeGreaterThan(0.95);
  });

  it('scores a cluster that only just cleared the angle tolerance much lower', () => {
    const score = scoreFlatFace({ angleSpreadDeg: 8, angleToleranceDeg: 8, area: 4, minArea: 0.02 });
    expect(score).toBeLessThan(0.3);
  });

  it('never goes negative or above 1', () => {
    expect(scoreFlatFace({ angleSpreadDeg: 999, angleToleranceDeg: 8, area: 0, minArea: 0.02 })).toBeGreaterThanOrEqual(0);
    expect(scoreFlatFace({ angleSpreadDeg: 0, angleToleranceDeg: 8, area: 9999, minArea: 0.02 })).toBeLessThanOrEqual(1);
  });
});

describe('scoreCircular', () => {
  it('scores a near-perfect fit near 1', () => {
    const score = scoreCircular({ residualRatio: 0.001, maxResidualRatio: 0.05 });
    expect(score).toBeGreaterThan(0.9);
  });

  it('scores a fit right at the threshold near 0', () => {
    const score = scoreCircular({ residualRatio: 0.05, maxResidualRatio: 0.05 });
    expect(score).toBeCloseTo(0, 5);
  });

  it('clamps rather than going negative for a very poor fit', () => {
    const score = scoreCircular({ residualRatio: 5, maxResidualRatio: 0.05 });
    expect(score).toBe(0);
  });
});
