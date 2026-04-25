import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RulesEngine } from '../RulesEngine.js';
import { EventBus } from '../../../event_bus.js';

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

/** Minimal metadata object matching a macro/narrative_change trigger */
function makeNarrativeMetadata(overrides = {}) {
  return {
    level: 'MACRO',
    type: 'narrative_change',
    timestamp: Date.now(),
    data: {
      tension: 0.5,
      energy: 0.5,
      emotion: 'neutral',
      ...overrides
    }
  };
}

/** Minimal metadata object matching a meso/loop_start trigger */
function makeLoopStartMetadata(overrides = {}) {
  return {
    level: 'MESO',
    type: 'loop_start',
    timestamp: Date.now(),
    data: {
      id: 'test_loop',
      loopType: 'rhythmic',
      intensity: 0.7,
      ...overrides
    }
  };
}

const SIMPLE_ADD_RULE = {
  id: 'test_add_rule',
  name: 'Test Add Rule',
  description: 'Adds a cube on high tension',
  enabled: true,
  trigger: { level: 'macro', type: 'narrative_change' },
  conditions: [
    { property: 'tension', operator: 'greater_than', value: 0.7 }
  ],
  actions: [
    {
      type: 'add_object',
      params: { objectType: 'basic_cube', quantity: 1, placement: 'scatter' }
    }
  ]
};

const UNCONDITIONAL_ADD_RULE = {
  id: 'test_unconditional_rule',
  name: 'Unconditional Add',
  description: 'Always adds a sphere on loop start',
  enabled: true,
  trigger: { level: 'meso', type: 'loop_start' },
  conditions: [],
  actions: [
    {
      type: 'add_object',
      params: { objectType: 'basic_sphere', quantity: 2, placement: 'grid' }
    }
  ]
};

