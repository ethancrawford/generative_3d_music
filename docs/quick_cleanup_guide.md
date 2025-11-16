# Quick Cleanup Reference

Quick reference for common cleanup patterns. See [CLEANUP_LIFECYCLE.md](./CLEANUP_LIFECYCLE.md) for detailed documentation.

## Quick Checks
```javascript
// Check if cleanup is working
await window.app.memoryStats();           // Memory usage
window.app.world.entities.size            // Entity count
window.app.eventBus.listeners.size        // Listener count
window.app._isDisposed                    // App disposed?
```

## Common Patterns

### Event Subscription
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

### DOM Event Listener (using Disposable)
```javascript
import { Disposable } from "./utils/disposable.js";

class MyHandler extends Disposable {
  constructor(element) {
    super();
    this.registerEventListener(element, 'click', (e) => this.onClick(e));
  }

  dispose() {
    super.dispose(); // Automatic cleanup
  }
}
```

### Timer/Interval (using Disposable)
```javascript
class MyService extends Disposable {
  constructor() {
    super();
    const id = setInterval(() => this.tick(), 1000);
    this.registerTimer(id, 'interval');
  }

  dispose() {
    super.dispose(); // Automatic cleanup
  }
}
```

### Three.js Resources
```javascript
dispose() {
  if (this.mesh) {
    scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh = null;
  }
}
```

### System Cleanup
```javascript
import { System } from "../core/system.js";

class MySystem extends System {
  constructor(world, eventBus) {
    super(world);
    this.subscriptions = [];
    this.subscriptions.push(
      eventBus.subscribe('event', () => {})
    );
  }

  dispose() {
    this.subscriptions.forEach(unsub => unsub());
    this.subscriptions = [];
  }

  static get requiredComponents() {
    return [/* ... */];
  }

  update(deltaTime) {
    // Logic
  }
}
```

## Testing Cleanup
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
```

## Memory Leak Checklist

- [ ] Event subscriptions unsubscribed?
- [ ] DOM listeners removed?
- [ ] Timers/intervals cleared?
- [ ] Three.js resources disposed?
- [ ] References nulled?
- [ ] Parent disposes children?

## Help

For detailed information, see [CLEANUP_LIFECYCLE.md](./CLEANUP_LIFECYCLE.md)
