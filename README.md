# Generative 3D Music

An interactive generative 3D art and music visualisation system that creates visual compositions whilst sending OSC messages to external music systems. Designed for live performance and interactive music creation with Sonic Pi or other OSC-compatible software.

## Architecture Overview

The project now supports both **standalone** and **distributed client-server** modes:

### Standalone Mode (Current Default)
- Single device operation
- Full simulation runs in browser
- Direct OSC communication via WebSocket bridge
- Ideal for solo performances and development

### Distributed Mode (In Development)
- **Server**: Authoritative simulation running in Node.js
- **Display Client**: High-fidelity visualisation for audience
- **Control Clients**: Mobile/tablet interfaces for player interaction
- **OSC Bridge**: Bidirectional OSC ↔ WebSocket translation

```
┌─────────────────┐
│  Display Client │  (Full quality visualisation)
│   (Browser)     │
└────────┬────────┘
         │
    ┌────┴─────────────────┐
    │   Server (Node.js)   │  (Authoritative simulation)
    │   Network Server     │
    │   OSC Bridge         │
    └────┬─────────────┬───┘
         │             │
    ┌────┴──────┐ ┌───┴──────┐
    │  Control  │ │  Control │  (Mobile/tablet)
    │  Client 1 │ │  Client 2 │
    └───────────┘ └──────────┘
         │             │
         └──OSC──┬─────┘
              ┌──┴──┐
              │Sonic│
              │ Pi  │
              └─────┘
```

### Three.js Resource Management

The application uses a component-based approach to manage Three.js object lifecycle:

- **Entity-Managed Objects** (primitives, lights): Cleaned up by `ThreeObjectCleanupSystem`
  - All entities with Three.js objects have a `ThreeObject` component
  - Automatic cleanup when entities are removed
  - Centralized disposal logic for meshes, lights, and materials

- **System-Owned Visuals** (cursor, snap points): Cleaned up by owning system
  - Visual aids that don't represent entities
  - Lifecycle tied to system enable/disable
  - Manual disposal in system's `dispose()` method

- **Infrastructure** (renderer, grid, controls): Cleaned up by `ClientWorld`
  - Core rendering resources
  - Managed at world level
  - Disposed in `ClientWorld.disconnect()`

### Resource Cleanup Architecture

**ThreeObjectCleanupSystem** automatically disposes Three.js resources when entities are removed:
```javascript
// Entity with mesh
const entity = world.createEntity();
entity.addComponent(new Transform(0, 5, 0))
      .addComponent(new ThreeMesh())
      .addComponent(new ThreeObject())  // ← Enables automatic cleanup
      .addComponent(new SceneAssignment(['main']));

// When entity is removed:
world.removeEntity(entity);
// → ThreeObjectCleanupSystem.onEntityRemoved() called
// → Mesh removed from scenes
// → Geometry and materials disposed
```

The `ThreeObject` component marks entities that have Three.js resources requiring cleanup. This includes:
- Primitive meshes (cubes, spheres, cylinders, etc.)
- Lights (ambient, directional, point)
- Any Three.js Object3D attached to an entity

**Note:** System-owned visuals (cursor, snap point markers) are managed by their respective systems and do NOT use `ThreeObject`.

## Features

### Core Functionality
- **Dual Mode Operation**: Switch between user-controlled and generative object placement
- **3D Primitives**: Cube, sphere, cylinder, cone, and torus objects with snap points
- **OSC Integration**: Bidirectional OSC communication via WebSocket bridge
- **Real-time Interaction**: Click to place objects, right-click to remove
- **Dynamic Messaging**: Objects send periodic OSC messages based on properties and relationships
- **ECS Architecture**: Entity-Component-System design for flexible simulation logic

### Client-Server Features (Phase 3 - In Progress)
- **Authoritative Server**: Headless Node.js simulation for multi-client synchronisation
- **Network Protocol**: Custom message protocol with sequence numbers and acknowledgements
- **State Synchronisation**: Delta updates and full state refresh mechanisms
- **Auto-reconnection**: Resilient client connections with exponential backoff
- **Error Handling**: Comprehensive error types and centralised error management

