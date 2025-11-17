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

- [ ] System extends `System`? (gets Disposable for free)
- [ ] Handler extends `Disposable`?
- [ ] Subscriptions use `registerSubscription()`?
- [ ] Timers use `registerTimer()`?
- [ ] DOM listeners use `registerEventListener()`?
- [ ] Three.js resources disposed?
- [ ] Renderer has `forceContextLoss()`?
- [ ] References nulled?
- [ ] `super.dispose()` called at end?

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

## Help

- Detailed docs: [cleanup_lifecycle.md](./cleanup_lifecycle.md)
- Disposable source: `src/utils/disposable.js`
- System source: `src/ecs/core/system.js`
- Examples: `src/ecs/systems/cursor_system.js`

