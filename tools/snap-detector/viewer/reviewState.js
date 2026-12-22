// In-memory review state for one part: which candidate has which status/role,
// which saved decisions no longer match anything (orphans), and the document
// to write back. Pure - no DOM, no fetch - so it can be unit-tested.

import {
  matchDecisions,
  decisionFor,
  serializeReview,
  isMeaningful,
} from '../src/review.js';

/**
 * @param {object} args
 * @param {string} args.source - model file name recorded in the review file
 * @param {object[]} args.candidates - from the .detected.json
 * @param {object[]} [args.decisions] - from an existing .review.json
 * @param {() => void} [args.onChange] - called after every mutation
 */
function createReviewState({ source, candidates, decisions = [], onChange = () => {} }) {
  const { byCandidateId, orphaned } = matchDecisions(candidates, decisions);
  const byId = new Map(candidates.map((c) => [c.id, c]));

  // candidate id -> { status, role }. Seeded from matched decisions only;
  // candidates with no decision are implicitly pending / no role.
  const entries = new Map();
  for (const [id, decision] of byCandidateId) {
    entries.set(id, { status: decision.status, role: decision.role ?? null });
  }
  let orphans = [...orphaned];

  const entryFor = (id) => entries.get(id) ?? { status: 'pending', role: null };

  function mutate(id, patch) {
    if (!byId.has(id)) throw new Error(`Unknown candidate id: ${id}`);
    const next = { ...entryFor(id), ...patch };
    if (next.status === entryFor(id).status && next.role === entryFor(id).role) return false;
    entries.set(id, next);
    onChange();
    return true;
  }

  return {
    getStatus: (id) => entryFor(id).status,
    getRole: (id) => entryFor(id).role,

    setStatus: (id, status) => mutate(id, { status }),

    /** Empty / whitespace-only role clears it. */
    setRole(id, role) {
      const trimmed = typeof role === 'string' ? role.trim() : '';
      return mutate(id, { role: trimmed === '' ? null : trimmed });
    },

    orphans: () => [...orphans],

    discardOrphan(index) {
      if (index < 0 || index >= orphans.length) return false;
      orphans = orphans.filter((_, i) => i !== index);
      onChange();
      return true;
    },

    /** Roles currently assigned in this part (for autocomplete). */
    roles() {
      const roles = new Set();
      for (const { role } of entries.values()) if (role) roles.add(role);
      for (const decision of orphans) if (decision.role) roles.add(decision.role);
      return roles;
    },

    /** decided = accepted or rejected; matched candidates only. */
    progress() {
      let decided = 0;
      for (const candidate of candidates) {
        if (entryFor(candidate.id).status !== 'pending') decided++;
      }
      return { decided, total: candidates.length };
    },

    /** The document to PUT. Orphans are carried through untouched. */
    toDocument() {
      const live = [];
      for (const candidate of candidates) {
        const entry = entryFor(candidate.id);
        if (isMeaningful(entry)) live.push(decisionFor(candidate, entry));
      }
      return serializeReview({ source, decisions: [...live, ...orphans] });
    },
  };
}

/**
 * decided/total for a part that isn't open, from its raw files. Uses the same
 * matching as the open part, so the picker and the part agree.
 */
function summariseProgress(candidates, decisions) {
  const { byCandidateId } = matchDecisions(candidates, decisions);
  let decided = 0;
  for (const decision of byCandidateId.values()) if (decision.status !== 'pending') decided++;
  return { decided, total: candidates.length };
}

export { createReviewState, summariseProgress };
