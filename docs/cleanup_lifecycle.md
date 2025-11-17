# Cleanup Lifecycle and Memory Management

This document explains how the application handles resource cleanup and prevents memory leaks.

## Table of Contents

- [Overview](#overview)
- [Disposal Pattern](#disposal-pattern)
- [Cleanup Hierarchy](#cleanup-hierarchy)
- [Key Classes and Their Cleanup](#key-classes-and-their-cleanup)
- [Three.js Resource Management Strategy](#threejs-resource-management-strategy)
- [Adding New Features](#adding-new-features)
- [Testing for Memory Leaks](#testing-for-memory-leaks)
- [Troubleshooting](#troubleshooting)

## Overview

The application uses a hierarchical disposal pattern where parent objects are responsible for cleaning up their children. This ensures that when the app shuts down (or a subsystem stops), all resources are properly released.

### Key Principles

1. **Explicit Cleanup**: Every class that allocates resources has a `dispose()` or `stop()` method
2. **Inheritance Over Composition**: Base classes extend `Disposable` to provide cleanup infrastructure to all subclasses
3. **Subscription Tracking**: Event subscriptions are tracked and cleaned up automatically
4. **Reference Nulling**: After disposal, references are set to `null` to help garbage collection
5. **Idempotent Disposal**: Calling `dispose()` multiple times is safe (no-op after first call)
6. **LIFO Cleanup Order**: Resources are cleaned up in reverse order of creation

## Disposal Pattern

### The Disposable Base Class

The `Disposable` class provides automatic tracking and cleanup of resources. Classes that need cleanup should extend it:
```javascript
import { Disposable } from "./utils/disposable.js";

class MyHandler extends Disposable {
  constructor(element, eventBus) {
    super(); // ✅ Must call super() first

    this.element = element;
    this.eventBus = eventBus;

    // Track DOM event listeners (automatic cleanup)
    this.registerEventListener(element, 'click', (e) => this.onClick(e));

    // Track event bus subscriptions (automatic cleanup)
    this.registerSubscription(
      eventBus.subscribe('event', (data) => this.handleEvent(data))
    );

    // Track timers (automatic cleanup)
    const timerId = setInterval(() => this.tick(), 1000);
    this.registerTimer(timerId, 'interval');
  }

  onClick(e) {
    // Handle click
  }

  handleEvent(data) {
    // Handle event
  }

  tick() {
    // Periodic work
  }

  dispose() {
    // Custom cleanup
    this.element = null;
    this.eventBus = null;

    // ✅ Parent automatically handles:
    // - Removing all registered event listeners
    // - Unsubscribing all registered subscriptions
    // - Clearing all registered timers
    super.dispose();
  }
}
```

### When to Extend Disposable

**✅ Extend Disposable when your class:**
- Registers DOM event listeners
- Subscribes to events
- Uses timers/intervals
- Manages multiple types of resources
- Is a base class for other resource-managing classes

**🔄 Use Composition when:**
- You're a top-level coordinator class (like `CoreWorld`, `App`)
- You need fine-grained control over disposal order
- Your class doesn't fit naturally into an inheritance hierarchy
```javascript
// Composition example (for top-level classes)
class App {
  constructor() {
    this.disposable = new Disposable();

    this.disposable.registerSubscription(
      eventBus.subscribe('event', handler)
    );
  }

  dispose() {
    // Clean up owned objects
    this.world.stop();
    this.inputHandlers.forEach(h => h.dispose());

    // Clean up subscriptions
    this.disposable.dispose();
  }
}
```

## Cleanup Hierarchy

When the application shuts down, cleanup happens in this order:
```
App.dispose()
├─> World.stop()
│   ├─> Systems.dispose() (all systems - automatic via System base class)
│   │   ├─> CursorSystem.dispose()
│   │   ├─> SnapPointSystem.dispose()
│   │   ├─> TransformSystem.dispose()
│   │   ├─> OSCSystem.dispose()
│   │   ├─> ThreeDirectionalLightSystem.dispose()
│   │   ├─> ThreeAmbientLightSystem.dispose()
│   │   ├─> ThreePointLightSystem.dispose()
│   │   ├─> EntityCleanupSystem.dispose()
│   │   ├─> SceneSystem.dispose()
│   │   └─> ViewSystem.dispose()
│   ├─> World.disposable.dispose() (subscriptions)
│   └─> NetworkServer.stop() (if running)
├─> ClientWorld.disconnect()
│   ├─> OrbitControls.dispose()
│   ├─> Grid disposal
│   ├─> Renderer disposal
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
  console.log('[App] Starting cleanup...');

  // Stop the world
  if (this.world) {
    this.world.stop();
  }

  // Dispose input handlers
  this.inputHandlers.forEach(handler => {
    if (handler.dispose) {
      handler.dispose();
    }
  });
  this.inputHandlers = [];

  // Dispose placement systems
  if (this.placementPreview) {
    this.placementPreview.dispose();
    this.placementPreview = null;
  }

  if (this.userObjectPlacement) {
    this.userObjectPlacement.dispose();
    this.userObjectPlacement = null;
  }

  // Clear event bus
  if (this.eventBus) {
    this.eventBus.clear();
  }

  // Dispose state store
  if (this.stateStore) {
    this.stateStore.dispose();
  }

  console.log('[App] Cleanup complete');
}
```

**When Called:**
- Page unload (`beforeunload` event)
- Manual: `window.app.dispose()`

---

#### CoreWorld (server/simulation/core_world.js)

**Resources:**
- Systems (Set)
- Entities (Set)
- Event subscriptions (via Disposable)
- NetworkServer
- Animation frame timer

**Cleanup:**
```javascript
async stop() {
  this.stateStore.set("worldRunning", false);

  if (this.animationFrameId) {
    clearInterval(this.animationFrameId);
  }

  // Dispose all systems
  // Systems extend Disposable, so they handle their own cleanup
  for (const system of this.systems) {
    if (system.dispose) {
      try {
        system.dispose();
      } catch (err) {
        const error = new SystemError(
          system.constructor.name,
          'dispose',
          err
        );
        this.errorHandler.handle(error);
        console.error(`System ${system.constructor.name} disposal failed:`, err);
      }
    }
  }

  // Clean up subscriptions
  this.disposable.dispose();

  // Stop network server if present
  if (this.networkServer) {
    await this.networkServer.stop();
  }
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
- Renderer
- Client-specific subscriptions
- NetworkClient

**Cleanup:**
```javascript
async disconnect() {
  // Clean up all event subscriptions
  this.disposable.dispose();

  // Dispose OrbitControls
  this.orbitControls.forEach(controls => {
    if (controls && controls.dispose) {
      controls.dispose();
    }
  });
  this.orbitControls = [];

  // Disconnect network client
  if (this.networkClient) {
    this.networkClient.dispose();
    this.networkClient = null;
  }

  // Remove and dispose grid
  if (this.viewSystem && this.viewCollection) {
    const scenes = this.viewSystem.getScenesFromViewCollection(this.viewCollection);
    scenes.forEach(scene => {
      if (scene && infiniteGrid) {
        scene.remove(infiniteGrid);
      }
    });
  }

  // Dispose grid resources
  if (infiniteGrid) {
    if (infiniteGrid.geometry) {
      infiniteGrid.geometry.dispose();
    }
    if (infiniteGrid.material) {
      infiniteGrid.material.dispose();
    }
  }

  // Dispose renderer
  if (this.renderer) {
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    if (this.renderer.domElement && this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
    this.renderer = null;
  }
}
```

**When Called:**
- `ClientWorld.stop()` (overrides parent)

---

### ECS Systems

#### System Base Class (src/ecs/core/system.js)

**🎯 KEY CHANGE: System now extends Disposable**

All ECS systems inherit automatic resource management from the `Disposable` base class.

**Resources:**
- Entities (Set)
- System-specific resources (varies by system)
- Subscriptions (tracked automatically)
- Timers (tracked automatically)
- Event listeners (tracked automatically)

**Base Implementation:**
```javascript
import { Disposable } from "../../utils/disposable.js";

class System extends Disposable {
  constructor(world) {
    super(); // ✅ Initializes Disposable
    this.world = world;
    this.entities = new Set();
  }

  static get requiredComponents() {
    return [];
  }

  // ... entity management methods ...

  /**
   * Clean up system resources
   * Subclasses should override and call super.dispose() at end
   */
  dispose() {
    if (this._isDisposed) {
      return;
    }

    console.log(`[${this.constructor.name}] Disposing system`);

    // Clear entity references
    this.entities.clear();
    this.world = null;

    // Parent cleans up registered timers, subscriptions, event listeners
    super.dispose();
  }
}
```

**When Called:**
- `CoreWorld.stop()` calls `dispose()` on all systems
- `CoreWorld.removeSystem(system)` calls `dispose()` before removing

---

#### Example System: CursorSystem

**Resources:**
- Cursor3D mesh (Three.js)
- Axis guides mesh (Three.js)
- Event subscriptions (5 total)

**Implementation:**
```javascript
class CursorSystem extends System {
  constructor(world, stateStore, eventBus, viewSystem, sceneCollection, cameraCollection) {
    super(world); // ✅ Initializes Disposable via System

    this.stateStore = stateStore;
    this.eventBus = eventBus;
    // ... other properties ...

    // ✅ Register subscriptions for automatic cleanup
    this.registerSubscription(
      this.stateStore.subscribe("mode", (mode) => {
        // Handle mode change
      })
    );

    this.registerSubscription(
      this.stateStore.subscribe("currentTool", (tool) => {
        // Handle tool change
      })
    );

    this.registerSubscription(
      this.eventBus.subscribe('mouse:down', (mouseData) => {
        // Handle mouse down
      })
    );

    this.registerSubscription(
      this.eventBus.subscribe("mouse:drag", (mouseData) => {
        // Handle drag
      })
    );

    this.registerSubscription(
      this.eventBus.subscribe("mouse:drag:end", (_mouseData) => {
        // Handle drag end
      })
    );

    // Note: No need to track subscriptions manually!
  }

  dispose() {
    console.log('[CursorSystem] dispose() called');

    // Remove and dispose cursor objects
    if (this.cursor3D) {
      for (const [_id, scene] of this.sceneCollection) {
        scene.remove(this.cursor3D);
      }
      this.disposeObject3D(this.cursor3D);
      this.cursor3D = null;
    }

    if (this.axisGuides) {
      for (const [_id, scene] of this.sceneCollection) {
        scene.remove(this.axisGuides);
      }
      this.disposeObject3D(this.axisGuides);
      this.axisGuides = null;
    }

    // Clear references
    this.stateStore = null;
    this.eventBus = null;
    this.viewSystem = null;
    this.sceneCollection = null;
    this.cameraCollection = null;
    this.raycaster = null;

    // ✅ Parent automatically unsubscribes all registered subscriptions!
    super.dispose();
  }

  disposeObject3D(object) {
    if (!object) return;

    object.traverse((child) => {
      if (child.geometry) {
        child.geometry.dispose();
      }

      if (child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach(mat => this.disposeMaterial(mat));
        } else {
          this.disposeMaterial(child.material);
        }
      }
    });
  }

  disposeMaterial(material) {
    if (!material) return;

    // Dispose textures
    if (material.map) material.map.dispose();
    if (material.lightMap) material.lightMap.dispose();
    if (material.bumpMap) material.bumpMap.dispose();
    if (material.normalMap) material.normalMap.dispose();
    if (material.specularMap) material.specularMap.dispose();
    if (material.envMap) material.envMap.dispose();

    // Dispose the material itself
    material.dispose();
  }
}
```

---

#### Example System: ThreeDirectionalLightSystem

**Resources:**
- Light objects stored in entity's `ThreeObject` component
- Scene collection reference

**Implementation:**
```javascript
class ThreeDirectionalLightSystem extends System {
  constructor(world, sceneCollection) {
    super(world); // ✅ Gets Disposable powers
    this.sceneCollection = sceneCollection;
  }

  update(deltaTime) {
    for (const entity of this.entities) {
      this.updateDirectionalLight(entity);
    }
  }

  dispose() {
    console.log('[ThreeDirectionalLightSystem] Disposing lights');
    this.sceneCollection = null;
    super.dispose();
  }
}
```
**Key Changes from Previous Version:**
- ❌ **Removed** `lightObjects` Map (no manual tracking)
- ✅ **Added** `ThreeObject` to required components
- ✅ **Stores light** in `ThreeObject.object` instead of separate Map
- ✅ **Simplified `dispose()`** - no manual cleanup needed
- ✅ **Cleanup handled by** `ThreeObjectCleanupSystem`

**Same pattern applies to:**
- `ThreeAmbientLightSystem`
- `ThreePointLightSystem`

All light systems now follow this pattern: create/update light in `ThreeObject` component, let `ThreeObjectCleanupSystem` handle disposal.

---

#### Example System: OSCSystem

**Resources:**
- WebSocket connection
- Reconnection interval
- Event subscriptions

**Implementation:**
```javascript
class OSCSystem extends System {
  constructor(world, eventBus) {
    super(world); // ✅ Gets Disposable powers
    this.eventBus = eventBus;
    this.ws = null;
    this.isConnected = false;

    this.initializeWebSocket();
  }

  attemptReconnect() {
    if (this._isDisposed) {
      return; // ✅ Don't reconnect after disposal
    }

    if (!this.isConnected) {
      log(`Attempting to reconnect in ${this.reconnectDelay}ms...`);

      // ✅ Register timer for automatic cleanup
      this.registerTimer(
        setTimeout(() => {
          if (!this.isConnected) {
            this.initializeWebSocket();
          }
        }, this.reconnectDelay),
        'timeout'
      );
    }
  }

  dispose() {
    console.log('[OSCSystem] dispose() called');

    // Close WebSocket
    if (this.ws) {
      try {
        this.ws.close();
      } catch (err) {
        console.error('Error closing WebSocket:', err);
      }
      this.ws = null;
    }

    this.eventBus = null;

    // ✅ Parent automatically clears reconnection timer!
    super.dispose();
  }
}
```

---

#### ThreeObjectCleanupSystem

**Resources:**
- Three.js meshes (via `ThreeMesh` component)
- Three.js lights (via `ThreeLight` component)
- Any Three.js Object3D (via `ThreeObject` component)
- Scene assignments

**Implementation:**
```javascript
class ThreeObjectCleanupSystem extends System {
  static get requiredComponents() {
    return [ThreeObject, SceneAssignment];
  }

  static get runOn() {
    return ['client'];
  }

  onEntityRemoved(entity) {
    const threeObjectComp = entity.getComponent(ThreeObject);
    const sceneAssignment = entity.getComponent(SceneAssignment);

    if (!threeObjectComp?.object) return;

    const object = threeObjectComp.object;

    // Remove from all assigned scenes
    sceneAssignment.sceneIds.forEach(sceneId => {
      const scene = this.sceneCollection.get(sceneId);
      if (scene) {
        scene.remove(object);
      }
    });

    // Dispose based on object type
    if (object.isMesh) {
      this.disposeMesh(object);
    } else if (object.isLight) {
      this.disposeLight(object);
    } else if (object.isObject3D) {
      this.disposeObject3D(object);
    }
  }

  disposeMesh(mesh) {
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach(mat => this.disposeMaterial(mat));
      } else {
        this.disposeMaterial(mesh.material);
      }
    }
  }

  disposeLight(light) {
    // Dispose shadow map if present
    if (light.shadow?.map) {
      light.shadow.map.dispose();
    }

    // Remove target object if present
    if (light.target && light.target.parent) {
      light.target.parent.remove(light.target);
    }
  }

  disposeObject3D(object) {
    object.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach(mat => this.disposeMaterial(mat));
        } else {
          this.disposeMaterial(child.material);
        }
      }
    });
  }

  disposeMaterial(material) {
    // Dispose all texture types
    if (material.map) material.map.dispose();
    if (material.lightMap) material.lightMap.dispose();
    if (material.bumpMap) material.bumpMap.dispose();
    if (material.normalMap) material.normalMap.dispose();
    if (material.specularMap) material.specularMap.dispose();
    if (material.envMap) material.envMap.dispose();
    if (material.alphaMap) material.alphaMap.dispose();
    if (material.aoMap) material.aoMap.dispose();
    if (material.displacementMap) material.displacementMap.dispose();
    if (material.emissiveMap) material.emissiveMap.dispose();
    if (material.metalnessMap) material.metalnessMap.dispose();
    if (material.roughnessMap) material.roughnessMap.dispose();

    material.dispose();
  }

  dispose() {
    this.sceneCollection = null;
    super.dispose();
  }
}
```

**When Called:**
- Automatically when any entity with `ThreeObject` component is removed
- Handles primitives (cubes, spheres, etc.)
- Handles lights (ambient, directional, point)
- Handles any other Three.js objects attached to entities

**Why This Works:**
- ✅ **Centralized cleanup** for all entity-managed Three.js objects
- ✅ **Type-aware disposal** (meshes vs lights vs generic objects)
- ✅ **Automatic** - just add `ThreeObject` component
- ✅ **Testable** - component presence guarantees cleanup
- ✅ **Clear separation** from system-owned visuals

---

### UI Components

All input handlers extend `Disposable` and track DOM event listeners:

#### ViewportClickHandler ✅ **A**
```javascript
import { Disposable } from "../utils/disposable.js";

class ViewportClickHandler extends Disposable {
  constructor(canvas, viewSystem, eventBus) {
    super();
    this.canvas = canvas;
    this.viewSystem = viewSystem;
    this.eventBus = eventBus;

    this.setUpEventListeners();
  }

  setUpEventListeners() {
    // ✅ Automatic cleanup via Disposable
    this.registerEventListener(
      this.canvas,
      'mousedown',
      (event) => this.handleMouseDown(event)
    );

    this.registerEventListener(
      this.canvas,
      'mousemove',
      (event) => this.handleMouseMove(event)
    );

    this.registerEventListener(
      this.canvas,
      'mouseup',
      (event) => this.handleMouseUp(event)
    );

    // ... more listeners ...
  }

  dispose() {
    // Clear references
    this.canvas = null;
    this.viewSystem = null;
    this.eventBus = null;

    // ✅ Parent removes all event listeners automatically
    super.dispose();
  }
}
```

**Same pattern for:**
- `ViewportRightClickHandler`
- `ViewportKeyHandler`

---

#### PlacementPreview (src/placement_preview.js)

**Extends:** `Disposable`

**Resources:**
- Preview mesh (Three.js)
- Event subscriptions (mouse:enter, mouse:move, mouse:leave)

**Cleanup:**
```javascript
class PlacementPreview extends Disposable {
  constructor(stateStore, eventBus, world, sceneCollection) {
    super();
    this.world = world;
    this.eventBus = eventBus;
    this.stateStore = stateStore;
    this.sceneCollection = sceneCollection;
    this.previewObject = null;

    this.setupEventListeners();
  }

  setupEventListeners() {
    this.registerSubscription(
      this.eventBus.subscribe("mouse:enter", (_mouseData) => {
        // ...
      })
    );

    this.registerSubscription(
      this.eventBus.subscribe("mouse:move", (mouseData) => {
        // ...
      })
    );

    this.registerSubscription(
      this.eventBus.subscribe("mouse:leave", (_mouseData) => {
        // ...
      })
    );
  }

  dispose() {
    // Remove any active preview object
    this.removePreviewObject();

    // Clear references
    this.world = null;
    this.eventBus = null;
    this.stateStore = null;
    this.sceneCollection = null;
    this.previewObject = null;

    // Parent handles subscriptions
    super.dispose();
  }

  removePreviewObject() {
    if (this.previewObject) {
      // Remove from all scenes
      for (const [_id, scene] of this.sceneCollection) {
        scene.remove(this.previewObject);
      }

      // Cleanup Three.js resources
      this.previewObject.geometry.dispose();
      this.previewObject.material.dispose();
      this.previewObject = null;
    }
  }
}
```

---

#### UserObjectPlacement (src/user_object_placement.js)

**Extends:** `Disposable`

**Resources:**
- Event subscriptions (window:keyup, mouse:click)

**Cleanup:**
```javascript
class UserObjectPlacement extends Disposable {
  constructor(stateStore, eventBus) {
    super();

    this.stateStore = stateStore;
    this.eventBus = eventBus;

    this.registerSubscription(
      this.eventBus.subscribe("window:keyup", ({ event }) => {
        // ...
      })
    );

    this.registerSubscription(
      this.eventBus.subscribe("mouse:click", (clickData) => {
        // ...
      })
    );
  }

  dispose() {
    // Clear references
    this.stateStore = null;
    this.eventBus = null;

    // Parent handles subscriptions cleanup
    super.dispose();
  }
}
```

---

### Network Layer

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
class NetworkClient extends Disposable {
  constructor(clientId, clientType, eventBus) {
    super();

    this.clientId = clientId;
    this.clientType = clientType;
    this.eventBus = eventBus;
    // ...
  }

  startHeartbeat(intervalMs = 30000) {
    const interval = intervalMs || config.network.client.heartbeatInterval;

    // ✅ Register for automatic cleanup
    const id = setInterval(() => {
      if (this.isConnected) {
        try {
          this.send(MESSAGE_TYPES.HEARTBEAT, {});
        } catch (err) {
          log('Error sending heartbeat:', err);
        }
      }
    }, interval);

    this.registerTimer(id, 'interval');
  }

  async disconnect() {
    log('Disconnecting client');

    this.rejectPendingCommands('Connection closed');
    this.cleanupConnection();
    this.messageQueue = [];
    this.reconnectAttempts = 0;
    this.currentReconnectDelay = this.baseReconnectDelay;
    this.messageHandlers.clear();
    this.pendingCommands.clear();
  }

  dispose() {
    if (this._isDisposed) {
      return;
    }

    log('Disposing network client permanently');

    // Disconnect first
    this.disconnect();

    // ✅ Parent clears all timers automatically
    super.dispose();
  }
}
```

---

#### NetworkServer (server/simulation/network_server.js)

**Does NOT extend Disposable** (composition pattern for servers)

**Resources:**
- WebSocket server
- Connected clients (Map)
- Heartbeat check interval
- Command handlers (Map)

**Cleanup:**
```javascript
async stop() {
  if (!this.isRunning) {
    return;
  }

  log('Shutting down network server');
  this.isRunning = false;

  this.stopHeartbeatCheck();

  // Gracefully disconnect all clients
  for (const client of this.clients.values()) {
    this.closeClientConnection(client);
  }

  if (this.wss) {
    await new Promise((resolve) => {
      this.wss.close(resolve);
    });
    this.wss = null;
  }

  this.clients.clear();
  this.wsToClientId.clear();
  this.commandHandlers.clear();

  log('Network server stopped');
}
```

---

### Utility Classes

#### EventBus (src/event_bus.js)

**Resources:**
- Listeners (Map of event name → array of callbacks)

**Cleanup:**
```javascript
/**
 * Remove all listeners for an event (or all events)
 * @param {string} [event] - Optional event name
 */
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
/**
 * Clear all subscribers and state
 * Call this when shutting down the application
 */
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
  const cutoffTime = Date.now() - this.maxErrorAge;

  // Remove old errors from log
  this.errorLog = this.errorLog.filter(entry => entry.timestamp > cutoffTime);

  // Remove counts for errors no longer in log
  const activeErrorKeys = new Set();
  this.errorLog.forEach(entry => {
    const key = `${entry.error.name}:${entry.error.message}`;
    activeErrorKeys.add(key);
  });

  for (const [key] of this.errorCounts) {
    if (!activeErrorKeys.has(key)) {
      this.errorCounts.delete(key);
    }
  }
}
```

---

## Three.js Resource Management Strategy

### Overview

The application manages Three.js resources using a **component-based cleanup architecture** with three distinct categories:

### Category 1: Entity-Managed Three.js Objects

**What:** Three.js objects that represent ECS entities
**Examples:** Primitive meshes, lights
**Cleanup:** `ThreeObjectCleanupSystem` (automatic)
**Component:** `ThreeObject`
```javascript
// Creating an entity with Three.js object
const entity = world.createEntity();
entity.addComponent(new Transform(0, 5, 0))
      .addComponent(new ThreeMesh())
      .addComponent(new ThreeObject())  // ← Marks for automatic cleanup
      .addComponent(new SceneAssignment(['main']));

// Cleanup is automatic when entity is removed
world.removeEntity(entity);
```

**Key Point:** If a Three.js object represents an entity in the simulation, it should have a `ThreeObject` component.

### Category 2: System-Owned Visuals

**What:** Visual aids owned by systems
**Examples:** Cursor mesh, snap point markers, axis guides
**Cleanup:** Owning system's `dispose()` method (manual)
**Component:** None (not entities)
```javascript
class CursorSystem extends System {
  constructor(world, stateStore, eventBus, viewSystem, sceneCollection, cameraCollection) {
    super(world);
    // ... setup ...
    this.cursor3D = createCursor3D();  // System owns this

    sceneCollection.forEach(scene => scene.add(this.cursor3D));
  }

  dispose() {
    // Manual cleanup - system owns this visual
    if (this.cursor3D) {
      for (const [_id, scene] of this.sceneCollection) {
        scene.remove(this.cursor3D);
      }
      this.disposeObject3D(this.cursor3D);
      this.cursor3D = null;
    }

    super.dispose();
  }
}
```

**Key Point:** If a Three.js object is a visual aid that doesn't represent an entity, the owning system cleans it up.

### Category 3: Infrastructure

**What:** Core rendering resources
**Examples:** Renderer, grid, orbit controls, scenes, cameras
**Cleanup:** `ClientWorld.disconnect()` (manual)
**Component:** None (world-level resources)
```javascript
async disconnect() {
  // Dispose orbit controls
  this.orbitControls.forEach(controls => {
    if (controls && controls.dispose) {
      controls.dispose();
    }
  });

  // Dispose grid
  if (this.grid) {
    this.grid.geometry.dispose();
    this.grid.material.dispose();
  }

  // Dispose renderer
  if (this.renderer) {
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
```

**Key Point:** Infrastructure is managed at the world level, not per-entity or per-system.

### Decision Tree: Where Should Cleanup Go?
```
Is it a Three.js object?
```

## Adding New Features

### When Creating a New Class

Ask yourself:

1. **Does it allocate resources?**
   - DOM event listeners → Extend `Disposable`, use `registerEventListener()`
   - Timers/intervals → Extend `Disposable`, use `registerTimer()`
   - Event subscriptions → Extend `Disposable`, use `registerSubscription()`
   - Three.js objects → Dispose geometry/materials in `dispose()`
   - WebSockets → Close and null in `dispose()`

2. **Is it a System?**
   - **Yes** → Extend `System` (which extends `Disposable`)
   - Automatic resource management
   - Override `dispose()` and call `super.dispose()`

3. **Is it a UI Handler?**
   - **Yes** → Extend `Disposable`
   - Use `registerEventListener()` for DOM events
   - Use `registerSubscription()` for event bus subscriptions

4. **Is it a top-level coordinator?**
   - **Maybe** → Use composition (`this.disposable = new Disposable()`)
   - Good for `App`, `CoreWorld`, etc.
   - Gives fine-grained control over disposal order

### Adding a New System

**Template:**
```javascript
import { System } from "../core/system.js";
import { MyComponent, OtherComponent } from "../components/index.js";

class MyNewSystem extends System {
  constructor(world, eventBus) {
    super(world); // ✅ Initializes Disposable
    this.eventBus = eventBus;
    this.myResources = [];

    // ✅ Register subscriptions for automatic cleanup
    this.registerSubscription(
      eventBus.subscribe('my:event', (data) => this.handleEvent(data))
    );

    // ✅ Register timers for automatic cleanup
    this.registerTimer(
      setInterval(() => this.tick(), 1000),
      'interval'
    );
  }

  static get requiredComponents() {
    return [MyComponent, OtherComponent];
  }

  static get runOn() {
    return ['server', 'client']; // or ['client'] or ['server']
  }

  update(deltaTime) {
    for (const entity of this.entities) {
      // Process entities
    }
  }

  dispose() {
    console.log('[MyNewSystem] Disposing');

    // Clean up custom resources
    this.myResources.forEach(r => r.dispose());
    this.myResources = [];

    // Null references
    this.eventBus = null;

    // ✅ Parent automatically handles:
    // - Unsubscribing from event bus
    // - Clearing timers
    // - Clearing entity set
    // - Nulling world reference
    super.dispose();
  }
}

export { MyNewSystem };
```

**Register in world:**
```javascript
// In main.js or client_world.js
this.world.addSystem(new MyNewSystem(this.world, this.eventBus));

// That's it! CoreWorld.stop() will automatically call dispose()
```

---

### Adding a New Entity with Three.js Object

**Template:**
```javascript
// In a factory function (e.g., factories/my_object.js)
import { ThreeObject } from "../ecs/components/three_object.js";

function createMyObject(entity, args) {
  const { position: { x, y, z } } = args;

  // Create Three.js object
  const geometry = new MyGeometry();
  const material = new MeshBasicMaterial({ color: 0xff0000 });
  const mesh = new Mesh(geometry, material);

  // Store in ThreeMesh component (if it's a mesh)
  const meshComp = new ThreeMesh();
  meshComp.mesh = mesh;
  mesh.userData.entityId = entity.id;

  // ✅ Add ThreeObject component for automatic cleanup
  const threeObj = new ThreeObject();
  threeObj.object = mesh;

  entity.addComponent(new Transform(x, y, z))
        .addComponent(meshComp)
        .addComponent(threeObj)  // ← Enables automatic cleanup
        .addComponent(new SceneAssignment(['main']));

  return entity;
}
```

**Key Points:**
- ✅ Always add `ThreeObject` component when creating entity-managed Three.js objects
- ✅ Store the Three.js object in `threeObj.object`
- ✅ No manual cleanup needed - `ThreeObjectCleanupSystem` handles it
- ✅ Works for meshes, lights, and any Object3D

### Adding System-Owned Visuals

If your system creates visual aids (not representing entities):

**Template:**
```javascript
class MyVisualizationSystem extends System {
  constructor(world, sceneCollection) {
    super(world);
    this.sceneCollection = sceneCollection;
    this.visualObjects = new Map();
  }

  createVisual(id, position) {
    const geometry = new SphereGeometry(0.5);
    const material = new MeshBasicMaterial({ color: 0x00ff00 });
    const visual = new Mesh(geometry, material);
    visual.position.copy(position);

    // Add to scenes
    for (const [_sceneId, scene] of this.sceneCollection) {
      scene.add(visual);
    }

    this.visualObjects.set(id, visual);
  }

  dispose() {
    console.log('[MyVisualizationSystem] Disposing');

    // ✅ Manual cleanup - system owns these visuals
    for (const [_id, visual] of this.visualObjects) {
      // Remove from scenes
      for (const [_sceneId, scene] of this.sceneCollection) {
        scene.remove(visual);
      }

      // Dispose resources
      visual.geometry.dispose();
      visual.material.dispose();
    }

    this.visualObjects.clear();
    this.sceneCollection = null;

    super.dispose();
  }
}
```

**Key Points:**
- ✅ System owns the visuals (not entities)
- ✅ Manual cleanup in system's `dispose()`
- ✅ Do NOT use `ThreeObject` component (these aren't entities)
- ✅ Common examples: cursor, snap point markers, debug visualizations

---

### Adding a New Handler

**Template:**
```javascript
import { Disposable } from "../utils/disposable.js";

class MyNewHandler extends Disposable {
  constructor(element, eventBus) {
    super(); // ✅ Initialize Disposable
    this.element = element;
    this.eventBus = eventBus;

    // ✅ Register DOM listeners (automatic cleanup)
    this.registerEventListener(element, 'click', (e) => this.onClick(e));
    this.registerEventListener(element, 'keydown', (e) => this.onKeyDown(e));

    // ✅ Register event subscriptions (automatic cleanup)
    this.registerSubscription(
      eventBus.subscribe('my:event', (data) => this.handle(data))
    );
  }

  onClick(e) {
    // Handle click
  }

  onKeyDown(e) {
    // Handle keydown
  }

  handle(data) {
    // Handle event bus event
  }

  dispose() {
    console.log('[MyNewHandler] Disposing');

    // Clear references
    this.element = null;
    this.eventBus = null;

    // ✅ Parent removes all listeners and subscriptions automatically
    super.dispose();
  }
}

export { MyNewHandler };
```

**Usage in App:**
```javascript
// In App constructor
this.inputHandlers.push(
  new MyNewHandler(element, this.eventBus)
);

// App.dispose() will automatically clean it up
```

---

### Three.js Resource Disposal Helper

When disposing Three.js objects, use these helper methods:
```javascript
/**
 * Helper to properly dispose Three.js Object3D
 */
disposeObject3D(object) {
  if (!object) return;

  object.traverse((child) => {
    if (child.geometry) {
      child.geometry.dispose();
    }

    if (child.material) {
      if (Array.isArray(child.material)) {
        child.material.forEach(mat => this.disposeMaterial(mat));
      } else {
        this.disposeMaterial(child.material);
      }
    }
  });
}

/**
 * Helper to properly dispose Three.js Material
 */
disposeMaterial(material) {
  if (!material) return;

  // Dispose textures
  if (material.map) material.map.dispose();
  if (material.lightMap) material.lightMap.dispose();
  if (material.bumpMap) material.bumpMap.dispose();
  if (material.normalMap) material.normalMap.dispose();
  if (material.specularMap) material.specularMap.dispose();
  if (material.envMap) material.envMap.dispose();
  if (material.alphaMap) material.alphaMap.dispose();
  if (material.aoMap) material.aoMap.dispose();
  if (material.displacementMap) material.displacementMap.dispose();
  if (material.emissiveMap) material.emissiveMap.dispose();
  if (material.metalnessMap) material.metalnessMap.dispose();
  if (material.roughnessMap) material.roughnessMap.dispose();
  // Dispose the material itself
  material.dispose();
}

**Example usage in a System:**
```javascript
class MyRenderingSystem extends System {
  dispose() {
    // Dispose all visual objects
    for (const [id, visualObject] of this.visualObjects) {
      // Remove from scene
      this.scene.remove(visualObject);

      // Dispose resources
      this.disposeObject3D(visualObject);
    }

    this.visualObjects.clear();

    super.dispose();
  }
}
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
console.log('Entities after stop:', window.app.world.entities.size);

// Test full app cleanup
await window.app.dispose();
console.log('App disposed:', window.app._isDisposed); // true

// Try operations after disposal (should be safe, no-ops)
window.app.eventBus.emit('test'); // No effect (listeners cleared)
```

### Automated Testing

**Example test for System disposal:**
```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MySystem } from '../my_system.js';
import { CoreWorld } from '../../simulation/core_world.js';

describe('MySystem disposal', () => {
  let world;
  let eventBus;
  let system;

  beforeEach(() => {
    eventBus = new EventBus();
    world = new CoreWorld(new StateStore(), eventBus);
    system = new MySystem(world, eventBus);
    world.addSystem(system);
  });

  afterEach(async () => {
    await world.stop();
  });

  it('should clear resources on dispose', () => {
    // Add some resources
    system.myResources.push({ dispose: vi.fn() });

    // Dispose
    system.dispose();

    // Verify cleanup
    expect(system.myResources).toEqual([]);
    expect(system.eventBus).toBeNull();
    expect(system.world).toBeNull();
    expect(system._isDisposed).toBe(true);
  });

  it('should unsubscribe from events on dispose', () => {
    const listenersBefore = eventBus.listenerCount('my:event');

    // Dispose system
    system.dispose();

    // Verify subscriptions removed
    const listenersAfter = eventBus.listenerCount('my:event');
    expect(listenersAfter).toBeLessThan(listenersBefore);
  });

  it('should clear timers on dispose', () => {
    vi.useFakeTimers();

    const callback = vi.fn();
    system.registerTimer(setInterval(callback, 100), 'interval');

    // Dispose
    system.dispose();

    // Advance time - callback shouldn't fire
    vi.advanceTimersByTime(500);
    expect(callback).not.toHaveBeenCalled();

    vi.useRealTimers();
  });

  it('should be idempotent (safe to call multiple times)', () => {
    system.dispose();

    // Should not throw
    expect(() => {
      system.dispose();
      system.dispose();
    }).not.toThrow();

    expect(system._isDisposed).toBe(true);
  });
});
```

### Common Leak Patterns to Watch For

1. **Event listeners never removed**
```javascript
   // ❌ BAD
   element.addEventListener('click', handler);
   // No removeEventListener()

   // ✅ GOOD
   this.registerEventListener(element, 'click', handler);
   // Or manually:
   element.addEventListener('click', handler);
   // ... later in dispose():
   element.removeEventListener('click', handler);
```

2. **Subscriptions never unsubscribed**
```javascript
   // ❌ BAD
   eventBus.subscribe('event', handler);
   // Never unsubscribe

   // ✅ GOOD
   this.registerSubscription(
     eventBus.subscribe('event', handler)
   );
   // Automatic cleanup in dispose()
```

3. **Timers never cleared**
```javascript
   // ❌ BAD
   setInterval(() => this.tick(), 1000);
   // Never cleared

   // ✅ GOOD
   this.registerTimer(
     setInterval(() => this.tick(), 1000),
     'interval'
   );
   // Automatic cleanup in dispose()
```

4. **Three.js resources never disposed**
```javascript
   // ❌ BAD
   const mesh = new THREE.Mesh(geometry, material);
   scene.remove(mesh);
   // Geometry and material still in memory!

   // ✅ GOOD
   scene.remove(mesh);
   mesh.geometry.dispose();
   mesh.material.dispose();
   // Or use helper:
   this.disposeObject3D(mesh);
```

5. **Circular references**
```javascript
   // ❌ BAD
   parent.child = child;
   child.parent = parent;
   // Without breaking the cycle, GC can't collect

   // ✅ GOOD
   parent.child = child;
   child.parent = parent;
   // ... in dispose():
   parent.child = null;
   child.parent = null;
```

6. **Forgetting to call super.dispose()**
```javascript
   // ❌ BAD
   class MySystem extends System {
     dispose() {
       this.myResource = null;
       // Forgot super.dispose()!
     }
   }

   // ✅ GOOD
   class MySystem extends System {
     dispose() {
       this.myResource = null;
       super.dispose(); // ✅ Cleans up base class resources
     }
   }
```

---

## Troubleshooting

### "Cannot register X on disposed object"

**Cause:** Trying to register a resource on a `Disposable` object that's already been disposed.

**Solution:** Check the lifecycle - are you trying to reuse a disposed object? Either:
1. Create a new instance instead of reusing
2. Ensure disposal isn't called prematurely
3. Add a check: `if (!this._isDisposed) { ... }`

### Memory still growing after disposal

**Debug steps:**
1. Check memory monitor for trend:
```javascript
   await window.app.memoryStats();
```

2. Take heap snapshots before/after operations

3. Look for:
   - Detached DOM nodes
   - Event listeners still registered
   - Large arrays/maps not cleared
   - Closures holding references

4. Verify systems are disposed:
```javascript
   // Before disposal
   console.log('Systems:', window.app.world.systems.size);

   await window.app.world.stop();

   // After disposal - should still be same (systems exist but inactive)
   console.log('Systems after stop:', window.app.world.systems.size);
```

### Subscriptions still firing after disposal

**Cause:** Subscription wasn't properly unsubscribed.

**Check:**
```javascript
// In your class
console.log('Subscriptions before dispose:', this._disposables.length);
this.dispose();
console.log('Subscriptions after dispose:', this._disposables.length); // Should be 0
```

**Fix:** Ensure you're calling `super.dispose()` at the end of your `dispose()` method.

### Visual objects still in scene

**Cause:** Forgot to remove from scene before disposing.

**Pattern:**
```javascript
// Always: remove from scene, THEN dispose resources
for (const [_id, scene] of this.sceneCollection) {
  scene.remove(mesh);
}
mesh.geometry.dispose();
mesh.material.dispose();
```

### System not being disposed

**Cause:** System might not be registered with the world, or world.stop() not called.

**Check:**
```javascript
// Verify system is registered
console.log('Registered systems:',
  Array.from(window.app.world.systems).map(s => s.constructor.name)
);

// Manually test system disposal
const system = Array.from(window.app.world.systems)
  .find(s => s.constructor.name === 'MySystem');
if (system) {
  system.dispose();
  console.log('Disposed:', system._isDisposed);
}
```

### WebGL context not released

**Cause:** Renderer not disposed properly.

**Fix:**
```javascript
// In ClientWorld.disconnect() or similar
if (this.renderer) {
  this.renderer.dispose();
  this.renderer.forceContextLoss(); // ✅ Important!

  // Remove canvas from DOM
  if (this.renderer.domElement && this.renderer.domElement.parentElement) {
    this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
  }

  this.renderer = null;
}
```

---

## Summary Checklist

When adding new code, ensure:

- [ ] Systems extend `System` (which extends `Disposable`)
- [ ] Systems override `dispose()` and call `super.dispose()` at end
- [ ] Event subscriptions use `this.registerSubscription()`
- [ ] Timers/intervals use `this.registerTimer()`
- [ ] DOM event listeners use `this.registerEventListener()`
- [ ] Three.js resources (geometry, material) are disposed
- [ ] Three.js objects removed from scenes before disposal
- [ ] Parent class calls `dispose()` on all children
- [ ] References are nulled after disposal
- [ ] `dispose()` can be called multiple times safely
- [ ] WebGL renderer is disposed with `forceContextLoss()`
- [ ] Memory monitor shows no steady growth trend
- [ ] Automated tests verify disposal behavior

---

## Pattern Summary

### ✅ Inheritance Pattern (Preferred for Systems)
```javascript
class MySystem extends System {
  constructor(world, eventBus) {
    super(world); // ✅ Initializes Disposable

    this.registerSubscription(
      eventBus.subscribe('event', handler)
    );
  }

  dispose() {
    // Custom cleanup
    super.dispose(); // ✅ Automatic cleanup
  }
}
```

**Use when:**
- Creating ECS systems
- Creating UI handlers
- Creating any class that manages resources

### ✅ Composition Pattern (For Top-Level Classes)
```javascript
class CoreWorld {
  constructor() {
    this.disposable = new Disposable();

    this.disposable.registerSubscription(
      eventBus.subscribe('event', handler)
    );
  }

  async stop() {
    // Custom cleanup order
    await this.networkServer?.stop();

    // Then clean up subscriptions
    this.disposable.dispose();
  }
}
```

**Use when:**
- Creating top-level coordinator classes
- Need fine-grained control over disposal order
- Class doesn't fit natural inheritance hierarchy

---

## References

- **Disposable Pattern**: `src/utils/disposable.js`
- **System Base Class**: `src/ecs/core/system.js`
- **Memory Monitor**: `src/utils/memory_monitor.js`
- **Error Handler**: `src/utils/error_handler.js`
- **Event Bus**: `src/event_bus.js`
- **World Cleanup**: `server/simulation/core_world.js`
- **Client Cleanup**: `src/client_world.js`
- **Example Systems**: `src/ecs/systems/cursor_system.js`, `src/ecs/systems/snap_point_system.js`

For questions or issues with cleanup, check the above files for working examples.

---

## Quick Reference

### Creating a New System
```javascript
import { System } from "../core/system.js";

class MySystem extends System {
  constructor(world, dependencies...) {
    super(world);
    // Register resources with this.registerX()
  }

  static get requiredComponents() {
    return [/* components */];
  }

  update(deltaTime) {
    // Per-frame logic
  }

  dispose() {
    // Custom cleanup
    super.dispose(); // ✅ Must call
  }
}
```

### Creating a New Handler
```javascript
import { Disposable } from "../utils/disposable.js";

class MyHandler extends Disposable {
  constructor(dependencies...) {
    super();
    // Register resources with this.registerX()
  }

  dispose() {
    // Custom cleanup
    super.dispose(); // ✅ Must call
  }
}
```

### Disposing Three.js Objects
```javascript
// Remove from scene
scene.remove(object);

// Dispose geometry
object.geometry?.dispose();

// Dispose material(s)
if (Array.isArray(object.material)) {
  object.material.forEach(m => m.dispose());
} else {
  object.material?.dispose();
}

// Or use helper
this.disposeObject3D(object);
```

---

## Version History

- **v2.0** - Updated to reflect System extending Disposable pattern
- **v1.0** - Initial documentation with composition-based approach
