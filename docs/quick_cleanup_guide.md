# Quick Cleanup Reference

Quick reference for common cleanup patterns. See [cleanup_lifecycle.md](./cleanup_lifecycle.md) for detailed documentation.

## Quick Checks
```javascript
// Check if cleanup is working
await window.app.memoryStats();           // Memory usage
window.app.world.entities.size            // Entity count
window.app.eventBus.listeners.size        // Listener count
window.app._isDisposed                    // App disposed?

// Check system count
window.app.world.systems.size

// Check total subscriptions
let subs = 0;
for (const listeners of window.app.eventBus.listeners.values()) {
  subs += listeners.length;
}
console.log('Total subscriptions:', subs);
```

---

## Three.js Cleanup Categories

### Entity-Managed Objects (Automatic)
✅ **Use:** `ThreeObject` component + `ThreeObjectCleanupSystem`
```javascript
// Creating entity with Three.js object
const entity = world.createEntity();
entity.addComponent(new Transform(0, 5, 0))
      .addComponent(new ThreeMesh())
      .addComponent(new ThreeObject())  // ← Automatic cleanup
      .addComponent(new SceneAssignment(['main']));

// Cleanup happens automatically when:
world.removeEntity(entity);
```

**Examples:** Primitives (cubes, spheres), lights

### System-Owned Visuals (Manual)
✅ **Clean up in:** System's `dispose()` method
```javascript
class MySystem extends System {
  dispose() {
    // Remove from scenes
    for (const [_id, scene] of this.sceneCollection) {
      scene.remove(this.visualObject);
    }

    // Dispose resources
    this.visualObject.geometry.dispose();
    this.visualObject.material.dispose();
    this.visualObject = null;

    super.dispose();
  }
}
```

**Examples:** Cursor, snap point markers, axis guides

### Infrastructure (Manual)
✅ **Clean up in:** `ClientWorld.disconnect()`
```javascript
async disconnect() {
  // Renderer
  this.renderer.dispose();
  this.renderer.forceContextLoss();

  // Grid
  this.grid.geometry.dispose();
  this.grid.material.dispose();

  // Orbit controls
  this.orbitControls.forEach(c => c.dispose());
}
```

**Examples:** Renderer, grid, orbit controls, scenes, cameras

---

## Common Patterns

### Creating a New System (Extends System → Disposable)
```javascript
import { System } from "../core/system.js";

class MySystem extends System {
  constructor(world, eventBus) {
    super(world); // ✅ Initializes Disposable
    this.eventBus = eventBus;

    // ✅ Auto-cleanup
    this.registerSubscription(
      eventBus.subscribe('event', (data) => this.handle(data))
    );

    this.registerTimer(
      setInterval(() => this.tick(), 1000),
      'interval'
    );
  }

  static get requiredComponents() {
    return [/* components */];
  }

  update(deltaTime) {
    // Logic
  }

  dispose() {
    // Custom cleanup
    this.myResource = null;
    this.eventBus = null;

    // ✅ Automatic cleanup of subscriptions, timers, entities
    super.dispose();
  }
}
```

### Creating Entity with Three.js Object
```javascript
import { ThreeObject } from "../ecs/components/three_object.js";

function createMyPrimitive(entity, args) {
  const { position } = args;

  // Create Three.js mesh
  const geometry = new BoxGeometry(2, 2, 2);
  const material = new MeshLambertMaterial({ color: 0xff0000 });
  const mesh = new Mesh(geometry, material);

  const meshComp = new ThreeMesh();
  meshComp.mesh = mesh;
  mesh.userData.entityId = entity.id;

  // ✅ Add ThreeObject for automatic cleanup
  const threeObj = new ThreeObject();
  threeObj.object = mesh;

  entity.addComponent(new Transform(position.x, position.y, position.z))
        .addComponent(meshComp)
        .addComponent(threeObj)  // ← Cleanup handled automatically
        .addComponent(new SceneAssignment(['main']));

  return entity;
}
```

### Creating System with Visuals (Not Entities)
```javascript
class MySystem extends System {
  constructor(world, sceneCollection) {
    super(world);
    this.sceneCollection = sceneCollection;
    this.visuals = new Map();
  }

  createVisual(id) {
    const geometry = new SphereGeometry(0.5);
    const material = new MeshBasicMaterial({ color: 0x00ff00 });
    const visual = new Mesh(geometry, material);

    // Add to scenes
    for (const [_id, scene] of this.sceneCollection) {
      scene.add(visual);
    }

    this.visuals.set(id, visual);
  }

  dispose() {
    // ✅ Manual cleanup - system owns visuals
    for (const [_id, visual] of this.visuals) {
      for (const [_sceneId, scene] of this.sceneCollection) {
        scene.remove(visual);
      }
      visual.geometry.dispose();
      visual.material.dispose();
    }

    this.visuals.clear();
    super.dispose();
  }
}
```

