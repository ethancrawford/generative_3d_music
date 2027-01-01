# Developer Guide

This guide provides practical examples and patterns for working with the Generative 3D Music codebase.

---

## Quick Start

```bash
# Install dependencies
pnpm install

# Start development server (includes OSC bridge)
pnpm dev

# Open browser to http://localhost:3000
# Open browser console (F12)

# Test the system
mockOSC.runSimpleSequence()
```

---

## Architecture Patterns

### Event-Driven Communication

The system uses EventBus for decoupled communication between subsystems:

```javascript
// Emit an event
eventBus.emit('music:metadata', metadata);

// Subscribe to events
const unsubscribe = eventBus.subscribe('music:metadata', (metadata) => {
  console.log('Received metadata:', metadata);
});

// Clean up when done
unsubscribe();
```

**Best Practice**: Always store unsubscribe functions and call them in `dispose()` or `destroy()` methods.

### Domain-Driven Design

Code is organized by domain, not technical layer:

```
domain/
├── music/          # Musical metadata concerns
├── rules/          # Rule evaluation concerns
└── visual/         # Visual generation concerns
```

**Key Principle**: Each domain is self-contained with its own models, services, and repositories.

### ECS (Entity-Component-System)

Entities are containers, Components are data, Systems are logic:

```javascript
// Create an entity
const entity = world.createEntity();

// Add components (pure data)
entity.addComponent(new Transform(0, 5, 0));
entity.addComponent(new ThreeMesh());
entity.addComponent(new ObjectOwnership('drums', 'section'));

// Systems process entities with required components
class MySystem extends System {
  static get requiredComponents() {
    return [Transform, ThreeMesh];
  }
  
  update(deltaTime) {
    for (const entity of this.entities) {
      // Process each entity that has both components
      const transform = entity.getComponent(Transform);
      const mesh = entity.getComponent(ThreeMesh);
      // ... do something
    }
  }
}
```

---

## Common Development Tasks

### Adding a New Visual Command Type

1. **Define the command** in `src/domain/visual/VisualCommand.js`:

```javascript
export class MyNewCommand extends VisualCommand {
  static create({ param1, param2 }) {
    return new VisualCommand('my_new_command', {
      param1,
      param2
    });
  }
}
```

2. **Register in RuleEvaluator** (`src/domain/rules/RuleEvaluator.js`):

```javascript
constructor() {
  this.commandFactories = new Map([
    // ... existing commands
    ['my_new_command', MyNewCommand]
  ]);
}
```

3. **Implement in ProceduralGenerationSystem** (`src/ecs/systems/procedural_generation_system.js`):

```javascript
_executeCommand(command, metadata) {
  switch (command.type) {
    // ... existing cases
    case 'my_new_command':
      this._executeMyNewCommand(command.params, metadata);
      break;
  }
}

_executeMyNewCommand(params, metadata) {
  const { param1, param2 } = params;
  // Implement the command logic
}
```

4. **Use in rules** (`src/domain/rules/default-rules.json`):

```json
{
  "id": "example_rule",
  "trigger": { "level": "meso", "type": "loop_start" },
  "actions": [
    {
      "type": "my_new_command",
      "params": {
        "param1": "value1",
        "param2": "{metadata.someProperty}"
      }
    }
  ]
}
```

### Creating a Custom Placement Algorithm

1. **Create the algorithm** in `src/domain/visual/placement/`:

```javascript
// MyPlacement.js
import * as THREE from 'three';
import { PlacementAlgorithm } from './PlacementAlgorithm.js';

export class MyPlacement extends PlacementAlgorithm {
  generate(params) {
    const { quantity = 1, region } = params;
    const center = region?.center || new THREE.Vector3(0, 1, 0);
    const myCustomParam = region?.myCustomParam || 5.0;

    const positions = [];
    
    for (let i = 0; i < quantity; i++) {
      // Your custom positioning logic
      const x = center.x + (Math.random() - 0.5) * myCustomParam;
      const y = center.y;
      const z = center.z + (Math.random() - 0.5) * myCustomParam;
      
      positions.push(new THREE.Vector3(x, y, z));
    }

    return positions;
  }
}
```

