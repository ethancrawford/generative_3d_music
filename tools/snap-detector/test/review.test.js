import { describe, it, expect } from 'vitest';
import {
  STATUSES,
  characteristicSize,
  candidateSignature,
  matchDecisions,
  decisionFor,
  serializeReview,
  createEmptyReview,
  validateReview,
} from '../src/review.js';

const rim = (id, position, radius = 0.5, normal = [0, 0, 1], feature = 'hole') => ({
  id, type: { class: 'circular', size: radius, feature }, position, normal, confidence: 1, exposure: 1,
  source: { edgeLoop: [] },
});
const face = (id, position, w = 1, h = 1, normal = [0, 1, 0]) => ({
  id, type: { class: 'face', size: { w, h } }, position, normal, confidence: 1, exposure: 1,
  source: { faceIndices: [] },
});

describe('signatures', () => {
  it('uses radius for a circular candidate and sqrt(w*h) for a face', () => {
    expect(characteristicSize(rim('r', [0, 0, 0], 0.4))).toBe(0.4);
    expect(characteristicSize(face('f', [0, 0, 0], 4, 1))).toBe(2);
  });

  it('carries class, feature, geometry - and copies, not references', () => {
    const c = rim('rim_001', [1, 2, 3], 0.25);
    const sig = candidateSignature(c);
    expect(sig).toEqual({ class: 'circular', feature: 'hole', position: [1, 2, 3], normal: [0, 0, 1], size: 0.25 });
    sig.position[0] = 99;
    expect(c.position[0]).toBe(1);
  });

  it('omits feature for a face', () => {
    expect(candidateSignature(face('f', [0, 0, 0]))).not.toHaveProperty('feature');
  });
});

describe('matchDecisions', () => {
  const accepted = (candidate) => decisionFor(candidate, { status: 'accepted' });

  it('re-attaches a decision after the candidate was renumbered (the point of all this)', () => {
    const before = rim('rim_003', [1, 1, 1]);
    const decision = accepted(before);
    const after = rim('rim_017', [1, 1, 1]); // same hole, new id

    const { byCandidateId, orphaned } = matchDecisions([after], [decision]);
    expect(byCandidateId.get('rim_017')).toBe(decision);
    expect(orphaned).toHaveLength(0);
  });

  it('tolerates the candidate drifting a little after thresholds change', () => {
    const decision = accepted(rim('a', [1, 1, 1], 0.5));
    const moved = rim('b', [1.1, 1, 1], 0.55); // 0.1 away (< 0.25), 10% bigger
    expect(matchDecisions([moved], [decision]).byCandidateId.size).toBe(1);
  });

  it('orphans a decision whose candidate has gone', () => {
    const decision = accepted(rim('a', [1, 1, 1]));
    const { byCandidateId, orphaned } = matchDecisions([rim('b', [9, 9, 9])], [decision]);
    expect(byCandidateId.size).toBe(0);
    expect(orphaned).toEqual([decision]);
  });

  describe('each part of the rule', () => {
    const decision = accepted(rim('a', [0, 0, 0], 1, [0, 0, 1]));
    const matches = (candidate) => matchDecisions([candidate], [decision]).byCandidateId.size === 1;

    it('requires the same class', () => {
      expect(matches(face('x', [0, 0, 0], 1.77, 1.77, [0, 0, 1]))).toBe(false);
    });
    it('requires the same feature', () => {
      expect(matches(rim('x', [0, 0, 0], 1, [0, 0, 1], 'boss'))).toBe(false);
    });
    it('allows normals within 10 degrees and rejects beyond', () => {
      const tilt = (deg) => [Math.sin((deg * Math.PI) / 180), 0, Math.cos((deg * Math.PI) / 180)];
      expect(matches(rim('x', [0, 0, 0], 1, tilt(9)))).toBe(true);
      expect(matches(rim('x', [0, 0, 0], 1, tilt(11)))).toBe(false);
    });
    it('rejects a flipped normal', () => {
      expect(matches(rim('x', [0, 0, 0], 1, [0, 0, -1]))).toBe(false);
    });
    it('allows sizes within a factor of 1.5 and rejects beyond', () => {
      expect(matches(rim('x', [0, 0, 0], 1.45))).toBe(true);
      expect(matches(rim('x', [0, 0, 0], 1.6))).toBe(false);
      expect(matches(rim('x', [0, 0, 0], 0.7))).toBe(true);
      expect(matches(rim('x', [0, 0, 0], 0.6))).toBe(false);
    });
    it('allows centres within half the smaller size and rejects beyond', () => {
      expect(matches(rim('x', [0.45, 0, 0], 1))).toBe(true);
      expect(matches(rim('x', [0.55, 0, 0], 1))).toBe(false);
    });
  });

  it('assigns one-to-one: when two candidates fit one decision, the closer wins', () => {
    const decision = accepted(rim('a', [0, 0, 0]));
    const far = rim('far', [0.2, 0, 0]);
    const near = rim('near', [0.05, 0, 0]);
    const { byCandidateId } = matchDecisions([far, near], [decision]);
    expect([...byCandidateId.keys()]).toEqual(['near']);
  });

  it('assigns one-to-one the other way: two decisions, one candidate, one orphaned', () => {
    const d1 = accepted(rim('a', [0, 0, 0]));
    const d2 = decisionFor(rim('b', [0.2, 0, 0]), { status: 'rejected' });
    const { byCandidateId, orphaned } = matchDecisions([rim('c', [0.05, 0, 0])], [d1, d2]);
    expect(byCandidateId.get('c')).toBe(d1);
    expect(orphaned).toEqual([d2]);
  });

  it('keeps neighbouring features apart rather than swapping their decisions', () => {
    const left = rim('l', [0, 0, 0]);
    const right = rim('r', [1, 0, 0]);
    const dLeft = accepted(left);
    const dRight = decisionFor(right, { status: 'rejected' });
    const { byCandidateId } = matchDecisions([right, left], [dLeft, dRight]);
    expect(byCandidateId.get('l')).toBe(dLeft);
    expect(byCandidateId.get('r')).toBe(dRight);
  });

  it('is deterministic with exact ties', () => {
    const decision = accepted(rim('a', [0, 0, 0]));
    const first = rim('first', [0.1, 0, 0]);
    const second = rim('second', [-0.1, 0, 0]); // identical distance
    const result = matchDecisions([first, second], [decision]);
    expect([...result.byCandidateId.keys()]).toEqual(['first']);
  });

  it('handles empty inputs', () => {
    expect(matchDecisions([], []).orphaned).toEqual([]);
    const d = accepted(rim('a', [0, 0, 0]));
    expect(matchDecisions([], [d]).orphaned).toEqual([d]);
  });
});