### Planned Features (Phase 4)
- **Player Queue System**: Turn-based interaction with up to 20 concurrent users
- **Planning Mode**: Preview and select objects whilst waiting in queue
- **Adaptive Quality**: Different visualisation fidelity for different client types
- **Single Executable**: Bundled distribution with embedded Node.js runtime

## Technology Stack

- **Frontend**: Three.js, Stimulus, Sass
- **Backend**: Node.js, WebSocket (ws), osc.js
- **Build**: Vite, esbuild
- **Testing**: Vitest
- **Architecture**: Entity-Component-System (ECS)

## Setup

### Prerequisites

- Node.js (v16 or higher)
- Yarn package manager
- A modern web browser
- Sonic Pi or other OSC-compatible software (optional)

### Installation

1. Clone the repository
2. Install dependencies:
   ```bash
   yarn install
   ```

### Running in Standalone Mode

Start both the web application and OSC bridge:

```bash
yarn dev
```

This runs:
- Vite development server on `http://localhost:3000`
- OSC bridge server on WebSocket port 8081

### Running in Client-Server Mode

**Option 1: All on one machine (development)**
```bash
yarn dev:distributed
```

**Option 2: Separate processes**

Terminal 1 - Start the simulation server:
```bash
yarn server
```

Terminal 2 - Start the display client:
```bash
yarn dev
```

Terminal 3 - OSC bridge (if using OSC):
```bash
node server/osc_bridge.js
```

### Configuration

Edit `config/default.js` to customise:
- Network ports and addresses
- OSC settings
- Rendering quality
- Interaction parameters
- Simulation tick rate

Key configuration options:
```javascript
network.server.port: 8080        // WebSocket server port
network.server.accessToken: null // Auth token (auto-generated if null)
osc.bridge.websocketPort: 8081   // OSC bridge WebSocket port
osc.bridge.inputPort: 8080       // OSC input from external apps
osc.bridge.outputPort: 8082      // OSC output to external apps
world.tickRate: 60               // Simulation updates per second
```

## Usage

### Controls

- **Left Click**: Place the selected primitive object
- **Right Click**: Remove an object
- **Middle Mouse + Drag**: Rotate camera view
- **Mouse Wheel**: Zoom in/out
- **Mode Toggle**: Switch between User and Generative modes
- **Tool Toggle**: Switch between Select and Cursor placement modes

### User Mode
In User mode, you control the simulation to generate music:
1. Select a primitive from the menu
2. Click in the 3D space to place objects
3. Objects automatically send OSC messages to your music software
4. Right-click objects to remove them

### Generative Mode
In Generative mode, your music controls the simulation:
1. Switch to Generative mode
2. Send OSC messages from Sonic Pi or other software
3. Objects are created/removed automatically based on incoming messages
4. Manual object placement is disabled

### Cursor Tool (Advanced)
For precise object placement with axis constraints:
1. Select the Cursor tool
2. Press and hold mouse button to see axis guides
3. Press `X`, `Y`, or `Z` whilst dragging to constrain movement
4. Press `A` to place an object at the cursor position

## OSC Integration

### Bridge Architecture
The OSC bridge handles communication between browser and external OSC applications:

- **WebSocket Port**: 8081 (browser ↔ bridge)
- **OSC Input Port**: 8080 (receives from external apps)
- **OSC Output Port**: 8082 (sends to external apps)
- **Address**: 127.0.0.1 (localhost)

### Configuring External Software

Configure your music software (e.g., Sonic Pi) to:
- **Send OSC to**: `127.0.0.1:8080` (bridge receives and forwards to browser)
- **Receive OSC from**: `127.0.0.1:8082` (bridge sends messages from browser)

### Outgoing Messages

#### `/objects/single/update`
Sent periodically by each object with:
- `id`: Unique object identifier (integer)
- `x`, `y`, `z`: Object position (floats)
- `type`: Geometry type (string: 'BoxGeometry', 'SphereGeometry', etc.)
- Additional parameters defined in object's OSCEmitter component

#### `/objects/single/remove`
Sent when an object is removed with:
- `id`: Object identifier
- `type`: Object type
- `position`: Last known position

### Incoming Messages

#### `/objects/single/create`
Create a new object:
- Args: `[type, x, y, z]`
- Type: 0=cube, 1=sphere, 2=cylinder, 3=cone, 4=torus
- Example: `/objects/single/create 1, 1.0, 2.0, 3.0` (creates sphere)