2. **Register** in `PlacementRegistry.js`:

```javascript
import { MyPlacement } from './MyPlacement.js';

constructor() {
  this.algorithms = new Map([
    // ... existing algorithms
    ['my_algorithm', new MyPlacement()]
  ]);
}
```

3. **Use in rules** or archetype definitions:

```json
{
  "placementStyle": "my_algorithm",
  "placementParams": {
    "myCustomParam": 10.0
  }
}
```

### Adding a New Scene Archetype

1. **Define archetype** in `src/domain/visual/archetype-definitions.json`:

```json
{
  "name": "my_new_archetype",
  "description": "Description of visual style",
  "objectPreferences": {
    "preferredTags": ["tag1", "tag2"],
    "excludedTags": ["tag3"],
    "minAffinity": 0.6
  },
  "defaultPalette": ["#color1", "#color2", "#color3"],
  "lightingMood": "dramatic",
  "placementStyle": "scatter",
  "placementParams": {
    "radius": 15.0
  },
  "cameraStyle": "slow_orbit",
  "transitionStyle": "cross_fade",
  "defaultTransitionDuration": 10.0
}
```

2. **Update object affinities** in `object-library.json`:

```json
{
  "id": "cube_basic",
  "archetypeAffinity": {
    "geometric_void": 1.0,
    "organic_flow": 0.2,
    "kinetic_narrative": 0.5,
    "my_new_archetype": 0.7  // Add affinity score
  }
}
```

3. **Test**:

```javascript
sceneDirector.changeArchetype('my_new_archetype', 8.0);
```

### Adding Objects to the Library

1. **For procedural objects** in `object-library.json`, whose geometry is
   generated when they're created. All the primitives work this way:

```json
{
  "id": "my_shape",
  "name": "My Shape",
  "type": "procedural",
  "category": "geometric",
  "tags": ["custom", "special"],
  "colorMode": "palette",
  "emotionalQualities": {
    "calming": 0.5,
    "tense": 0.5,
    "chaotic": 0.3,
    "ordered": 0.8
  },
  "archetypeAffinity": {
    "geometric_void": 0.9,
    "organic_flow": 0.3,
    "kinetic_narrative": 0.6
  },
  "despawnOptions": ["fade_out", "shrink"],
  "generator": "cube",
  "params": { "width": [1, 3], "cornerRadius": 0.2 },
  "snapPoints": [{ "role": "top" }, { "point": "left", "role": "port" }],
  "spawning": {
    "cost": "low",
    "duration": 0.4,
    "defaultScale": 1.0
  }
}
```

- `generator`: a name in `procedural/PartGeneratorRegistry.js`. Each generator
  lists its `parameters` (with their limits) and its `points`.
- `params`: a fixed number or a `[min, max]` range each. Anything left out uses
  the generator's default, which for primitives is the size in
  `config/default.js`. An assembly blueprint slot can have `params` too,
  which replace the library entry's one by one.
- `snapPoints`: which of the generator's points to use, and their blueprint
  roles. Add `point` when the two differ: `{ "point": "left", "role": "port" }`.
- `material`: any `MeshStandardMaterial` properties. Leave it out for the
  primitives' look: translucent, in a palette or random colour.

The generators are `cube`, `sphere`, `cylinder`, `cone`, `torus`, `rounded_box`
and `coil_pipe`. Cylinders and cones with 8 `segments` or fewer get flat sides,
making prisms and pyramids.

To add a generator, extend `PartGenerator` and add it to the registry. Work out
the snap points from the same numbers as the geometry, so joints stay exact.

2. **For models** (when model loading is implemented):

