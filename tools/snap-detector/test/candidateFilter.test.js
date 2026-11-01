import { describe, it, expect } from 'vitest';
import { roundTo2dp, passesFilter } from '../viewer/candidateFilter.js';

describe('roundTo2dp', () => {
  it('rounds to 2 decimal places', () => {
    expect(roundTo2dp(0.8499337991912504)).toBe(0.85);
    expect(roundTo2dp(0.851)).toBe(0.85);
    expect(roundTo2dp(0.855)).toBe(0.86); // standard round-half-up at this precision
  });
});

describe('passesFilter', () => {
  it('shows a candidate right at the threshold', () => {
    const candidate = { confidence: 0.9, exposure: 1 };
    expect(passesFilter(candidate, { confidenceThreshold: 0.9, exposureThreshold: 0 })).toBe(true);
  });

  it('reproduces and fixes the real Cylinder_006 case: a candidate whose raw confidence is just under 0.85 but displays as 0.85', () => {
    // Real value pulled from Cylinder_006's detection output.
    const candidate = { confidence: 0.8499337991912504, exposure: 1 };
    // A raw (unrounded) comparison would incorrectly exclude this candidate
    // at threshold 0.85, even though its displayed label reads "0.85" too -
    // looking like the candidate vanished at its own threshold.
    expect(candidate.confidence >= 0.85).toBe(false); // the raw comparison that caused the bug
    expect(passesFilter(candidate, { confidenceThreshold: 0.85, exposureThreshold: 0 })).toBe(true); // the fix
  });

  it('still excludes a candidate that is genuinely below the threshold once rounded', () => {
    const candidate = { confidence: 0.84, exposure: 1 };
    expect(passesFilter(candidate, { confidenceThreshold: 0.85, exposureThreshold: 0 })).toBe(false);
  });

  it('requires both confidence and exposure to clear their thresholds', () => {
    const highConfidenceLowExposure = { confidence: 0.99, exposure: 0.1 };
    expect(passesFilter(highConfidenceLowExposure, { confidenceThreshold: 0.9, exposureThreshold: 0.5 })).toBe(false);

    const bothClear = { confidence: 0.99, exposure: 0.6 };
    expect(passesFilter(bothClear, { confidenceThreshold: 0.9, exposureThreshold: 0.5 })).toBe(true);
  });
});