#### `/objects/single/remove`
Remove an object by ID:
- Args: `[id]`
- Example: `/objects/single/remove 5`

#### `/objects/all/remove`
Remove all objects (no arguments)

#### `/mode/set`
Change the application mode:
- Args: `[mode]`
- Example: `/mode/set "user"` or `/mode/set "generative"`

### Example Sonic Pi Code

```ruby
# Send to simulation
use_osc "127.0.0.1", 8080

# Create a sphere at position (0, 5, 0)
osc "/objects/single/create", 1, 0, 5, 0

# Wait a bit
sleep 2

# Switch to user mode
osc "/mode/set", "user"

# Listen for updates from simulation
use_osc_logging true
osc_receive 8082
```

## Project Structure

```
├── src/
│   ├── main.js                  # Application entry point
│   ├── client_world.js          # Browser-based simulation with rendering
│   ├── state_store.js           # Application state management
│   ├── event_bus.js             # Event system for decoupled communication
│   ├── user_object_placement.js # User interaction handling
│   ├── placement_preview.js     # Visual object placement feedback
│   ├── domain/
│   │   └── errors.js            # Custom error classes
│   ├── ecs/
│   │   ├── core/                # ECS framework (Entity, Component, System)
│   │   ├── components/          # Reusable components (Transform, Mesh, etc.)
│   │   └── systems/             # Game logic systems
│   │       ├── three_object_cleanup_system.js  # Centralized Three.js cleanup
│   │       ├── scene_system.js                 # Scene membership management
│   │       ├── transform_system.js             # Position/rotation updates
│   │       ├── cursor_system.js                # 3D cursor (owns visuals)
│   │       ├── snap_point_system.js            # Snap points (owns visuals)
│   │       └── ...                             # Other systems
│   ├── factories/               # Object creation functions
│   ├── event_handlers/          # Input event handling
│   ├── network/                 # Client-side networking
│   │   ├── message_protocol.js  # Network message definitions
│   │   └── network_client.js    # WebSocket client
│   ├── utils/                   # Utilities (error handling, disposables)
│   ├── controllers/             # Stimulus controllers (legacy, being replaced)
│   └── styles/
│       └── main.scss            # Main stylesheet
├── server/
│   ├── simulation/
│   │   ├── core_world.js        # Headless authoritative simulation
│   │   ├── network_server.js    # WebSocket server for client sync
│   │   ├── world_state.js       # State capture and serialisation
│   │   ├── state_delta.js       # Efficient state difference computation
│   │   └── connected_client.js  # Per-client state management
│   ├── osc_bridge.js            # OSC ↔ WebSocket bridge
│   └── start_server.js          # Server entry point
├── config/
│   └── default.js               # Centralised configuration
├── index.html                   # Main HTML file
├── vite.config.js               # Vite build configuration
├── package.json                 # Project dependencies and scripts
└── README.md                    # This file
```

## Development

### Available Scripts

```bash
yarn dev              # Start standalone mode (client + OSC bridge)
yarn dev:distributed  # Start distributed mode (server + client + bridge)
yarn server           # Start server only
yarn build            # Production build
yarn preview          # Preview production build
yarn test             # Run tests
yarn test:ui          # Run tests with UI
yarn validate:config  # Validate configuration
```

### Testing

The project uses Vitest for testing. Tests are located in `__tests__` directories alongside source files.

Run tests:
```bash
yarn test           # Watch mode
yarn test:run       # Single run
yarn test:ui        # Interactive UI
```

Key test suites:
- `core_world.test.js` - Headless simulation logic
- `network_server.test.js` - Client-server networking
- `message_protocol.test.js` - Network message validation
- `errors.test.js` - Error handling
- `disposable.test.js` - Resource cleanup

### Entity-Component-System (ECS)

The simulation uses an ECS architecture for flexibility:

**Entities**: Containers with unique IDs (e.g., a cube, a light)
**Components**: Pure data (e.g., Transform, Mesh, OSCEmitter)
**Systems**: Logic that operates on entities with specific components

Example: Creating an object
```javascript
const entity = world.createEntity()
  .addComponent(new Transform(0, 5, 0))
  .addComponent(new ThreeMesh(geometry, material))
  .addComponent(new OSCEmitter('/object/update'))
  .addComponent(new PrimitiveType('cube'));
```

