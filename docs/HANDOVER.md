# Project Handover Documentation

**Project**: Generative 3D Music
**Status**: Generative Visual System mostly complete
**Date**: March 2026
**Next Developer**: [To be assigned]

---

## Executive Summary

This project is a **generative sound and visuals system** that creates 3D visualizations in response to musical metadata from Sonic Pi or other OSC-compatible software. The complete generative visuals pipeline has been implemented (Weeks 1-5), enabling live coding performances where music automatically generates accompanying visuals.

**Current State**: Fully functional generative visuals system with archetype-based scene management. Generative sound instructions from placed 3D objects is incomplete. Previous app iteration contained concept of two modes, 'user' and 'generative' which did not fully represent the intended features. ('User' is more like 'human as visuals artist, system generates music instructions' - this is currently on hold - and 'Generative' is more like 'human as musician, system generates visuals' (current focus)).
**Primary Use Case**: Live Sonic Pi performances where the artist and generative system work in tandem: the artist can live code music and the system generates visuals from accompanying manually specified metadata based on rules, or the artist can select and place 3D objects on the canvas and the system generates music metadata and sends to the music software (currently Sonic Pi) for interpretation and translation into music performance.
**Technology**: Three.js, JavaScript (ESM), WebSocket, OSC

---

## What's Working Now

### ✅ Complete Features

1. **Musical Metadata Pipeline** (Week 1)
   - OSC messages → Rich domain objects (MACRO/MESO/MICRO levels)
   - Event-driven architecture
   - Type-safe metadata parsing

2. **Rules Engine** (Week 2)
   - JSON-defined rules (user-editable)
   - Metadata → Visual command generation
   - 7 default rules covering common scenarios
   - Rule library with indexing for fast lookup

3. **Object Library** (Week 3)
   - 5+ primitive objects with rich metadata
   - Queryable by tags, category, archetype affinity
   - Emotional qualities and placement preferences
   - Support for both palette-driven and fixed-color objects

4. **Scene Director** (Week 4)
   - 3 scene archetypes (Geometric Void, Organic Flow, Kinetic Narrative)
   - Smooth archetype transitions with configurable duration
   - Palette and lighting mood management
   - Narrative state tracking (tension, energy, emotion)

5. **Procedural Generation** (Week 5)
   - Commands → Actual 3D objects in scene
   - 3 placement algorithms (grid, scatter, radial)
   - Object ownership tracking (linked to musical loops)
   - Automatic object removal when loops stop

### 🔧 Implemented but Not Currently Used

- **Client-Server Architecture**: Full network protocol and authoritative server
  - Currently configured for standalone mode only
  - Could be re-enabled for multi-user scenarios

---

## Architecture Overview

### Generative Visual Pipeline

```
Sonic Pi (OSC Messages)
    ↓
OSCSystem → MetadataInterpreter
    ↓
(music:metadata events)
    ↓
RulesEngine → RuleEvaluator
    ↓
(rules:commands:generated events)
    ↓
SceneDirector (filters/modifies commands)
    ↓
ProceduralGenerationSystem
    ↓
ECS Entities Created/Removed
    ↓
Three.js Renderer
```

### Domain-Driven Design

The system follows DDD principles with clear bounded contexts:

- **Music Context** (`src/domain/music/`): OSC → Metadata
- **Rules Context** (`src/domain/rules/`): Metadata → Commands
- **Visual Context** (`src/domain/visual/`): Commands → Objects

Each domain is isolated with anti-corruption layers between them.

### Key Design Patterns

- **Event Bus**: Decoupled communication (EventBus)
- **Repository Pattern**: ObjectLibrary, RuleLibrary
- **Strategy Pattern**: Placement algorithms
- **Factory Pattern**: Object creation
- **Service Pattern**: SceneDirector, RulesEngine, MetadataInterpreter

---

## Code Organization

### Critical Files

**Entry Points**:
- `src/main.js` - Application initialization, system wiring

**Domain Logic**:
- `src/domain/music/MetadataInterpreter.js` - OSC message parsing
- `src/domain/rules/RulesEngine.js` - Rule evaluation orchestration
- `src/domain/visual/SceneDirector.js` - Scene state management
- `src/domain/visual/ObjectLibrary.js` - Object repository