### Creating a UI Handler (Extends Disposable)
```javascript
import { Disposable } from "../utils/disposable.js";

class MyHandler extends Disposable {
  constructor(element, eventBus) {
    super(); // ✅ Initialize

    // ✅ Auto-cleanup
    this.registerEventListener(element, 'click', (e) => this.onClick(e));
    this.registerSubscription(eventBus.subscribe('event', handler));
  }

  dispose() {
    this.element = null;
    super.dispose(); // ✅ Automatic cleanup
  }
}
```

### Event Subscription (Manual Tracking)
```javascript
class MyClass {
  constructor(eventBus) {
    this.subscriptions = [];
    this.subscriptions.push(
      eventBus.subscribe('event', (data) => this.handle(data))
    );
  }

  dispose() {
    this.subscriptions.forEach(unsub => unsub());
    this.subscriptions = [];
  }
}
```

### DOM Event Listener (Using Disposable)
```javascript
import { Disposable } from "./utils/disposable.js";

class MyHandler extends Disposable {
  constructor(element) {
    super();
    // ✅ Automatic cleanup
    this.registerEventListener(element, 'click', (e) => this.onClick(e));
  }

  dispose() {
    super.dispose(); // ✅ Removes listeners
  }
}
```

### Timer/Interval (Using Disposable)
```javascript
class MyService extends Disposable {
  constructor() {
    super();
    // ✅ Automatic cleanup
    this.registerTimer(
      setInterval(() => this.tick(), 1000),
      'interval'
    );
  }

  dispose() {
    super.dispose(); // ✅ Clears timers
  }
}
```

### Three.js Resources
```javascript
dispose() {
  if (this.mesh) {
    // Remove from scene
    scene.remove(this.mesh);

    // Dispose resources
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh = null;
  }

  // Or use helper
  this.disposeObject3D(this.mesh);
}

disposeObject3D(object) {
  if (!object) return;

  object.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      if (Array.isArray(child.material)) {
        child.material.forEach(m => m.dispose());
      } else {
        child.material.dispose();
      }
    }
  });
}
```

### WebGL Renderer
```javascript
dispose() {
  if (this.renderer) {
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // ✅ Important!

    // Remove canvas
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement
        .removeChild(this.renderer.domElement);
    }

    this.renderer = null;
  }
}
```

## Testing Cleanup

### Manual Test
```javascript
// Before
const before = {
  entities: window.app.world.entities.size,
  systems: window.app.world.systems.size,
  subs: Array.from(window.app.eventBus.listeners.values())
    .reduce((sum, arr) => sum + arr.length, 0)
};

// Dispose
await window.app.dispose();

// After
console.log('Disposed:', window.app._isDisposed); // Should be true

// Try operations (should be no-ops)
window.app.eventBus.emit('test'); // No effect
```

### Automated Test Template
```javascript
it('should dispose resources', () => {
  const system = new MySystem(world, eventBus);

  // Add resources
  system.myResource = { data: 'test' };

  // Dispose
  system.dispose();

  // Verify
  expect(system._isDisposed).toBe(true);
  expect(system.myResource).toBeNull();
  expect(system.world).toBeNull();
});
```

## Memory Leak Checklist

### For Systems
- [ ] System extends `System`? (gets Disposable for free)
- [ ] Calls `super.dispose()` at end?
- [ ] Subscriptions use `registerSubscription()`?
- [ ] Timers use `registerTimer()`?
- [ ] DOM listeners use `registerEventListener()`?

### For Three.js Objects
- [ ] Entity-managed objects have `ThreeObject` component?
- [ ] System-owned visuals disposed in system's `dispose()`?
- [ ] Objects removed from scenes before disposal?
- [ ] Geometry disposed? (`geometry.dispose()`)
- [ ] Material(s) disposed? (`material.dispose()`)
- [ ] Textures disposed? (`texture.dispose()`)

### For Entities
- [ ] ThreeObject component added if has Three.js object?
- [ ] SceneAssignment component added?
- [ ] Entity removed via `world.removeEntity()`?

### General
- [ ] References nulled?
- [ ] Handles disposal errors gracefully?
- [ ] Disposal is idempotent?
- [ ] No operations after `_isDisposed = true`?

## Architecture Patterns

### ✅ System Pattern (Inheritance)
```javascript
class MySystem extends System {
  constructor(world) {
    super(world); // ✅ Gets Disposable
  }

  dispose() {
    // Cleanup
    super.dispose(); // ✅ Must call
  }
}
```

### ✅ Handler Pattern (Inheritance)
```javascript
class MyHandler extends Disposable {
  constructor() {
    super(); // ✅ Initialize
  }

  dispose() {
    // Cleanup
    super.dispose(); // ✅ Must call
  }
}
```

### ✅ Top-Level Pattern (Composition)
```javascript
class CoreWorld {
  constructor() {
    this.disposable = new Disposable();
  }

  stop() {
    this.disposable.dispose();
  }
}
```

## Common Mistakes

### ❌ Forgetting super.dispose()
```javascript
class MySystem extends System {
  dispose() {
    this.cleanup();
    // ❌ Forgot super.dispose()!
  }
}
```