describe('building and saving', () => {
  it('records the signature and the id it was seen under', () => {
    const d = decisionFor(rim('rim_003', [1, 2, 3]), { status: 'accepted', role: 'hardpoint' });
    expect(d).toMatchObject({ status: 'accepted', role: 'hardpoint', lastSeenId: 'rim_003' });
    expect(d.signature.position).toEqual([1, 2, 3]);
  });

  it('defaults to pending with no role', () => {
    expect(decisionFor(rim('a', [0, 0, 0]))).toMatchObject({ status: 'pending', role: null });
  });

  it('leaves out decisions that say nothing', () => {
    const doc = serializeReview({
      source: 'part',
      decisions: [
        decisionFor(rim('a', [0, 0, 0])), // pending, no role
        decisionFor(rim('b', [1, 0, 0]), { status: 'rejected' }),
        decisionFor(rim('c', [2, 0, 0]), { role: 'conduit' }), // pending but has a role
      ],
    });
    expect(doc.decisions.map((d) => d.lastSeenId)).toEqual(['b', 'c']);
  });

  it('produces a valid, versioned document', () => {
    const doc = serializeReview({ source: 'part', decisions: [decisionFor(rim('a', [0, 0, 0]), { status: 'accepted' })] });
    expect(doc.version).toBe(1);
    expect(validateReview(doc).valid).toBe(true);
    expect(validateReview(createEmptyReview('part')).valid).toBe(true);
  });

  it('survives a JSON round trip and still matches', () => {
    const c = rim('rim_003', [0.123456789, 1, 2], 0.3);
    const doc = JSON.parse(JSON.stringify(serializeReview({ source: 's', decisions: [decisionFor(c, { status: 'accepted' })] })));
    expect(matchDecisions([rim('rim_099', [0.123456789, 1, 2], 0.3)], doc.decisions).byCandidateId.size).toBe(1);
  });
});

describe('validateReview', () => {
  const good = () => serializeReview({ source: 's', decisions: [decisionFor(rim('a', [0, 0, 0]), { status: 'accepted' })] });
  const invalidWith = (mutate) => { const d = good(); mutate(d); return validateReview(d); };

  it('accepts every status', () => {
    for (const status of STATUSES) {
      const d = good();
      d.decisions[0].status = status;
      expect(validateReview(d).valid).toBe(true);
    }
  });

  it('rejects non-objects and the wrong version', () => {
    expect(validateReview(null).valid).toBe(false);
    expect(invalidWith((d) => { d.version = 2; }).valid).toBe(false);
  });

  it('rejects a bad status', () => {
    expect(invalidWith((d) => { d.decisions[0].status = 'maybe'; }).valid).toBe(false);
  });

  it('rejects an empty-string role but accepts null', () => {
    expect(invalidWith((d) => { d.decisions[0].role = '  '; }).valid).toBe(false);
    expect(invalidWith((d) => { d.decisions[0].role = null; }).valid).toBe(true);
  });

  it('rejects malformed signatures and says which decision', () => {
    const result = invalidWith((d) => { d.decisions[0].signature.position = [0, 0]; });
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toMatch(/decisions\[0\].*position/);
  });

  it('rejects a missing decisions array', () => {
    expect(invalidWith((d) => { delete d.decisions; }).valid).toBe(false);
  });
});