**ECS Systems**:
- `src/ecs/systems/procedural_generation_system.js` - Command execution
- `src/ecs/systems/osc_system.js` - OSC communication

**Configuration**:
- `src/domain/rules/default-rules.json` - Rule definitions
- `src/domain/visual/object-library.json` - Object definitions
- `src/domain/visual/archetype-definitions.json` - Archetype configs
- `config/default.js` - Application configuration

**Development Tools**:
- `src/dev/MockOSCSender.js` - Test OSC messages without Sonic Pi
- `src/dev/MetadataLogger.js` - Debug metadata flow

### File Structure

```
src/
├── domain/                    # Domain-driven modules
│   ├── music/                  # Music metadata domain
│   ├── rules/                  # Rules engine domain
│   └── visual/                 # Visual generation domain
│       ├── placement/          # Placement algorithms
│       ├── VisualCommand.js
│       ├── ObjectLibrary.js
│       ├── SceneDirector.js
│       └── *.json             # Configuration files
├── ecs/
│   ├── systems/
│   │   ├── procedural_generation_system.js  # NEW
│   │   └── osc_system.js                    # MODIFIED
│   └── components/
│       └── object_ownership.js              # NEW
├── dev/                        # Development tools
└── main.js                     # Application entry
```

---

## OSC Protocol

### Message Hierarchy

**MACRO** (Rare, ~30-60s intervals):
- Performance structure: `/macro/performance/start`, `/macro/section/begin`
- Aesthetics: `/macro/aesthetic/archetype`, `/macro/aesthetic/palette`
- Narrative: `/macro/narrative/tension`, `/macro/narrative/energy`

**MESO** (Moderate, ~4-16 beats):
- Loops: `/meso/loop/start`, `/meso/loop/stop`
- Phrases: `/meso/phrase/begin`, `/meso/phrase/end`
- Texture: `/meso/texture/change`, `/meso/harmony/shift`

**MICRO** (Frequent, per beat/note):
- Not yet implemented (Phase 2)
- Planned: `/micro/beat/trigger`, `/micro/note/on`

### Example Sonic Pi Code

```ruby
use_bpm 120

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

# Change scene archetype
osc "/macro/aesthetic/archetype", "organic_flow", 8.0
```

---

## Testing & Development

### Console Testing

Development tools are exposed on `window` for easy testing:

```javascript
// Mock OSC sender
mockOSC.performanceStart({ tempo: 120, seed: 42, archetype: 'geometric_void' });
mockOSC.loopStart({ id: 'drums', loopType: 'rhythmic', intensity: 0.7 });
mockOSC.narrativeTension(0.8);
mockOSC.changeArchetype({ archetype: 'organic_flow', blendDuration: 8.0 });
await mockOSC.runSimpleSequence();

// Check system stats
rulesEngine.getStats();
sceneDirector.getState();
proceduralGenSystem.getStats();
objectLibrary.getStats();

// Metadata logging
metadataLogger.getEvents();
metadataLogger.exportEventsJSON();
```

### Important Configuration

In `config/default.js`, ensure:
```javascript
network: {
  mode: 'standalone'  // Not 'client' or 'server'
}

osc: {
  bridge: {
    inputPort: 9000   // Sonic Pi sends here (NOT 8080)
  }
}

scene: {
  defaultArchetype: 'geometric_void',
  defaultPalette: [...]
}
```

### Running the System

```bash
# Start everything (client + OSC bridge)
yarn dev

# Then in Sonic Pi:
use_osc "localhost", 9000
osc "/macro/performance/start", 120, 42, "geometric_void"
```

---

## What Needs Implementation

### Priority 1: Despawn Animations (High Impact)

**Current State**: Objects disappear instantly when loops stop
**Goal**: Graceful removal with animations

**Implementation**:
1. Create despawn animation system or extend ProceduralGenerationSystem
2. Support multiple strategies: fade_out, shrink, fall_over, dissolve
3. Use `object.despawnOptions` from metadata
4. Respect `duration` parameter from OSC messages