```json
{
  "id": "tree_oak",
  "name": "Oak Tree",
  "type": "model",
  "category": "organic",
  "tags": ["tree", "natural", "grounded"],
  "colorMode": "palette",
  "model": {
    "path": "/assets/models/tree_oak.glb",
    "scale": 1.0
  },
  "archetypeAffinity": {
    "geometric_void": 0.1,
    "organic_flow": 1.0,
    "kinetic_narrative": 0.7
  }
}
```

### Seeds

Everything random about generated visuals derives from the seed in
`/macro/performance/start`, so the same performance looks the same each time.
Without one, a random seed is used; `sceneDirector.getState().seed` shows it.

- **`add_object`**: positions, colours, shapes and behaviour phases depend on the
  `ownerId`, the object type, and how many times that pair has come up so far.
  Restarting a loop gives a new variation; replaying the performance gives the
  same sequence of them.
- **`grow_assembly`**: part choices and shapes depend on the blueprint, the
  `ownerId` and the slot, so an owner's machine regrows the same. Pass `seed` to
  choose one directly.

Use `seededRandom()` or `seededPick()` from `src/utils/seeded_random.js`, not
`Math.random()`, for anything that should be repeatable. Objects placed by hand
or with `/objects/single/create` still get a random colour.

### Moving Assemblies

Each assembly has an invisible root entity that its parts are attached to, so
moving, turning or scaling the root does the same to the whole assembly. Give a
blueprint a `defaultBehaviour`, as for library objects, to keep it in motion:

```json
"defaultBehaviour": {
  "type": "slow_rotate",
  "params": { "axis": "y", "speed": 0.4 },
  "startsWhen": ["engine", "power_source"],
  "rampSeconds": 2
}
```

- `startsWhen`: the slots that must be filled for it to move. Leave it out to wait
  for every slot, or use `[]` to move from the first part. Slots fill in the order
  they're listed (once their `dependsOn` are), so that decides how far through the
  build it starts. If one of these parts is removed, it stops until it's replaced.
- `rampSeconds`: how long it takes to get up to speed, and to come to rest. The
  default is 2; 0 is instant.

It turns about its first part's origin. `modify_object`
with the assembly's `ownerId` and the `behaviour` property adjusts it.

A new assembly goes in the closest free spot to `near` (the middle of the scene unless
`grow_assembly` says otherwise). Spots are `assemblySpacing` apart, which is set in the
archetype's `placementParams`. To put one somewhere exact, use `origin` instead.

A part's `Transform` is relative to the root. Use `worldTransformOf(entity)`, from
`src/ecs/utils/world_transform.js`, to get where any entity really is.

### Creating New Rules

Rules are JSON definitions in `default-rules.json`:

```json
{
  "id": "unique_rule_id",
  "name": "Human Readable Name",
  "description": "What this rule does",
  "enabled": true,
  
  "trigger": {
    "level": "meso",
    "type": "loop_start"
  },
  
  "conditions": [
    {
      "property": "loopType",
      "operator": "equals",
      "value": "harmonic"
    },
    {
      "property": "intensity",
      "operator": "greater_than",
      "value": 0.5
    }
  ],
  
  "actions": [
    {
      "type": "add_object",
      "params": {
        "objectType": "sphere_basic",
        "quantity": 4,
        "placement": "radial",
        "ownerId": "{metadata.id}",
        "persistence": "{metadata.persistence}"
      }
    }
  ]
}
```

**Archetypes**: Add `"archetypes": ["machine"]` to limit a rule to those archetypes.
Rules without it always apply. During a blended change of archetype, the old one's
rules apply until the blend finishes.

**Dynamic values**: Use `{metadata.propertyName}` to substitute values from metadata, at any
depth within `params`. To turn a value of 0 to 1 into another range, use
`{ "from": "energy", "to": [0.25, 2] }`.

**Targets**: Beats, energy and tension don't belong to a loop, so they have no `id` to use as
an `ownerId`. Give `grow_assembly` or `modify_object` a `target` instead:

