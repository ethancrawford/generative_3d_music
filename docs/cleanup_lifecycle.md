# Cleanup Lifecycle and Memory Management

This document explains how the application handles resource cleanup and prevents memory leaks.

## Table of Contents

- [Overview](#overview)
- [Disposal Pattern](#disposal-pattern)
- [Cleanup Hierarchy](#cleanup-hierarchy)
- [Key Classes and Their Cleanup](#key-classes-and-their-cleanup)
- [Adding New Features](#adding-new-features)
- [Testing for Memory Leaks](#testing-for-memory-leaks)
- [Troubleshooting](#troubleshooting)

## Overview

The application uses a hierarchical disposal pattern where parent objects are responsible for cleaning up their children. This ensures that when the app shuts down (or a subsystem stops), all resources are properly released.

### Key Principles

1. **Explicit Cleanup**: Every class that allocates resources has a `dispose()` or `stop()` method
2. **Subscription Tracking**: Event subscriptions are tracked and cleaned up
3. **Reference Nulling**: After disposal, references are set to `null` to help garbage collection
4. **Idempotent Disposal**: Calling `dispose()` multiple times is safe (no-op after first call)
5. **LIFO Cleanup Order**: Resources are cleaned up in reverse order of creation

## Disposal Pattern

### The Disposable Base Class

Classes that need to track multiple resources extend `Disposable`:
```javascript
import { Disposable } from "./utils/disposable.js";

class MyHandler extends Disposable {
  constructor() {
    super();

    // Track event subscriptions
    this.registerSubscription(
      eventBus.subscribe('event', (data) => this.handleEvent(data))
    );

    // Track timers
    const timerId = setInterval(() => this.tick(), 1000);
    this.registerTimer(timerId, 'interval');
  }

  dispose() {
    // Your cleanup here
    this.myResource = null;

    // Parent handles subscriptions and timers
    super.dispose();
  }
}
```

### Manual Cleanup Pattern

Classes that manage their own cleanup without extending `Disposable`:
```javascript
class MyManager {
  constructor() {
    this.subscriptions = [];
    this.resources = [];
  }

  dispose() {
    // Check if already disposed
    if (this._isDisposed) {
      return;
    }

    // Clean up subscriptions
    this.subscriptions.forEach(unsub => unsub());
    this.subscriptions = [];

    // Clean up resources
    this.resources.forEach(r => r.dispose());
    this.resources = [];

    // Mark as disposed
    this._isDisposed = true;
  }
}
```

## Cleanup Hierarchy

When the application shuts down, cleanup happens in this order:
```
App.dispose()
├─> World.stop()
│   ├─> Systems.dispose() (all systems)
│   │   ├─> CursorSystem.dispose()
│   │   ├─> SnapPointSystem.dispose()
│   │   └─> Other systems...
│   ├─> World.cleanupSubscriptions()
│   └─> NetworkServer.stop() (if running)
├─> ClientWorld.disconnect()
│   ├─> OrbitControls.dispose()
│   ├─> Grid disposal
│   ├─> Subscriptions cleanup
│   └─> NetworkClient.dispose()
├─> InputHandlers.dispose()
│   ├─> ViewportClickHandler.dispose()
│   ├─> ViewportRightClickHandler.dispose()
│   └─> ViewportKeyHandler.dispose()
├─> PlacementPreview.dispose()
├─> UserObjectPlacement.dispose()
├─> EventBus.clear()
└─> StateStore.dispose()
```

## Key Classes and Their Cleanup

### Core Classes

#### App (main.js)

**Resources:**
- World instance
- Input handlers
- PlacementPreview
- UserObjectPlacement
- EventBus
- StateStore

**Cleanup:**
```javascript
dispose() {
  this.world.stop();
  this.inputHandlers.forEach(h => h.dispose());
  this.placementPreview.dispose();
  this.userObjectPlacement.dispose();
  this.eventBus.clear();
  this.stateStore.dispose();
}
```

**When Called:**
- Page unload (`beforeunload` event)
- Manual: `window.app.dispose()`

---

#### CoreWorld (server/simulation/core_world.js)

**Resources:**
- Systems (Set)
- Event subscriptions
- NetworkServer
- Animation frame timer

**Cleanup:**
```javascript
async stop() {
  clearInterval(this.animationFrameId);

  // Dispose all systems
  for (const system of this.systems) {
    system.dispose?.();
  }

  // Clean up subscriptions
  this.cleanupSubscriptions();

  // Stop network server
  await this.networkServer?.stop();
}
```

**When Called:**
- `App.dispose()` → `World.stop()`
- Manual: `window.app.world.stop()`

---

#### ClientWorld (src/client_world.js)

**Resources:**
- OrbitControls
- Grid
- Client-specific subscriptions
- NetworkClient

**Cleanup:**
```javascript
async disconnect() {
  // Clean up subscriptions
  this.subscriptions.forEach(unsub => unsub());

  // Dispose OrbitControls
  this.orbitControls.forEach(c => c.dispose());

  // Remove and dispose grid
  scenes.forEach(scene => scene.remove(infiniteGrid));
  infiniteGrid.geometry.dispose();
  infiniteGrid.material.dispose();

  // Dispose network client
  this.networkClient?.dispose();
}
```

**When Called:**
- `ClientWorld.stop()` (overrides parent)

---

#### System Base Class (src/ecs/core/system.js)

**Resources:**
- Entities (Set)
- System-specific resources (varies by system)

**Cleanup:**
```javascript
dispose() {
  // Default: do nothing
  // Subclasses override to clean up their resources
}
```

**When Called:**
- `CoreWorld.stop()` calls `dispose()` on all systems
- `CoreWorld.removeSystem(system)` calls `dispose()` before removing

---

#### NetworkClient (src/network/network_client.js)

**Extends:** `Disposable`

**Resources:**
- WebSocket connection
- Message handlers (Map)
- Pending commands (Map)
- Heartbeat interval
- Reconnect timeout

**Cleanup:**
```javascript
dispose() {
  this.disconnect(); // Clears timers, handlers, commands
  super.dispose();   // Marks as disposed
}
```

**When Called:**
- `ClientWorld.disconnect()`

---

#### NetworkServer (server/simulation/network_server.js)

**Resources:**
- WebSocket server
- Connected clients (Map)
- Heartbeat check interval
- Command handlers (Map)

**Cleanup:**
```javascript
async stop() {
  this.stopHeartbeatCheck();

  // Disconnect all clients
  for (const client of this.clients.values()) {
    this.closeClientConnection(client);
  }

  // Close server
  await this.wss.close();

  // Clear maps
  this.clients.clear();
  this.wsToClientId.clear();
}
```

**When Called:**
- `CoreWorld.stop()`

---

### UI Components

#### Input Handlers

All extend `Disposable` and track DOM event listeners:

- **ViewportClickHandler**
- **ViewportRightClickHandler**
- **ViewportKeyHandler**

**Cleanup Pattern:**
```javascript
dispose() {
  // Clear references
  this.canvas = null;
  this.viewSystem = null;

  // Parent handles event listener removal
  super.dispose();
}
```

---

#### PlacementPreview (src/placement_preview.js)

**Extends:** `Disposable`

**Resources:**
- Preview mesh (Three.js)
- Event subscriptions (mouse:enter, mouse:move, mouse:leave)

**Cleanup:**
```javascript
dispose() {
  this.removePreviewObject(); // Disposes geometry/material
  this.world = null;
  this.eventBus = null;
  this.stateStore = null;
  super.dispose(); // Handles subscriptions
}
```

---

#### UserObjectPlacement (src/user_object_placement.js)

**Extends:** `Disposable`

**Resources:**
- Event subscriptions (window:keyup, mouse:click)

**Cleanup:**
```javascript
dispose() {
  this.stateStore = null;
  this.eventBus = null;
  super.dispose(); // Handles subscriptions
}
```

---

### ECS Systems

#### CursorSystem (src/ecs/systems/cursor_system.js)

**Resources:**
- Cursor3D mesh
- Axis guides mesh
- Event subscriptions (5 total)

**Cleanup:**
```javascript
dispose() {
  this.subscriptions.forEach(unsub => unsub());
  this.subscriptions = [];

  // Remove from scenes and dispose
  if (this.cursor3D) {
    scenes.forEach(scene => scene.remove(this.cursor3D));
    this.disposeObject3D(this.cursor3D);
  }

  if (this.axisGuides) {
    scenes.forEach(scene => scene.remove(this.axisGuides));
    this.disposeObject3D(this.axisGuides);
  }

  // Clear references
  this.stateStore = null;
  this.eventBus = null;
  // ... etc
}
```

---

#### SnapPointSystem (src/ecs/systems/snap_point_system.js)

**Resources:**
- Visual objects (Map of sphere meshes)
- Event subscriptions (2 total)

**Cleanup:**
```javascript
dispose() {
  this.subscriptions.forEach(unsub => unsub());
  this.subscriptions = [];

  // Dispose visual objects
  if (this.hasRendering) {
    for (const [id, visual] of this.visualObjects) {
      scenes.forEach(scene => scene.remove(visual));
      visual.geometry?.dispose();
      visual.material?.dispose();
    }
    this.visualObjects.clear();
  }

  this.sceneCollection = null;
  this.eventBus = null;
}
```

---

### Utility Classes

#### EventBus (src/event_bus.js)

**Resources:**
- Listeners (Map of event name → array of callbacks)

**Cleanup:**
```javascript
clear(event) {
  if (event) {
    this.listeners.delete(event);
  } else {
    this.listeners.clear(); // Clear all
  }
}
```

---

#### StateStore (src/state_store.js)

**Resources:**
- Subscribers (Map of state key → Set of callbacks)

**Cleanup:**
```javascript
dispose() {
  this.subscribers.clear();
}
```

---

#### ErrorHandler (src/utils/error_handler.js)

**Resources:**
- Error log (array)
- Error counts (Map)

**Cleanup:**
```javascript
clearLog() {
  this.errorLog = [];
  this.errorCounts.clear();
  this.lastCleanup = Date.now();
}

// Also has automatic pruning:
pruneOldErrors() {
  // Removes errors older than 1 hour
  // Removes error counts for pruned errors
}
```

---

## Adding New Features

### When Creating a New Class

Ask yourself:

1. **Does it allocate resources?**
   - DOM event listeners → Extend `Disposable`, use `registerEventListener()`
   - Timers/intervals → Extend `Disposable`, use `registerTimer()`
   - Event subscriptions → Track in array, clean up in `dispose()`
   - Three.js objects → Dispose geometry/materials in `dispose()`
   - WebSockets → Close and null in `dispose()`

2. **Should it extend Disposable?**
   - **Yes** if: Multiple timers/intervals, DOM event listeners, or mix of resources
   - **No** if: Only event subscriptions (manual tracking is fine), or top-level coordinator class

3. **Where does it fit in the hierarchy?**
   - Who creates it? → That class should dispose it
   - Add to parent's `dispose()` method

### Example: Adding a New System
```javascript
// 1. Create the system
import { System } from "../core/system.js";

class MyNewSystem extends System {
  constructor(world, eventBus) {
    super(world);
    this.eventBus = eventBus;
    this.subscriptions = [];
    this.resources = [];

    // Track subscriptions
    this.subscriptions.push(
      eventBus.subscribe('my:event', (data) => this.handleEvent(data))
    );
  }

  // 2. Add dispose() method
  dispose() {
    // Clean up subscriptions
    this.subscriptions.forEach(unsub => unsub());
    this.subscriptions = [];

    // Clean up resources
    this.resources.forEach(r => r.dispose());
    this.resources = [];

    // Null references
    this.eventBus = null;
  }

  // 3. Required components
  static get requiredComponents() {
    return [/* ... */];
  }

  update(deltaTime) {
    // System logic
  }
}

export { MyNewSystem };
```
```javascript
// 4. Register in world (main.js or client_world.js)
this.world.addSystem(new MyNewSystem(this.world, this.eventBus));

// That's it! CoreWorld.stop() will automatically call dispose()
```

### Example: Adding a New Handler
```javascript
import { Disposable } from "../utils/disposable.js";

class MyNewHandler extends Disposable {
  constructor(element, eventBus) {
    super();
    this.element = element;
    this.eventBus = eventBus;

    // Register DOM listeners (automatic cleanup)
    this.registerEventListener(element, 'click', (e) => this.onClick(e));

    // Register event subscriptions
    this.registerSubscription(
      eventBus.subscribe('my:event', (data) => this.handle(data))
    );
  }

  dispose() {
    this.element = null;
    this.eventBus = null;
    super.dispose(); // Cleans up listeners and subscriptions
  }
}

// Usage in App
this.inputHandlers.push(new MyNewHandler(element, this.eventBus));

// App.dispose() will automatically clean it up
```

---

## Testing for Memory Leaks

### Development Tools

#### 1. Memory Monitor

Automatically runs in development:
```javascript
// Check current memory
await window.app.memoryStats();

// Get monitoring stats
import { getMemoryMonitor } from './utils/memory_monitor.js';
const monitor = getMemoryMonitor();
monitor.printReport();
```

#### 2. Manual Inspection
```javascript
// Check entity count
window.app.world.entities.size

// Check system count
window.app.world.systems.size

// Check subscriptions
let totalSubs = 0;
for (const listeners of window.app.eventBus.listeners.values()) {
  totalSubs += listeners.length;
}
console.log('Total subscriptions:', totalSubs);

// Check error log
window.app.world.errorHandler.getTotalErrorCount()
```

#### 3. Chrome DevTools

**Memory Tab:**
1. Take heap snapshot
2. Interact with app, create/remove objects
3. Force garbage collection (trash icon)
4. Take another snapshot
5. Compare snapshots - look for leaked objects

**Performance Tab:**
1. Start recording
2. Interact with app for ~30 seconds
3. Stop recording
4. Check JS Heap timeline - should see sawtooth pattern (GC cycles), not steady growth

### Testing Disposal
```javascript
// Test world cleanup
const entityCount = window.app.world.entities.size;
await window.app.world.stop();
console.log('Entities after stop:', window.app.world.entities.size); // Should be same (entities exist but systems don't update)

// Test full app cleanup
await window.app.dispose();
console.log('App disposed:', window.app._isDisposed); // true

// Try operations after disposal (should be safe, no-ops)
window.app.eventBus.emit('test'); // No effect (listeners cleared)
```

### Common Leak Patterns to Watch For

1. **Event listeners never removed**
```javascript
   // BAD
   element.addEventListener('click', handler);
   // No removeEventListener()

   // GOOD
   this.registerEventListener(element, 'click', handler);
   // Or manually:
   element.addEventListener('click', handler);
   // ... later in dispose():
   element.removeEventListener('click', handler);
```

2. **Subscriptions never unsubscribed**
```javascript
   // BAD
   eventBus.subscribe('event', handler);
   // Never unsubscribe

   // GOOD
   const unsubscribe = eventBus.subscribe('event', handler);
   this.subscriptions.push(unsubscribe);
   // ... later in dispose():
   this.subscriptions.forEach(unsub => unsub());
```

3. **Timers never cleared**
```javascript
   // BAD
   setInterval(() => this.tick(), 1000);
   // Never cleared

   // GOOD
   const id = setInterval(() => this.tick(), 1000);
   this.registerTimer(id, 'interval');
   // Or manually:
   clearInterval(id);
```

4. **Three.js resources never disposed**
```javascript
   // BAD
   const mesh = new THREE.Mesh(geometry, material);
   scene.remove(mesh);
   // Geometry and material still in memory!

   // GOOD
   scene.remove(mesh);
   mesh.geometry.dispose();
   mesh.material.dispose();
```

5. **Circular references**
```javascript
   // BAD
   parent.child = child;
   child.parent = parent;
   // Without breaking the cycle, GC can't collect

   // GOOD
   parent.child = child;
   child.parent = parent;
   // ... in dispose():
   parent.child = null;
   child.parent = null;
```

---

## Troubleshooting

### "Cannot register X on disposed object"

**Cause:** Trying to register a resource on a `Disposable` object that's already been disposed.

**Solution:** Check the lifecycle - are you trying to reuse a disposed object? Either:
1. Create a new instance instead of reusing
2. Ensure disposal isn't called prematurely
3. Add a check: `if (!this.isDisposed) { ... }`

### Memory still growing after disposal

**Debug steps:**
1. Check memory monitor for trend
2. Take heap snapshots before/after operations
3. Look for:
   - Detached DOM nodes
   - Event listeners still registered
   - Large arrays/maps not cleared
   - Closures holding references

### Subscriptions still firing after disposal

**Cause:** Subscription wasn't properly unsubscribed.

**Check:**
```javascript
// In your class
console.log('Subscriptions before dispose:', this.subscriptions.length);
this.dispose();
console.log('Subscriptions after dispose:', this.subscriptions.length); // Should be 0
```

### Visual objects still in scene

**Cause:** Forgot to remove from scene before disposing.

**Pattern:**
```javascript
// Always: remove from scene, THEN dispose resources
scene.remove(mesh);
mesh.geometry.dispose();
mesh.material.dispose();
```

---

## Summary Checklist

When adding new code, ensure:

- [ ] Event listeners are registered with `Disposable` or manually tracked
- [ ] Event subscriptions store unsubscribe functions
- [ ] Timers/intervals are registered or manually cleared
- [ ] Three.js resources (geometry, material) are disposed
- [ ] Parent class calls `dispose()` on all children
- [ ] References are nulled after disposal
- [ ] `dispose()` can be called multiple times safely
- [ ] System implements `dispose()` if it has resources
- [ ] Handler extends `Disposable` if it has DOM listeners
- [ ] Memory monitor shows no steady growth trend

---

## References

- **Disposable Pattern**: `src/utils/disposable.js`
- **Memory Monitor**: `src/utils/memory_monitor.js`
- **Error Handler**: `src/utils/error_handler.js`
- **Event Bus**: `src/event_bus.js`
- **System Base**: `src/ecs/core/system.js`
- **World Cleanup**: `server/simulation/core_world.js`
- **Client Cleanup**: `src/client_world.js`

For questions or issues with cleanup, check the above files for working examples.