**Estimated Effort**: ~1 week
**Impact**: Major visual improvement

**Files to Modify**:
- `src/ecs/systems/procedural_generation_system.js`
  - Update `_executeRemoveObject()` to trigger animations instead of instant removal
- Consider creating `src/ecs/systems/despawn_animation_system.js`

**Approach**:
```javascript
// In ProceduralGenerationSystem
_executeRemoveObject(params, metadata) {
  // Find entities
  // Instead of: world.removeEntity(entity)
  // Do: entity.addComponent(new DespawnAnimation(strategy, duration))
  // Let DespawnAnimationSystem handle the visual effect over time
}
```

### Priority 2: Model Loading (.glb files)

**Current State**: Only primitive shapes (cubes, spheres, etc.)
**Goal**: Load and display GLTF/GLB models

**Implementation**:
1. Add GLTFLoader to project
2. Implement model loading in ProceduralGenerationSystem
3. Handle caching (load once, instantiate many times)
4. Apply palette colors to model materials
5. Add model entries to `object-library.json`

**Estimated Effort**: ~2 weeks
**Impact**: Much richer visual vocabulary

**Files to Modify**:
- `src/ecs/systems/procedural_generation_system.js`
  - Update `_createObjectEntity()` to handle `type: 'model'`
- `src/domain/visual/ObjectLibrary.js`
  - Add model loading/caching logic

**Example object-library.json entry**:
```json
{
  "id": "tree_oak_simple",
  "name": "Simple Oak Tree",
  "type": "model",
  "category": "organic",
  "tags": ["organic", "natural", "tree"],
  "model": {
    "path": "/assets/models/tree_oak_simple.glb",
    "scale": 1.0
  },
  "archetypeAffinity": {
    "geometric_void": 0.1,
    "organic_flow": 1.0,
    "kinetic_narrative": 0.6
  },
  ...
}
```

### Priority 3: Camera Choreography

**Current State**: Static camera controlled by user
**Goal**: Automated camera movement based on scene state

**Implementation**:
1. Create CameraChoreographySystem
2. Read archetype `cameraStyle` preferences
3. Implement strategies: static, slow_orbit, following, focusing
4. Smooth transitions between camera states
5. React to tension/energy for dynamic movement

**Estimated Effort**: ~1-2 weeks
**Impact**: More engaging for audiences

**Files to Create**:
- `src/ecs/systems/camera_choreography_system.js`

**Integration**:
- SceneDirector provides camera style preferences
- System updates camera position/target each frame
- Consider creating CameraState component

### Priority 4: More Placement Algorithms

**Current State**: Grid, scatter, radial
**Goal**: More sophisticated patterns

**Ideas**:
- Spiral patterns (for building tension)
- Wave/sine distributions (rhythmic)
- Foreground/midground/background composition
- Fractal arrangements
- Path-based placement (objects along a curve)

**Estimated Effort**: ~1 week
**Impact**: More visual variety

**Files to Add**:
- `src/domain/visual/placement/SpiralPlacement.js`
- `src/domain/visual/placement/WavePlacement.js`
- etc.

**Registration**:
- Update `PlacementAlgorithmManager.js` to register new algorithms

---

## Known Issues & Limitations

### Current Limitations

1. **No despawn animations**: Objects disappear instantly
2. **Primitive shapes only**: No model loading yet
3. **Static camera**: User controls camera manually
4. **Limited placement variety**: Only 3 algorithms
5. **No object behaviors**: Objects are static (no rotation, floating, etc.)
6. **MICRO messages not implemented**: Only MACRO/MESO currently used

### Technical Debt

1. **Visual Mode partially broken**: Focus has shifted to Musical Mode, Visual Mode (user placing objects) may have regressions
2. **Network mode unused**: Client-server architecture exists but hasn't been tested with generative system
3. **No persistence**: Can't save/load scenes or rules
4. **Limited error recovery**: If OSC bridge disconnects, requires reload

### Performance Considerations

- System tested with ~100 objects on modern GPU (4070/M4)
- No LOD (level of detail) system yet
- No object pooling (creates new geometries each time)
- Complexity management framework exists but not used

---

## Design Decisions & Rationale

