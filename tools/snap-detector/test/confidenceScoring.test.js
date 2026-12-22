import { describe, it, expect } from 'vitest';
import { scoreFlatFace, scoreCircular, scoreRim, computeAreaPercentiles } from '../src/geometry/confidenceScoring.js';

describe('computeAreaPercentiles', () => {
  it('ranks a simple ascending set from 0 to 1', () => {
    expect(computeAreaPercentiles([1, 2, 3])).toEqual([0, 0.5, 1]);
  });

  it('is order-independent - result matches input position, not sorted position', () => {
    expect(computeAreaPercentiles([3, 1, 2])).toEqual([1, 0, 0.5]);
  });

  it('gives every element the same (middle) percentile when all areas are equal', () => {
    // This is the case that broke a naive rank-by-sort-order implementation:
    // a box's six identical faces must not be spread across the whole range
    // just because of arbitrary sort tie-breaking.
    const areas = [4, 4, 4, 4, 4, 4];
    const percentiles = computeAreaPercentiles(areas);
    expect(percentiles).toHaveLength(6);
    percentiles.forEach((p) => expect(p).toBeCloseTo(0.5, 10));
  });

  it('handles a partial tie among otherwise distinct values', () => {
    // sorted: [1, 5, 5, 9] -> ranks 0,1,2,3 -> the tied pair (rank 1 & 2)
    // both get the average rank (1.5), i.e. percentile 0.5
    const percentiles = computeAreaPercentiles([9, 1, 5, 5]);
    expect(percentiles[1]).toBe(0); // the "1"
    expect(percentiles[2]).toBeCloseTo(0.5, 10); // one of the "5"s
    expect(percentiles[3]).toBeCloseTo(0.5, 10); // the other "5"
    expect(percentiles[0]).toBe(1); // the "9"
  });

  it('treats floating-point near-equal values as ties', () => {
    // Eight identical bolt holes never come out bit-identical in practice.
    const radii = [0.0505, 0.05050000001, 0.05049999999, 0.0505000002, 0.2];
    const percentiles = computeAreaPercentiles(radii);
    const first = percentiles[0];
    for (const p of percentiles.slice(0, 4)) expect(p).toBeCloseTo(first, 10);
    expect(percentiles[4]).toBe(1);
  });

  it('still separates values that genuinely differ', () => {
    const [a, b] = computeAreaPercentiles([1, 1.01]);
    expect(a).toBe(0);
    expect(b).toBe(1);
  });

  it('returns 1 for a single-element list', () => {
    expect(computeAreaPercentiles([42])).toEqual([1]);
  });

  it('returns an empty array for an empty list', () => {
    expect(computeAreaPercentiles([])).toEqual([]);
  });
});

describe('scoreFlatFace', () => {
  it("scores a perfectly flat cluster at the top of its mesh's size range near 1", () => {
    const score = scoreFlatFace({ angleSpreadDeg: 0, angleToleranceDeg: 8, sizePercentile: 1 });
    expect(score).toBeCloseTo(1, 5);
  });

  it("scores a perfectly flat cluster at the bottom of its mesh's size range at 0.85", () => {
    // Planarity alone (0.85 weight) still dominates - the smallest surviving
    // candidate on a part isn't assumed junk, just less significant than
    // its siblings.
    const score = scoreFlatFace({ angleSpreadDeg: 0, angleToleranceDeg: 8, sizePercentile: 0 });
    expect(score).toBeCloseTo(0.85, 5);
  });

  it('scores identically-sized candidates the same regardless of pool size', () => {
    // Six equal faces (percentile 0.5 each, per computeAreaPercentiles)
    // should all score identically - no artificial spread between them.
    const score = scoreFlatFace({ angleSpreadDeg: 0, angleToleranceDeg: 8, sizePercentile: 0.5 });
    expect(score).toBeCloseTo(0.925, 5);
  });

  it('still penalises poor planarity regardless of size percentile', () => {
    const score = scoreFlatFace({ angleSpreadDeg: 8, angleToleranceDeg: 8, sizePercentile: 1 });
    expect(score).toBeLessThan(0.2);
  });

  it('never goes negative or above 1', () => {
    expect(scoreFlatFace({ angleSpreadDeg: 999, angleToleranceDeg: 8, sizePercentile: 0 })).toBeGreaterThanOrEqual(0);
    expect(scoreFlatFace({ angleSpreadDeg: 0, angleToleranceDeg: 8, sizePercentile: 1 })).toBeLessThanOrEqual(1);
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

describe('scoreRim', () => {
  const perfect = { residualRatio: 0, maxResidualRatio: 0.05 };

  it('scores the largest perfect rim on a part at 1', () => {
    expect(scoreRim({ ...perfect, sizeRatio: 1 })).toBeCloseTo(1, 5);
  });

  it('scores a vanishingly small perfect rim at the 0.85 floor', () => {
    expect(scoreRim({ ...perfect, sizeRatio: 0 })).toBeCloseTo(0.85, 5);
  });

  it('keeps near-equal rims near-equal (the Cube_001 case: r 0.17 vs 0.20)', () => {
    const smaller = scoreRim({ ...perfect, sizeRatio: 0.17 / 0.2 });
    const larger = scoreRim({ ...perfect, sizeRatio: 1 });
    expect(larger - smaller).toBeLessThan(0.03);
    expect(smaller).toBeGreaterThan(0.95);
  });

  it('still pushes a rivet-sized rim well below a bore', () => {
    const rivet = scoreRim({ ...perfect, sizeRatio: 0.008 / 0.49 });
    const bore = scoreRim({ ...perfect, sizeRatio: 1 });
    expect(bore - rivet).toBeGreaterThan(0.14);
  });

  it('still penalises a poor circle regardless of size', () => {
    expect(scoreRim({ residualRatio: 0.05, maxResidualRatio: 0.05, sizeRatio: 1 })).toBeLessThan(0.2);
  });
});