### ❌ Not extending System
```javascript
// ❌ BAD - manual tracking
class MySystem {
  constructor(world) {
    this.subscriptions = [];
    // Manual tracking...
  }
}

// ✅ GOOD - automatic tracking
class MySystem extends System {
  constructor(world) {
    super(world);
    this.registerSubscription(...);
  }
}
```

### ❌ Not disposing Three.js
```javascript
// ❌ BAD
scene.remove(mesh);
// Geometry/material still in memory!

// ✅ GOOD
scene.remove(mesh);
mesh.geometry.dispose();
mesh.material.dispose();
```

### ❌ Forgetting ThreeObject Component
```javascript
// ❌ BAD - no automatic cleanup
const entity = world.createEntity();
entity.addComponent(new ThreeMesh())
      .addComponent(new SceneAssignment(['main']));
// When removed, mesh won't be disposed!

// ✅ GOOD - automatic cleanup
const entity = world.createEntity();
entity.addComponent(new ThreeMesh())
      .addComponent(new ThreeObject())  // ← Enables cleanup
      .addComponent(new SceneAssignment(['main']));
```

### ❌ Using ThreeObject for System Visuals
```javascript
// ❌ BAD - system visuals shouldn't be entities
const cursorEntity = world.createEntity();
cursorEntity.addComponent(new ThreeObject());
// Cursor is a system visual, not an entity!

// ✅ GOOD - system owns cursor
class CursorSystem extends System {
  constructor() {
    super();
    this.cursor3D = createCursor3D();
    // System manages this directly
  }

  dispose() {
    this.disposeObject3D(this.cursor3D);
    super.dispose();
  }
}
```

### ❌ Manual Light Cleanup
```javascript
// ❌ BAD - old pattern with manual tracking
class ThreeAmbientLightSystem extends System {
  constructor() {
    super();
    this.lightObjects = new Map();
  }

  dispose() {
    // Manual removal from scenes...
    for (const [_id, light] of this.lightObjects) {
      // ...
    }
  }
}

// ✅ GOOD - new pattern with ThreeObject
class ThreeAmbientLightSystem extends System {
  static get requiredComponents() {
    return [ThreeLight, ThreeAmbientLight, ThreeObject];
  }

  updateAmbientLight(entity) {
    const threeObjComp = entity.getComponent(ThreeObject);

    if (!threeObjComp.object) {
      const light = new AmbientLight();
      threeObjComp.object = light;  // Store here
      // Add to scenes...
    }
  }

  dispose() {
    // No manual cleanup needed!
    super.dispose();
  }
}
```

## Quick Decision Tree

### "Where should I clean up this Three.js object?"
```
Does it represent an entity?
│
├── YES
│   └─> Add ThreeObject component
│       └─> ThreeObjectCleanupSystem handles it
│           Examples: primitives, lights
│
└── NO
    │
    └─> Is it owned by a system?
        │
        ├── YES
        │   └─> Clean up in system's dispose()
        │       Examples: cursor, snap points
        │
        └── NO
            └─> Is it infrastructure?
                │
                └── YES
                    └─> Clean up in ClientWorld.disconnect()
                        Examples: renderer, grid, controls
```

### "Should I use ThreeObject component?"
```
Ask yourself:
1. Is it a Three.js object? → Must be YES
2. Is it attached to an entity? → Must be YES
3. Does it represent something in the simulation? → Must be YES

If all YES → Use ThreeObject component
If any NO → DON'T use ThreeObject component
```

### "I'm creating a new primitive type..."
```javascript
// 1. In factory function (e.g., factories/my_shape.js)
import { ThreeObject } from "../ecs/components/three_object.js";

function createComponentMyShape(entity, args) {
  // Create Three.js mesh
  const mesh = new Mesh(geometry, material);

  // Store in ThreeMesh
  const meshComp = new ThreeMesh();
  meshComp.mesh = mesh;

  // ✅ Add ThreeObject component
  const threeObj = new ThreeObject();
  threeObj.object = mesh;

  entity.addComponent(new Transform(...))
        .addComponent(meshComp)
        .addComponent(threeObj)  // ← DON'T FORGET THIS
        .addComponent(new SceneAssignment(['main']));

  return entity;
}
```

### "I'm creating system visuals..."
```javascript
// System-owned visuals (cursor, markers, etc.)
class MySystem extends System {
  constructor(world, sceneCollection) {
    super(world);
    this.myVisual = this.createVisual();

    // Add to scenes
    for (const [_id, scene] of sceneCollection) {
      scene.add(this.myVisual);
    }
  }

  dispose() {
    // ✅ Manual cleanup
    for (const [_id, scene] of this.sceneCollection) {
      scene.remove(this.myVisual);
    }

    this.myVisual.geometry.dispose();
    this.myVisual.material.dispose();
    this.myVisual = null;

    super.dispose();
  }
}
```

## Help

- Detailed docs: [cleanup_lifecycle.md](./cleanup_lifecycle.md)
- Disposable source: `src/utils/disposable.js`
- System source: `src/ecs/core/system.js`
- Examples: `src/ecs/systems/cursor_system.js`