- `{ "type": "assembly" }`: every assembly
- `{ "type": "assembly", "blueprint": "pipework" }`: every one built from that blueprint
- `{ "type": "assembly", "owner": "{metadata.id}" }`: every one owned by the loop in the message

With a target, `grow_assembly` adds `count` parts to each unfinished assembly, and never
starts a new one. `modify_object` changes the `behaviour` of each whole assembly.

**Speed**: Use `speedScale` in a `behaviour` value to multiply speed, whatever the type of
behaviour. It eases to each new value, where setting `speed` jumps.

**Operators**: `equals`, `not_equals`, `greater_than`, `less_than`, `greater_than_or_equals`, `less_than_or_equals`, `contains`, `not_contains`

---

## Working with the ECS

### Creating Custom Components

```javascript
// src/ecs/components/my_component.js
import { Component } from '../core/component.js';

class MyComponent extends Component {
  constructor(value1, value2) {
    super();
    this.value1 = value1;
    this.value2 = value2;
  }
}

export { MyComponent };
```

### Creating Custom Systems

```javascript
// src/ecs/systems/my_system.js
import { System } from '../core/system.js';
import { MyComponent } from '../components/my_component.js';
import { Transform } from '../components/transform.js';

export class MySystem extends System {
  constructor(world, eventBus) {
    super(world);
    this.eventBus = eventBus;
  }

  static get requiredComponents() {
    return [MyComponent, Transform];
  }

  static get runOn() {
    return ['client'];  // or ['client', 'server'] or ['server']
  }

  // Called when entity with required components is added
  onEntityAdded(entity) {
    console.log('Entity added to system:', entity.id);
  }

  // Called when entity is removed
  onEntityRemoved(entity) {
    console.log('Entity removed from system:', entity.id);
  }

  // Called every frame
  update(deltaTime) {
    for (const entity of this.entities) {
      const myComp = entity.getComponent(MyComponent);
      const transform = entity.getComponent(Transform);
      
      // Do something with the components
      transform.position.y += myComp.value1 * deltaTime;
    }
  }

  // Clean up resources
  dispose() {
    console.log('[MySystem] Disposing');
    super.dispose();
  }
}
```

### Registering a System

In `src/main.js`:

```javascript
import { MySystem } from './ecs/systems/my_system.js';

// In App constructor, after other systems:
this.mySystem = new MySystem(this.world, this.eventBus);
this.world.addSystem(this.mySystem);
```

---

## Debugging Techniques

### Inspecting Metadata Flow

```javascript
// Enable metadata logging
metadataLogger.setEnabled(true);

// Send a message
mockOSC.loopStart({ id: 'test', loopType: 'rhythmic', intensity: 0.7 });

// Check what metadata was generated
const events = metadataLogger.getEvents();
console.log(events);

// Export to JSON for analysis
const json = metadataLogger.exportEventsJSON();
console.log(json);
```

### Tracing Rule Evaluation

```javascript
// Check which rules are loaded
rulesEngine.getRuleLibrary().getAllRules();

// Send metadata
mockOSC.loopStart({ id: 'drums', loopType: 'rhythmic', intensity: 0.8 });

// Check stats
rulesEngine.getStats();
// => { engine: { metadataProcessed: 1, rulesEvaluated: 2, commandsGenerated: 2 } }

// Get specific rule
const rule = rulesEngine.getRuleLibrary().getRule('rhythmic_loop_geometric');
console.log(rule);
```

### Inspecting Scene State

```javascript
// Get full scene state
sceneDirector.getState();

// Check current archetype
sceneDirector.getCurrentArchetype();

// Check if transitioning
sceneDirector.isTransitioning();

// Get palette
sceneDirector.getCurrentPalette();

// Stats summary
sceneDirector.getStats();
```

### Checking Object Ownership

```javascript
// Get all entities with ownership
const owned = Array.from(world.entities)
  .filter(e => e.hasComponent(ObjectOwnership));

console.log(`${owned.length} owned entities`);

// Check specific owner
const drumsObjects = owned.filter(e => {
  const ownership = e.getComponent(ObjectOwnership);
  return ownership.ownerId === 'drums';
});

console.log(`Drums owns ${drumsObjects.length} objects`);
```

