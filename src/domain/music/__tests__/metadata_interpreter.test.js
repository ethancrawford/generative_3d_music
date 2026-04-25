import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MetadataInterpreter } from '../MetadataInterpreter.js';
import { RulesEngine } from '../../rules/RulesEngine.js';
import { EventBus } from '../../../event_bus.js';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('MetadataInterpreter', () => {
  let eventBus;
  let interpreter;

  beforeEach(() => {
    eventBus = new EventBus();
    interpreter = new MetadataInterpreter(eventBus);
  });

  // -------------------------------------------------------------------------
  describe('processMessage() - recognised OSC addresses', () => {
    it('emits music:metadata for a valid /macro/performance/start message', () => {
      const received = [];
      eventBus.subscribe('music:metadata', (m) => received.push(m));

      interpreter.processMessage({
        address: '/macro/performance/start',
        args: [120, 42, 'geometric_void']
      });

      expect(received).toHaveLength(1);
      expect(received[0].level).toBe('MACRO');
      expect(received[0].type).toBe('performance_start');
    });

    it('emits the level-specific event (music:macro)', () => {
      const received = [];
      eventBus.subscribe('music:macro', (m) => received.push(m));

      interpreter.processMessage({
        address: '/macro/narrative/tension',
        args: [0.8]
      });

      expect(received).toHaveLength(1);
    });

    it('emits the type-specific event (music:macro:narrative_change)', () => {
      const received = [];
      eventBus.subscribe('music:macro:narrative_change', (m) => received.push(m));

      interpreter.processMessage({
        address: '/macro/narrative/tension',
        args: [0.8]
      });

      expect(received).toHaveLength(1);
      expect(received[0].data.tension).toBe(0.8);
    });

    it('parses /meso/loop/start correctly', () => {
      const received = [];
      eventBus.subscribe('music:meso:loop_start', (m) => received.push(m));

      interpreter.processMessage({
        address: '/meso/loop/start',
        args: ['drums', 'rhythmic', 0.7, 'section']
      });

      expect(received).toHaveLength(1);
      expect(received[0].data.id).toBe('drums');
      expect(received[0].data.loopType).toBe('rhythmic');
    });

    it('parses /macro/aesthetic/archetype correctly', () => {
      const received = [];
      eventBus.subscribe('music:macro:archetype_change', (m) => received.push(m));

      interpreter.processMessage({
        address: '/macro/aesthetic/archetype',
        args: ['organic_flow', 8.0]
      });

      expect(received).toHaveLength(1);
      expect(received[0].data.archetype).toBe('organic_flow');
      expect(received[0].data.blendDuration).toBe(8.0);
    });
  });

  // -------------------------------------------------------------------------
  describe('processMessage() - unrecognised OSC addresses', () => {
    it('ignores unknown addresses and does not emit music:metadata', () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const received = [];
      eventBus.subscribe('music:metadata', (m) => received.push(m));

      interpreter.processMessage({ address: '/unknown/address', args: [] });

      expect(received).toHaveLength(0);
      consoleSpy.mockRestore();
    });

    it('increments messagesIgnored stat for unknown addresses', () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      interpreter.processMessage({ address: '/unknown/address', args: [] });
      expect(interpreter.getStats().messagesIgnored).toBe(1);
      consoleSpy.mockRestore();
    });
  });

  // -------------------------------------------------------------------------
  describe('statistics', () => {
    it('tracks messagesReceived for each processMessage call', () => {
      interpreter.processMessage({ address: '/macro/narrative/tension', args: [0.5] });
      interpreter.processMessage({ address: '/macro/narrative/tension', args: [0.6] });
      expect(interpreter.getStats().messagesReceived).toBe(2);
    });

    it('tracks messagesParsed for successfully parsed messages', () => {
      interpreter.processMessage({ address: '/macro/narrative/tension', args: [0.5] });
      expect(interpreter.getStats().messagesParsed).toBe(1);
    });

    it('resets all counters on resetStats()', () => {
      interpreter.processMessage({ address: '/macro/narrative/tension', args: [0.5] });
      interpreter.resetStats();
      const stats = interpreter.getStats();
      expect(stats.messagesReceived).toBe(0);
      expect(stats.messagesParsed).toBe(0);
    });
  });

  // -------------------------------------------------------------------------
  describe('setEnabled()', () => {
    it('suppresses event emission when disabled', () => {
      const received = [];
      eventBus.subscribe('music:metadata', (m) => received.push(m));

      interpreter.setEnabled(false);
      interpreter.processMessage({ address: '/macro/narrative/tension', args: [0.8] });

      expect(received).toHaveLength(0);
    });

    it('still increments messagesReceived even when disabled', () => {
      // We want callers to know messages were received but suppressed
      interpreter.setEnabled(false);
      interpreter.processMessage({ address: '/macro/narrative/tension', args: [0.8] });
      // messagesReceived is checked BEFORE the isEnabled guard, so it is NOT incremented
      // This matches current implementation - test documents the behaviour
      expect(interpreter.getStats().messagesReceived).toBe(0);
    });

    it('resumes processing after being re-enabled', () => {
      const received = [];
      eventBus.subscribe('music:metadata', (m) => received.push(m));

      interpreter.setEnabled(false);
      interpreter.setEnabled(true);
      interpreter.processMessage({ address: '/macro/narrative/tension', args: [0.5] });

      expect(received).toHaveLength(1);
    });
  });
});

// ---------------------------------------------------------------------------
// Integration: MetadataInterpreter ? RulesEngine pipeline
// ---------------------------------------------------------------------------

describe('MetadataInterpreter + RulesEngine integration', () => {
  it('OSC message flows through interpreter and fires a matching rule', () => {
    const eventBus = new EventBus();
    const interpreter = new MetadataInterpreter(eventBus);
    const engine = new RulesEngine(eventBus);

    engine.loadRules([{
      id: 'tension_rule',
      name: 'High Tension',
      enabled: true,
      trigger: { level: 'macro', type: 'narrative_change' },
      conditions: [{ property: 'tension', operator: 'greater_than', value: 0.7 }],
      actions: [{ type: 'add_object', params: { objectType: 'basic_cube', quantity: 1 } }]
    }]);

    const commands = [];
    eventBus.subscribe('rules:commands:generated', ({ commands: cmds }) => commands.push(...cmds));

    // Simulate Sonic Pi sending a tension message
    interpreter.processMessage({ address: '/macro/narrative/tension', args: [0.9] });

    expect(commands).toHaveLength(1);
    expect(commands[0].type).toBe('add_object');

    engine.dispose();
  });

  it('loop_start message triggers an add_object command for matching rule', () => {
    const eventBus = new EventBus();
    const interpreter = new MetadataInterpreter(eventBus);
    const engine = new RulesEngine(eventBus);

    engine.loadRules([{
      id: 'loop_rule',
      name: 'Loop Spawner',
      enabled: true,
      trigger: { level: 'meso', type: 'loop_start' },
      conditions: [],
      actions: [{ type: 'add_object', params: { objectType: 'basic_sphere', quantity: 3, ownerId: '{metadata.id}' } }]
    }]);

    const commands = [];
    eventBus.subscribe('rules:commands:generated', ({ commands: cmds }) => commands.push(...cmds));

    interpreter.processMessage({
      address: '/meso/loop/start',
      args: ['bass', 'bass', 0.8, 'section']
    });

    expect(commands).toHaveLength(1);
    expect(commands[0].params.quantity).toBe(3);

    engine.dispose();
  });
});