### Why Domain-Driven Design?

**Decision**: Organize code by domain (Music, Rules, Visual) rather than by technical layer
**Rationale**:
- Clear boundaries between concerns
- Easy to understand data flow
- Can evolve each domain independently
- Anti-corruption layers prevent tight coupling

### Why Suggestive (not Strict) Archetype Filtering?

**Decision**: Archetypes use affinity scores (0-1) rather than hard exclusions
**Rationale**:
- Rules maintain flexibility
- Can intentionally place "wrong" objects for contrast
- More variety without losing coherence
- Archetype affinity >= 0.6 = "good fit", but lower affinity objects can still appear

### Why Separate Rules from ECS?

**Decision**: Rules engine is a service, not an ECS system
**Rationale**:
- Rules are event-driven (not frame-based)
- Rules are global (not entity-specific)
- Rules should be user-editable (JSON, not code)
- Domain logic separate from simulation runtime

Note: There ARE ECS components/systems for entity-entity interaction rules (stubs exist), which is different from global generative rules.

### Why Three Levels of OSC Messages?

**Decision**: MACRO/MESO/MICRO hierarchy
**Rationale**:
- Different update frequencies (rare/moderate/frequent)
- Different visual impacts (scene-wide/object groups/individual objects)
- Can throttle MICRO messages under load without losing narrative
- Maps naturally to musical structure (sections/phrases/notes)

### Color Mode: Palette vs Fixed

**Decision**: Objects can specify `colorMode: 'palette'` or `'fixed'`
**Rationale**:
- Most objects adapt to scene palette (coherence)
- Some objects need fixed colors (indicators, special meaning)
- User requested this explicitly

---

## Common Tasks Guide

### Adding a New Rule

1. Edit `src/domain/rules/default-rules.json`
2. Add rule object with:
   - `id`, `name`, `description`
   - `trigger`: { level, type }
   - `conditions`: array of property checks
   - `actions`: array of commands
3. Reload page - RulesEngine loads on startup
4. Test with `rulesEngine.getRuleLibrary().getAllRules()`

Example:
```json
{
  "id": "high_energy_large_objects",
  "name": "High Energy → Larger Objects",
  "trigger": { "level": "macro", "type": "narrative_change" },
  "conditions": [
    { "property": "energy", "operator": "greater_than", "value": 0.7 }
  ],
  "actions": [
    {
      "type": "modify_object",
      "params": {
        "property": "scale",
        "value": 1.5
      }
    }
  ]
}
```

### Adding a New Object

1. Edit `src/domain/visual/object-library.json`
2. Add object with all required metadata
3. Set `archetypeAffinity` scores for each archetype
4. Add descriptive `tags` for rule filtering
5. Reload page
6. Test with `objectLibrary.getObject('your_object_id')`

### Adding a New Archetype

1. Edit `src/domain/visual/archetype-definitions.json`
2. Define archetype properties
3. Update existing object-library entries with affinity scores for new archetype
4. Reload page
5. Test with `sceneDirector.changeArchetype('your_archetype', 8.0)`

### Adding a Placement Algorithm

1. Create `src/domain/visual/placement/YourAlgorithm.js`
2. Extend `PlacementAlgorithm` base class
3. Implement `generate(params)` method
4. Register in `PlacementAlgorithmManager` constructor
5. Use in rules with `"placement": "your_algorithm"`

---

## Development Workflow

### Typical Development Session

```bash
# 1. Start development server
yarn dev

# 2. Open browser to http://localhost:3000

# 3. Open browser console

# 4. Test with mock OSC
mockOSC.runSimpleSequence()

# 5. Check for errors in console

# 6. Make code changes

# 7. Browser auto-reloads (Vite HMR)

# 8. Test again
```

### Debugging Tips

**Enable metadata logging**:
```javascript
metadataLogger.setEnabled(true);
mockOSC.loopStart({ id: 'test', loopType: 'rhythmic', intensity: 0.7 });
metadataLogger.getEvents();  // See what metadata was generated
```

**Check rule evaluation**:
```javascript
rulesEngine.getStats();
// { engine: { metadataProcessed: 5, rulesEvaluated: 12, commandsGenerated: 3 } }
```