### Performance Monitoring

```javascript
// Check entity count
world.entities.size;

// Check system count
world.systems.size;

// Get procedural generation stats
proceduralGenSystem.getStats();
// => { commandsProcessed: 10, objectsCreated: 25, objectsRemoved: 5, errors: 0 }

// Memory stats (in dev mode)
await window.app.memoryStats();
```

---

## Testing Patterns

### Manual Console Testing

```javascript
// Test complete flow
async function testCompleteFlow() {
  // Start performance
  mockOSC.performanceStart({ 
    tempo: 120, 
    seed: 42, 
    archetype: 'geometric_void' 
  });
  
  // Wait a bit
  await new Promise(r => setTimeout(r, 1000));
  
  // Start loop
  mockOSC.loopStart({ 
    id: 'test', 
    loopType: 'rhythmic', 
    intensity: 0.8 
  });
  
  // Check objects created
  console.log('Objects:', proceduralGenSystem.getStats().objectsCreated);
  
  // Change archetype
  sceneDirector.changeArchetype('organic_flow', 5.0);
  
  // Wait for transition
  await new Promise(r => setTimeout(r, 6000));
  
  // Stop loop
  mockOSC.loopStop({ id: 'test', despawn: 'gradual', duration: 2.0 });
  
  // Check objects removed
  console.log('Objects removed:', proceduralGenSystem.getStats().objectsRemoved);
}

// Run test
testCompleteFlow();
```

### Testing OSC Messages

Create test Sonic Pi scripts:

```ruby
# test_basic.rb
use_bpm 120
use_osc "localhost", 9000

# Test performance start
osc "/macro/performance/start", 120, 42, "geometric_void"
sleep 1

# Test loop start
osc "/meso/loop/start", "drums", "rhythmic", 0.8, "section"
sleep 8

# Test loop stop
osc "/meso/loop/stop", "drums", "gradual", 3.0
sleep 4

puts "Test complete"
```

---

## Common Pitfalls

### 1. Forgetting to Unsubscribe from Events

**Problem**:
```javascript
class MyService {
  constructor(eventBus) {
    this.eventBus = eventBus;
    // This creates a memory leak!
    this.eventBus.subscribe('some:event', this.handler.bind(this));
  }
}
```

**Solution**:
```javascript
class MyService {
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.unsubscribers = [];
    
    // Store unsubscribe function
    this.unsubscribers.push(
      this.eventBus.subscribe('some:event', this.handler.bind(this))
    );
  }
  
  destroy() {
    // Clean up
    this.unsubscribers.forEach(fn => fn());
    this.unsubscribers = [];
  }
}
```

### 2. Not Checking for Component Existence

**Problem**:
```javascript
update(deltaTime) {
  for (const entity of this.entities) {
    const transform = entity.getComponent(Transform);
    // This can be null!
    transform.position.x += 1;  // Error!
  }
}
```

**Solution**:
```javascript
update(deltaTime) {
  for (const entity of this.entities) {
    const transform = entity.getComponent(Transform);
    if (!transform) continue;
    
    transform.position.x += 1;  // Safe
  }
}
```

### 3. Modifying Metadata Objects

**Problem**:
```javascript
_handleMetadata(metadata) {
  // Don't do this - mutates shared object!
  metadata.data.tension = 1.0;
}
```

**Solution**:
```javascript
_handleMetadata(metadata) {
  // Create a copy if you need to modify
  const modified = {
    ...metadata,
    data: { ...metadata.data, tension: 1.0 }
  };
}
```

### 4. Forgetting Network Mode Configuration

**Problem**: System doesn't work, objects don't appear

**Solution**: Check `config/default.js`:
```javascript
network: {
  mode: 'standalone'  // Must be 'standalone', not 'client' or 'server'
}
```

### 5. Wrong OSC Port

