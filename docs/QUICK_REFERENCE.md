# Quick Reference Guide

Fast reference for common tasks and commands.

---

## Starting the System

```bash
yarn dev              # Start client, server + OSC bridge
```

Browser console will show:
```
DEVELOPMENT MODE: Mock OSC Sender Available
```

---

## Console Commands

### Testing OSC Messages

```javascript
// Simple test
mockOSC.performanceStart();
mockOSC.loopStart({ id: 'drums', loopType: 'rhythmic', intensity: 0.7 });
mockOSC.loopStop({ id: 'drums', despawn: 'gradual', duration: 3.0 });

// Full sequence
await mockOSC.runSimpleSequence();

// Archetype changes
mockOSC.archetypeChange({ archetype: 'organic_flow', blendDuration: 8.0 });

// Narrative changes
mockOSC.narrativeTension(0.8);
mockOSC.narrativeEnergy(0.6);
```

### Checking System State

```javascript
// Scene state
sceneDirector.getState();

// Rules engine stats
rulesEngine.getStats();

// Object generation stats
proceduralGenSystem.getStats();

// Object library info
objectLibrary.getStats();

// All rules
rulesEngine.getRuleLibrary().getAllRules();

// All objects
objectLibrary.getAllObjects();
```

### Debugging

```javascript
// Enable metadata logging
metadataLogger.setEnabled(true);

// View logged events
metadataLogger.getEvents();

// Export as JSON
metadataLogger.exportEventsJSON();

// Count entities
world.entities.size;

// Count owned objects
Array.from(world.entities).filter(e => e.hasComponent(ObjectOwnership)).length;
```

---

## Sonic Pi Quick Start

```ruby
use_bpm 120
use_osc "localhost", 9000

# Start performance
osc "/macro/performance/start", 120, 42, "geometric_void"

live_loop :drums do
  # Spawn objects
  osc "/meso/loop/start", "drums", "rhythmic", 0.8, "section"

  16.times do
    sample :drum_heavy_kick
    sleep 0.5
  end

  # Remove objects
  osc "/meso/loop/stop", "drums", "gradual", 3.0
  stop
end
```

---

## OSC Message Quick Reference

### MACRO Messages

```
/macro/performance/start <tempo> <seed> <archetype>
/macro/section/begin <name> <archetype> <tension>
/macro/section/transition <from> <to> <duration>
/macro/aesthetic/archetype <archetype> <blendDuration>
/macro/aesthetic/palette <color1> <color2> ...
/macro/narrative/tension <0.0-1.0>
/macro/narrative/energy <0.0-1.0>
/macro/narrative/emotion <string>
```

### MESO Messages

```
/meso/loop/start <id> <type> <intensity> <persistence>
/meso/loop/stop <id> <despawn> <duration>
/meso/phrase/begin <id> <character> <harmony> <durationBeats>
/meso/phrase/end <id>
/meso/texture/change <density> <brightness>
/meso/harmony/shift <quality> <tension>
```

---

## File Locations

### Configuration
- `config/default.js` - Main config
- `src/domain/rules/default-rules.json` - Rules
- `src/domain/visual/object-library.json` - Objects
- `src/domain/visual/archetype-definitions.json` - Archetypes

### Key Systems
- `src/ecs/systems/procedural_generation_system.js` - Command execution
- `src/ecs/systems/osc_system.js` - OSC communication
- `src/domain/visual/SceneDirector.js` - Scene management
- `src/domain/rules/RulesEngine.js` - Rule evaluation

### Documentation
- `docs/HANDOVER.md` - Complete handover guide
- `docs/DEVELOPMENT.md` - Developer guide
- `README.md` - Setup and usage
- `docs/cleanup_lifecycle.md` - Resource management

---

## Common Issues

### Objects Don't Appear
- Check network mode: `config/default.js` → `network.mode: 'standalone'`
- Check world running: `stateStore.getState().worldRunning`
- Check console for errors

### OSC Messages Not Received
- Verify OSC bridge running (started with `yarn dev`)
- Check Sonic Pi sending to port 9000
- Look for "OSC message" logs in console

### Archetype Transitions Don't Work
- Ensure world is running
- Wait full transition duration
- Check `sceneDirector.isTransitioning()`

### Browser Console Shows Errors
- Check import paths (ESM requires .js extensions)
- Verify all JSON files are valid
- Check network tab for failed resources

---

## Archetypes

### geometric_void
- Monochromatic, precise, minimalist
- Grid placement
- Sharp geometric objects
- Static camera

### organic_flow
- Earth tones, flowing, natural
- Scatter placement
- Smooth organic objects
- Slow orbit camera

### kinetic_narrative
- Vibrant, dynamic, story-driven
- Mixed placement
- All object types welcome
- Active camera

---

## Object Types

### Primitives (Available Now)
- `cube_basic`
- `sphere_basic`
- `cylinder_basic`
- `cone_basic`
- `torus_basic`

### Models (When Implemented)
- Will support .glb files
- Define in `object-library.json`

---

## Placement Algorithms

- `grid` - Ordered grid pattern
- `scatter` - Random distribution with spacing
- `radial` - Circle around center point

---

## Development Workflow

1. Make code changes
2. Browser auto-reloads (Vite HMR)
3. Test in console: `mockOSC.runSimpleSequence()`
4. Check for errors
5. Repeat

---

## Getting Help

1. Check `docs/HANDOVER.md` for detailed info
2. Check `docs/DEVELOPMENT.md` for examples
3. Search codebase for similar patterns
4. Use console tools to inspect state
5. Check browser console for errors

---

**Remember**: The system is event-driven. OSC → Metadata → Rules → Commands → Objects