const DISABLED_RULE = {
  id: 'test_disabled_rule',
  name: 'Disabled Rule',
  description: 'Should never fire',
  enabled: false,
  trigger: { level: 'macro', type: 'narrative_change' },
  conditions: [],
  actions: [
    { type: 'add_object', params: { objectType: 'basic_cube', quantity: 1 } }
  ]
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('RulesEngine', () => {
  let eventBus;
  let engine;

  beforeEach(() => {
    eventBus = new EventBus();
    engine = new RulesEngine(eventBus);
  });

  afterEach(() => {
    engine.dispose();
  });

  // -------------------------------------------------------------------------
  describe('loadRules()', () => {
    it('loads rules and returns the count loaded', () => {
      const count = engine.loadRules([SIMPLE_ADD_RULE, UNCONDITIONAL_ADD_RULE]);
      expect(count).toBe(2);
    });

    it('reports loaded rules in getStats()', () => {
      engine.loadRules([SIMPLE_ADD_RULE]);
      const stats = engine.getStats();
      expect(stats.library.total).toBe(1);
    });

    it('does not throw on an empty rules array', () => {
      expect(() => engine.loadRules([])).not.toThrow();
    });
  });

  // -------------------------------------------------------------------------
  describe('command generation via music:metadata events', () => {
    it('emits rules:commands:generated when a rule matches', () => {
      engine.loadRules([SIMPLE_ADD_RULE]);

      const emitted = [];
      eventBus.subscribe('rules:commands:generated', (data) => emitted.push(data));

      // tension > 0.7, so condition is satisfied
      eventBus.emit('music:metadata', makeNarrativeMetadata({ tension: 0.9 }));

      expect(emitted).toHaveLength(1);
      expect(emitted[0].commands).toHaveLength(1);
      expect(emitted[0].commands[0].type).toBe('add_object');
    });

    it('does NOT emit commands when conditions are not met', () => {
      engine.loadRules([SIMPLE_ADD_RULE]);

      const emitted = [];
      eventBus.subscribe('rules:commands:generated', (data) => emitted.push(data));

      // tension = 0.4, which is NOT > 0.7
      eventBus.emit('music:metadata', makeNarrativeMetadata({ tension: 0.4 }));

      expect(emitted).toHaveLength(0);
    });

    it('does NOT emit commands for a different trigger level', () => {
      engine.loadRules([SIMPLE_ADD_RULE]); // macro trigger

      const emitted = [];
      eventBus.subscribe('rules:commands:generated', (data) => emitted.push(data));

      // Emit a meso event - should not match macro rule
      eventBus.emit('music:metadata', makeLoopStartMetadata());

      expect(emitted).toHaveLength(0);
    });

    it('fires unconditional rules regardless of data values', () => {
      engine.loadRules([UNCONDITIONAL_ADD_RULE]);

      const emitted = [];
      eventBus.subscribe('rules:commands:generated', (data) => emitted.push(data));

      eventBus.emit('music:metadata', makeLoopStartMetadata());

      expect(emitted).toHaveLength(1);
      expect(emitted[0].commands[0].params.quantity).toBe(2);
    });

    it('does not fire disabled rules', () => {
      engine.loadRules([DISABLED_RULE]);

      const emitted = [];
      eventBus.subscribe('rules:commands:generated', (data) => emitted.push(data));

      eventBus.emit('music:metadata', makeNarrativeMetadata({ tension: 0.9 }));

      expect(emitted).toHaveLength(0);
    });

    it('fires multiple matching rules in one event, combining their commands', () => {
      engine.loadRules([SIMPLE_ADD_RULE, {
        ...SIMPLE_ADD_RULE,
        id: 'second_rule',
        actions: [
          { type: 'add_object', params: { objectType: 'basic_sphere', quantity: 1 } }
        ]
      }]);

      const emitted = [];
      eventBus.subscribe('rules:commands:generated', (data) => emitted.push(data));

      eventBus.emit('music:metadata', makeNarrativeMetadata({ tension: 0.9 }));

      expect(emitted).toHaveLength(1);
      expect(emitted[0].commands).toHaveLength(2);
    });

    it('includes the original metadata in the emitted payload', () => {
      engine.loadRules([UNCONDITIONAL_ADD_RULE]);

      const emitted = [];
      eventBus.subscribe('rules:commands:generated', (data) => emitted.push(data));

      const metadata = makeLoopStartMetadata({ id: 'drums' });
      eventBus.emit('music:metadata', metadata);

      expect(emitted[0].metadata).toBe(metadata);
    });
  });

  // -------------------------------------------------------------------------
  describe('setEnabled()', () => {
    it('suppresses all command generation when disabled', () => {
      engine.loadRules([UNCONDITIONAL_ADD_RULE]);
      engine.setEnabled(false);

      const emitted = [];
      eventBus.subscribe('rules:commands:generated', (data) => emitted.push(data));

      eventBus.emit('music:metadata', makeLoopStartMetadata());

      expect(emitted).toHaveLength(0);
    });

    it('resumes command generation when re-enabled', () => {
      engine.loadRules([UNCONDITIONAL_ADD_RULE]);
      engine.setEnabled(false);
      engine.setEnabled(true);

      const emitted = [];
      eventBus.subscribe('rules:commands:generated', (data) => emitted.push(data));

      eventBus.emit('music:metadata', makeLoopStartMetadata());

      expect(emitted).toHaveLength(1);
    });
  });

  // -------------------------------------------------------------------------
  describe('getStats()', () => {
    it('tracks metadataProcessed count correctly', () => {
      engine.loadRules([SIMPLE_ADD_RULE]);

      eventBus.emit('music:metadata', makeNarrativeMetadata({ tension: 0.9 }));
      eventBus.emit('music:metadata', makeNarrativeMetadata({ tension: 0.1 }));

      expect(engine.getStats().engine.metadataProcessed).toBe(2);
    });

    it('tracks commandsGenerated count correctly', () => {
      engine.loadRules([SIMPLE_ADD_RULE]);

      eventBus.emit('music:metadata', makeNarrativeMetadata({ tension: 0.9 }));

      expect(engine.getStats().engine.commandsGenerated).toBe(1);
    });
  });

  // -------------------------------------------------------------------------
  describe('dispose()', () => {
    it('stops processing events after disposal', () => {
      engine.loadRules([UNCONDITIONAL_ADD_RULE]);

      const emitted = [];
      eventBus.subscribe('rules:commands:generated', (data) => emitted.push(data));

      engine.dispose();
      eventBus.emit('music:metadata', makeLoopStartMetadata());

      expect(emitted).toHaveLength(0);
    });

    it('calling dispose() twice does not throw', () => {
      expect(() => {
        engine.dispose();
        engine.dispose();
      }).not.toThrow();
    });

    it('destroy() is a deprecated alias for dispose()', () => {
      const spy = vi.spyOn(engine, 'dispose');
      engine.destroy();
      expect(spy).toHaveBeenCalledTimes(1);
    });
  });
});