**Problem**: Sonic Pi messages aren't received

**Solution**: Send to port 8080, not 9000:
```ruby
use_osc "localhost", 8080  # Correct
```

---

## Best Practices

### 1. Use JSDoc for Type Hints

```javascript
/**
 * Create objects at specified positions
 * @param {Object} params
 * @param {string} params.objectType - Object ID from library
 * @param {number} params.quantity - How many to create
 * @param {string} [params.placement] - Algorithm name
 * @returns {Entity[]} Created entities
 */
createObjects(params) {
  // Implementation
}
```

### 2. Validate Input Parameters

```javascript
_executeCommand(command, metadata) {
  if (!command || !command.type) {
    console.error('[System] Invalid command:', command);
    return;
  }
  
  // Proceed with validated input
}
```

### 3. Use Consistent Logging

```javascript
// Development logging
if (import.meta.env?.DEV) {
  console.log('[MySystem] Debug info:', data);
}

// Always log errors
console.error('[MySystem] Error:', error);

// Use styled console logs for important events
console.log(
  '%c[MySystem]%c Important event',
  'background: #00897b; color: white; padding: 2px 6px; border-radius: 3px;',
  'color: #26a69a;'
);
```

### 4. Dispose Resources Properly

```javascript
class MySystem extends System {
  constructor(world, eventBus) {
    super(world);
    this.eventBus = eventBus;
    this.unsubscribers = [];
    this.timers = [];
  }
  
  dispose() {
    // Clear timers
    this.timers.forEach(clearTimeout);
    this.timers = [];
    
    // Unsubscribe from events
    this.unsubscribers.forEach(fn => fn());
    this.unsubscribers = [];
    
    // Call parent
    super.dispose();
  }
}
```

### 5. Keep Domain Logic Separate

```javascript
// ❌ Don't mix concerns
class MySystem extends System {
  update(deltaTime) {
    // Domain logic in system - bad!
    const shouldSpawn = this.evaluateComplexRule(entity);
  }
}

// ✅ Do keep concerns separate
// Domain logic in domain/
// Systems just execute commands
class MySystem extends System {
  update(deltaTime) {
    // System just executes, doesn't decide
    this.executeCommand(command);
  }
}
```

---

## Performance Tips

### 1. Use Object Pooling (Future)

Instead of creating/destroying objects constantly, reuse them:

```javascript
// Pattern for future implementation
class ObjectPool {
  constructor(factory, initialSize) {
    this.factory = factory;
    this.available = [];
    this.active = new Set();
    
    // Pre-create objects
    for (let i = 0; i < initialSize; i++) {
      this.available.push(factory());
    }
  }
  
  acquire() {
    if (this.available.length > 0) {
      const obj = this.available.pop();
      this.active.add(obj);
      return obj;
    }
    // Create new if needed
    const obj = this.factory();
    this.active.add(obj);
    return obj;
  }
  
  release(obj) {
    this.active.delete(obj);
    this.available.push(obj);
  }
}
```

### 2. Batch Operations

```javascript
// ❌ Don't create objects one at a time
for (let i = 0; i < 100; i++) {
  createObject();
}

// ✅ Do batch create
const positions = placementAlgorithm.generate({ quantity: 100 });
positions.forEach(pos => createObject(pos));
```

### 3. Limit Event Emissions

```javascript
// ❌ Don't emit on every frame
update(deltaTime) {
  this.eventBus.emit('state:changed', this.state);
}

// ✅ Do throttle emissions
update(deltaTime) {
  this.timeSinceLastEmit += deltaTime;
  if (this.timeSinceLastEmit > 0.1) {  // Max 10 Hz
    this.eventBus.emit('state:changed', this.state);
    this.timeSinceLastEmit = 0;
  }
}
```

---

## Further Reading

- **HANDOVER.md** - Complete implementation status
- **cleanup_lifecycle.md** - Resource management details
- **quick_cleanup_guide.md** - Common cleanup patterns

---

**Happy coding!** 🎵✨