### Adding New Systems

1. Create a new system in `src/ecs/systems/`
2. Define required components
3. Implement `update(deltaTime)` method
4. Register in `main.js` (client) or `start_server.js` (server)

Example:
```javascript
class MySystem extends System {
  static get requiredComponents() {
    return [Transform, MyComponent];
  }
  
  static get runOn() {
    return ['client', 'server']; // or just ['client']
  }
  
  update(deltaTime) {
    for (const entity of this.entities) {
      // Process entities
    }
  }
}
```

## Network Protocol

The client-server architecture uses a custom message protocol with:

- **Message Types**: Command, broadcast, and response messages
- **Sequence Numbers**: Client commands are sequenced for reliable delivery
- **Acknowledgements**: Server confirms command receipt
- **State Synchronisation**: Delta updates and full state refresh
- **Heartbeat**: Keep-alive mechanism for connection health

Message envelope structure:
```javascript
{
  type: "MESSAGE_TYPE",
  clientId: "uuid-string",
  timestamp: 1234567890,
  sequenceNumber: 42,  // null for broadcasts
  payload: { ... }
}
```

## Troubleshooting

### OSC Bridge Connection Issues
- Ensure bridge server is running (`yarn dev` includes it)
- Check ports 8080, 8081, 8082 aren't in use
- Verify firewall settings allow local network access
- Check browser console for "WebSocket connection opened"

### Client-Server Connection Issues
- Verify server is running (`yarn server`)
- Check `config/default.js` for correct ports
- Look for "Connected to network server" in browser console
- Ensure access token matches between client and server

### Performance Issues
- Reduce number of objects if experiencing lag
- Adjust `world.tickRate` in configuration
- Consider using lower-quality rendering settings
- Check browser console and server terminal for errors

### Common Error Messages
- **"WebSocket connection failed"**: Bridge/server not running
- **"Invalid access token"**: Token mismatch in distributed mode
- **"Maximum reconnection attempts reached"**: Server unreachable
- **"EADDRINUSE"**: Port already in use by another process

## Future Development

### Phase 4: Multi-User Interactive Performance
- [ ] Player queue system with turn management
- [ ] Planning mode for queue participants
- [ ] Object catalogue with interactive previews
- [ ] Adaptive rendering quality per client type
- [ ] Turn timer and notifications
- [ ] Queue status UI

### Phase 5: Rules and Behaviours
- [ ] Visual rule editor
- [ ] Object interaction rules
- [ ] Conditional behaviours based on proximity
- [ ] Rule persistence and sharing

### Phase 6: Advanced Features
- [ ] Object assemblies (combining primitives)
- [ ] Visual snap point system
- [ ] Persistence (save/load worlds)
- [ ] Recording and playback
- [ ] Performance analytics

### Distribution
- [ ] Single executable with embedded Node.js
- [ ] Merge SvelteKit static MPA for UI
- [ ] Package for Sonic Pi community
- [ ] Documentation and tutorials

## Memory Management

This application implements comprehensive memory management to prevent leaks. Key features:

- **Automatic cleanup** when page unloads
- **Hierarchical disposal** pattern for all resources
- **Development memory monitoring** to detect leaks
- **Subscription tracking** for event listeners

For developers adding new features:
- See [docs/cleanup_lifecycle.md](docs/cleanup_lifecycle.md) for detailed lifecycle documentation
- See [docs/quick_cleanup_guide.md](docs/quick_cleanup_guide.md) for common patterns

### Development Memory Tools
```javascript
// Check memory usage
await window.app.memoryStats();

// Trigger cleanup
await window.app.dispose();

// Force GC (Chrome with --js-flags=--expose-gc)
window.app.gc();
```

Memory monitoring runs automatically in development mode.

## Contributing

This project is currently in active development. Contributions, bug reports, and feature suggestions are welcome.

## Licence

[Licence information to be added]

## Acknowledgements

Built with:
- [Three.js](https://threejs.org/) - 3D graphics
- [osc.js](https://github.com/colinbdclark/osc.js/) - OSC protocol
- [Sonic Pi](https://sonic-pi.net/) - Live coding music (target platform)

---

**Status**: Active Development (Phase 3 - Client-Server Architecture)