**Inspect scene state**:
```javascript
sceneDirector.getState();
// Shows current archetype, tension, energy, palette, etc.
```

**Count objects**:
```javascript
Array.from(world.entities).filter(e => e.hasComponent(ObjectOwnership)).length;
```

**Check which objects are owned by a loop**:
```javascript
Array.from(world.entities)
  .filter(e => e.hasComponent(ObjectOwnership))
  .map(e => {
    const ownership = e.getComponent(ObjectOwnership);
    return { entityId: e.id, ownerId: ownership.ownerId };
  });
```

### Common Gotchas

1. **Network mode must be 'standalone'**: Check `config/default.js`
2. **OSC port is 9000 not 8080**: Sonic Pi sends to port 9000
3. **World must be running**: Check `stateStore.getState().worldRunning === true`
4. **Case-sensitive archetype names**: 'geometric_void' not 'Geometric_Void'
5. **Scene Director needs update calls**: Transitions won't progress without frame updates

---

## Resources for Next Developer

### Essential Reading

1. This document (HANDOVER.md)
2. `docs/DEVELOPMENT.md` - Developer guide
3. `docs/cleanup_lifecycle.md` - Resource management
4. `README.md` - Setup and basic usage
5. `generative-3d-music-description.md` - Original concept

### Code Examples

**Complete working examples** in `src/dev/MockOSCSender.js`:
- `runSimpleSequence()` - Full performance simulation
- `testControlMessages()` - Basic object manipulation
- Individual message methods with good defaults

**Rule examples** in `src/domain/rules/default-rules.json`

**Object examples** in `src/domain/visual/object-library.json`

### External Documentation

- [Three.js Docs](https://threejs.org/docs/)
- [OSC Specification](http://opensoundcontrol.org/spec-1_0)
- [Sonic Pi Tutorial](https://sonic-pi.net/tutorial.html)
- [Domain-Driven Design](https://martinfowler.com/bliki/DomainDrivenDesign.html)

---

## Questions & Answers

### Q: Why isn't Visual Mode working properly?
A: Development focus shifted to Musical Mode (Sonic Pi → visuals). Visual Mode (user → OSC) may have regressions. It can be fixed but wasn't the priority.

### Q: Can this work without Sonic Pi?
A: Yes! Use `mockOSC` in the browser console to send test messages. Any OSC-compatible software can work if configured correctly.

### Q: Why is network mode implemented but unused?
A: Originally planned for multi-user interaction. May be useful later for audience participation. Currently everything runs in standalone mode.

### Q: How do I change the starting archetype?
A: Either edit `config/default.js` → `scene.defaultArchetype`, OR send it in the first OSC message: `/macro/performance/start 120 42 "organic_flow"`

### Q: Can rules be edited while running?
A: Currently no - rules are loaded at startup. Would need to implement hot-reloading or a rule editor UI.

### Q: What happens if Sonic Pi disconnects?
A: Objects stay in place. OSC bridge will log disconnection. Send messages again and it should work. May need page reload if bridge crashes.

### Q: Are there any automated tests?
A: Existing tests cover core ECS, networking, error handling. Generative system is tested manually via console. Adding automated tests would be valuable.

---

## Contact & Handover

**Original Developer**: [Your name/contact]
**Handover Date**: [Date]
**Project Repository**: [Repository URL if applicable]

### Handover Checklist

- [ ] Next developer has repository access
- [ ] Next developer can run `yarn dev` successfully
- [ ] Next developer has tested `mockOSC.runSimpleSequence()`
- [ ] Next developer has Sonic Pi installed (optional but recommended)
- [ ] Next developer has read this document
- [ ] Next developer has read DEVELOPMENT.md
- [ ] Questions answered

### First Tasks for Next Developer

1. Run the system and familiarize yourself with console tools
2. Read through the domain code (`src/domain/`)
3. Try modifying a rule in `default-rules.json`
4. Try adding an object to `object-library.json`
5. Attempt implementing simple despawn fade animation
6. Review Priority 1 tasks in this document

---

**Good luck with the project! The foundation is solid and ready for exciting enhancements.** 🎵✨
