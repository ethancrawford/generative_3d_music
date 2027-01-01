# Generative 3D Music

This project is an interactive generative 3D art and music performance system.
It is intended for use during livecoding performances to assist with two tasks, described from the human performer's point of view:

## Musical mode

Here, the human is the **musician**, and this software the visual artist. The human is live coding music in their favourite OSC-messaging capable live coding tool such as Sonic Pi, and while doing so they send OSC messages to this software containing predefined structured metadata describing the musical state of the performance. The software then parses and interprets these messages into matching rules and executes corresponding commands that generate visuals with Three.js accordingly.

## Artist mode

In this mode, the human is the **visual artist**, and this software acts as a helper for creating generative music in response to the visuals. The human creates visuals on the canvas, and this software uses matching rules to execute commands to create OSC messages containing structured metadata describing musical state. I would assume it would be up to the external live coding tool to define its own library routines that parse these into direct live coding commands, though that is up for discussion, as artist mode is still incomplete.

_In both modes, the rules in the middle are intended to eventually become user editable in a simple UI of some kind, so that the human always has the option of a high degree of creative control over the generative processes._

The two modes are intended to be able to be toggled by the user at will.

## Current Status

**Phase: Musical Mode - Generative Visual System**
- ✅ Musical metadata interpretation (OSC → domain objects)
- ✅ Rules-based visual generation (metadata → commands)
- ✅ Scene director with archetype management
- ✅ Procedural object placement with multiple algorithms
- ✅ Object library with rich metadata
- ⚠️ Network mode (client-server) implemented but not currently used
- 🚧 Model loading, camera choreography

**See [HANDOVER.md](HANDOVER.md) for complete implementation status and architecture details.**

## Architecture Overview

### Generative Visual Pipeline

The system creates visual compositions automatically in response to musical metadata from Sonic Pi:

```
┌──────────────┐
│   Sonic Pi   │  Sends musical metadata via OSC
│ (Live Coding)│  (loops, tension, narrative, etc.)
└──────┬───────┘
       │ OSC
   ┌───┴────────────┐
   │  OSC Bridge    │  WebSocket ↔ OSC translation
   └───┬────────────┘
       │ WebSocket
   ┌───┴───────────────────────────────────┐
   │  Generative Visual Pipeline           │
   │                                       │
   │  1. Metadata Interpreter              │
   │     OSC → Rich domain objects         │
   │                                       │
   │  2. Rules Engine                      │
   │     Metadata → Visual commands        │
   │     (JSON-defined, user-editable)     │
   │                                       │
   │  3. Scene Director                    │
   │     Manages archetypes & aesthetics   │
   │     Ensures visual coherence          │
   │                                       │
   │  4. Object Library                    │
   │     Queryable object repository       │
   │     Rich metadata (tags, affinity)    │
   │                                       │
   │  5. Procedural Generation             │
   │     Commands → 3D objects in scene    │
   │     Multiple placement algorithms     │
   │                                       │
   └───────────────┬───────────────────────┘
                   │
           ┌───────┴────────┐
           │  Three.js      │  Visual output
           │  Renderer      │
           └────────────────┘
```

**Key Modes:**
- **Visual Mode**: (most incomplete) User places objects → generates OSC for music
- **Musical Mode** (in progress): Sonic Pi sends metadata → generates visuals
- **Autonomous Mode** (future): System handles both music and visuals

### Distributed Mode (Implemented but Not Currently Used)

The system also supports client-server architecture for multi-user interaction:
- **Server**: Authoritative simulation in Node.js
- **Display Client**: High-fidelity visualisation
- **Control Clients**: Mobile/tablet interfaces
- Currently configured for standalone operation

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

### Generative Visual System (Current Focus)
- **Musical Metadata Interpretation**: OSC messages parsed into rich domain objects (tension, energy, loops, phrases)
- **Rules Engine**: JSON-defined rules map musical events to visual commands
- **Scene Archetypes**: Three visual "worlds" (Geometric Void, Organic Flow, Kinetic Narrative)
- **Scene Director**: Manages aesthetic coherence, smooth archetype transitions, palette management
- **Object Library**: 5+ primitive objects with rich metadata (emotional qualities, archetype affinity, tags)
- **Procedural Placement**: Multiple algorithms (grid, scatter, radial) with archetype-aware positioning
- **Object Ownership**: Visual objects linked to musical loops, removed when loops stop
- **Real-time Adaptation**: Scene responds to tension, energy, and narrative changes from music

### Core Functionality
- **3D Primitives**: Cube, sphere, cylinder, cone, torus with configurable properties
- **OSC Integration**: Bidirectional OSC communication via WebSocket bridge
- **ECS Architecture**: Entity-Component-System design for flexible simulation logic
- **Automatic Cleanup**: Comprehensive resource management prevents memory leaks

### Client-Server Features (In Progress)
- **Authoritative Server**: Headless Node.js simulation for multi-client synchronisation
- **Network Protocol**: Custom message protocol with sequence numbers and acknowledgements
- **State Synchronisation**: Delta updates and full state refresh mechanisms
- **Auto-reconnection**: Resilient client connections with exponential backoff
- **Error Handling**: Comprehensive error types and centralised error management

### Planned Features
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

- Node.js (v26 or higher)
- PNPM package manager
- A modern web browser
- Sonic Pi or other OSC-compatible software (optional)

### Installation

1. Clone the repository
2. Install dependencies:
   ```bash
   pnpm install
   ```

### Running in Standalone Mode

Start both the web application and OSC bridge:

```bash
pnpm dev
```

This runs:
- Vite development server on `http://localhost:3000`
- OSC bridge server on WebSocket port 8081

### Running in Client-Server Mode

**Separate processes***

Terminal 1 - Start the simulation server:
```bash
pnpm server
```

Terminal 2 - Start the display client:
```bash
pnpm client
```

Terminal 3 - OSC bridge (if using OSC):
```bash
pnpm bridge
```

### Configuration

Edit `config/default.js` to customise:
- Network ports and addresses
- OSC settings
- **Scene defaults (archetype, palette)**
- Rendering quality
- Simulation tick rate

Key configuration options:
```javascript
network.server.port: 8080          // WebSocket server port
network.server.accessToken: null   // Auth token (auto-generated if null)
osc.bridge.websocketPort: 8081     // OSC bridge WebSocket port
osc.bridge.inputPort: 8080         // OSC input from Sonic Pi
osc.bridge.outputPort: 8082        // OSC output to Sonic Pi
scene.defaultArchetype: 'geometric_void'  // Starting archetype
scene.defaultPalette: [...]        // Fallback color palette
world.tickRate: 60                 // Simulation updates per second
```

## Usage

### Musical Mode (Current Primary Use)

In Musical Mode, Sonic Pi compositions drive the visual generation:

1. **Start the system**:
   ```bash
   pnpm dev
   ```

2. **In Sonic Pi**, send OSC messages to control visuals:
   ```ruby
   # Start performance
   osc "/macro/performance/start", 120, 42, "geometric_void"

   # Start a loop - creates objects
   osc "/meso/loop/start", "drums", "rhythmic", 0.8, "section"

   # Change tension - affects colors/placement
   osc "/macro/narrative/tension", 0.7

   # Stop loop - removes objects
   osc "/meso/loop/stop", "drums", "gradual", 3.0

   # Change archetype - transforms entire scene
   osc "/macro/aesthetic/archetype", "organic_flow", 8.0
   ```

3. **Watch the scene evolve** based on your musical composition

### Development/Testing Mode

Use the browser console to test without Sonic Pi:

```javascript
// Send mock OSC messages
mockOSC.performanceStart({ tempo: 120, seed: 42, archetype: 'geometric_void' });
mockOSC.loopStart({ id: 'drums', loopType: 'rhythmic', intensity: 0.7 });
mockOSC.narrativeTension(0.8);
mockOSC.changeArchetype({ archetype: 'organic_flow', blendDuration: 8.0 });

// Run automated test sequence
await mockOSC.runSimpleSequence();

// Check system stats
rulesEngine.getStats();
sceneDirector.getState();
proceduralGenSystem.getStats();
```

### Visual Mode

In Visual Mode, you manually place objects that send OSC to music software:
1. Select a primitive from the menu
2. Click in the 3D space to place objects
3. Objects automatically send OSC messages
4. Right-click objects to remove them

**Note**: Most development focus is currently on Musical Mode.

## OSC Integration

### Musical Metadata Protocol

The system uses a hierarchical OSC message protocol designed for musical performances:

#### MACRO Level (Rare, anywhere from ~ 30 seconds to a few minutes apart)
Global performance structure and aesthetic changes:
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

#### MESO Level (Moderate, ~every 4-16 beats)
Musical phrases, loops, and textural changes:
```
/meso/loop/start <id> <type> <intensity> <persistence>
/meso/loop/stop <id> <despawn> <duration>
/meso/phrase/begin <id> <character> <harmony> <durationBeats>
/meso/phrase/end <id>
/meso/texture/change <density> <brightness>
/meso/harmony/shift <quality> <tension>
```

#### MICRO Level (Frequent, per beat/note)
The steady pulse of the piece, with `beatNum` counting from 1 in each bar. In the `machine`
archetype, machines grow on the first beat of every bar:
```
/micro/beat/trigger <intensity> <beatNum> <barNum>
```
A hit within a loop's own pattern, such as a snare. Each one adds a part to that loop's
machine, so send only the hits that should count:
```
/micro/loop/hit <loopId> <name> <intensity>
```
Planned:
```
/micro/note/on <pitch> <velocity> <timbre> <loopId>
```

### Example Sonic Pi Usage

```ruby
use_bpm 120

# Start performance with archetype
osc_send "127.0.0.1", 9000, "/macro/performance/start", 120, 42, "geometric_void"

live_loop :drums do
  # Start loop - spawns visual objects
  osc_send "127.0.0.1", 9000, "/meso/loop/start", "drums", "rhythmic", 0.8, "section"

  16.times do
    sample :drum_heavy_kick
    sleep 0.5
  end

  # Stop loop - removes visual objects
  osc_send "127.0.0.1", 9000, "/meso/loop/stop", "drums", "gradual", 4.0
  stop
end

live_loop :tension_control do
  # Update scene tension based on musical development
  osc_send "127.0.0.1", 9000, "/macro/narrative/tension", 0.7
  sleep 8
end
```

### Bridge Architecture
The OSC bridge handles communication between browser and Sonic Pi:

- **WebSocket Port**: 8081 (browser ↔ bridge)
- **OSC Input Port**: 8080 (receives from Sonic Pi)
- **OSC Output Port**: 8082 (sends to Sonic Pi)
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
- `type`: Geometry type for primitives (string: 'BoxGeometry', 'SphereGeometry', etc.), or 'Model' for loaded models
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
id, position, type = sync "/osc*/objects/single/update"
```

## Project Structure

```
├── src/
│   ├── main.js                   # Application entry point
│   ├── client_world.js           # Browser-based simulation with rendering
│   ├── state_store.js            # Application state management
│   ├── event_bus.js              # Event system for decoupled communication
│   ├── user_object_placement.js  # User interaction handling
│   ├── placement_preview.js      # Visual object placement feedback
│   ├── object_snapping.js        # Domain object representing object snapping logic
│   ├── stimulus_application.js   # Stimulus application entry point
│   ├── domain/                   # Domain separated entities, services and utilities
│   │   ├── errors.js             # Custom error classes
│   │   ├── music/
│   │   │    ├── MetadataInterpreter.js  # Translates Metadata into eventBus events
│   │   │    ├── MusicMetadata.js        # Domain entities representing incoming Musical Metadata from OSC messages
│   │   │    └── OSCMessageParser.js     # Parses incoming OSC messages and constructs MusicMetadata objects
│   │   ├── rules/
│   │   │   ├── RuleEvaluator.js  # Evaluates rules against metadata and generates commands
│   │   │   ├── RuleLibrary.js    # Repository that manages rule storage and retrieval
│   │   │   └── RuleSchema.js     # Schema and validation for generative rules
│   │   └── visual/
│   │       ├── placement/                        # Domain folder for 3d positioning/placement algorithms of objects
│   │       │   ├── GridPlacement.js              # Algorithm for arranging objects in a grid
│   │       │   ├── PlacementAlgorithm.js         # Base class for a 3d object placement algorithm
│   │       │   ├── PlacementRegistry.js          # Manages placement algorithms
│   │       │   ├── RadialPlacement.js            # Algorithm for arranging objects in a radial pattern
│   │       │   └── ScatterPlacement.js           # Algorithm for arranging objects randomly in a region
│   │       ├── ObjectLibrary.js            # Repository of 3D object definitions for visual mode
│   │       ├── ObjectMetadata.js           # Schema and defaults for metadata domain entities of 3d objects
│   │       ├── SceneArchetype.js           # Domain entity that holds characteristics of a particular 3d scene archetype
│   │       ├── SceneDirector.js            # Service that manages scene state, archetypes, and transitions
│   │       ├── SceneState.js               # Domain entity that contains current state of an instanced scene archetype
│   │       ├── VisualCommand.js            # High level instructions that map to ECS operations
│   │       ├── archetype-definitions.json  # Properties describing available scene archetypes
│   │       └── object-library.json         # Properties describing available 3d objects for scenes
│   ├── ecs/
│   │   ├── core/                         # ECS framework (Entity, Component, System)
│   │   ├── components/                   # Reusable components (Transform, Mesh, etc.)
│   │   └── systems/                      # Game logic systems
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
pnpm server           # Start server only
pnpm bridge           # Start OSC Bridge only
pnpm client           # Start client only
pnpm build            # Production build
pnpm preview          # Preview production build
pnpm test             # Run tests
pnpm test:ui          # Run tests with UI
pnpm validate:config  # Validate configuration
```

### Testing

The project uses Vitest for testing. Tests are located in `__tests__` directories alongside source files.

Run tests:
```bash
pnpm test           # Watch mode
pnpm test:run       # Single run
pnpm test:ui        # Interactive UI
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
- Ensure bridge server is running (`pnpm dev` includes it)
- Check ports 8080, 8081, 8082 aren't in use
- Verify firewall settings allow local network access
- Check browser console for "WebSocket connection opened"

### Client-Server Connection Issues
- Verify server is running (`pnpm server`)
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

### Immediate Priorities

#### 1. Camera Choreography
Dynamic camera based on scene state:
- Implement camera movement strategies (static, orbit, following)
- Use archetype `cameraStyle` preferences
- Smooth transitions between camera states
- Focus on objects or groups

**Files to create**:
- `src/ecs/systems/camera_choreography_system.js`
- Update `SceneDirector` to control camera

#### 2. Model Loading Support
Support .glb files beyond primitives:
- Implement GLTFLoader integration
- Handle model caching and instantiation
- Apply palette colors to loaded models
- Update `object-library.json` with model entries

**Files to modify**:
- `src/ecs/systems/procedural_generation_system.js` - `_createObjectEntity()`
- `src/domain/visual/ObjectLibrary.js` - Model loading logic

#### 3. Advanced Placement Algorithms
Add more sophisticated placement patterns:
- Wave Function Collapse algorithm for 'smart' placement of objects or composite object components

**Files to modify**:
- `src/domain/visual/placement/` - Add new algorithm files
- `PlacementRegistry.js` - Register new algorithms

### Medium Priority

- **Lighting System**: Dynamic lighting responding to mood/archetype
- **More Archetypes**: Urban/Industrial, Cosmic/Space, Chaotic/Glitch
- **Advanced Rules**: More sophisticated mappings
- **Performance Optimization**: Object pooling, LOD, complexity management

### Lower Priority

- **GUI Rule Editor**: Visual rule builder interface
- **Scene Recording**: Capture and replay performances
- **Particle Effects**: Trails, explosions, ambient particles
- **Multi-User Mode**: Use existing client-server architecture for audience participation
- **Artificial Life Simulation Mode**: A kind of visual mode inspired by both the SimTunes game by Maxis and the late 90's artificial life simulation, Technosphere, where the host and audiences can add objects representing 'creatures' or 'mechanisms' that can have components added to them, that add behaviours or visual qualities that influence the generated music.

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
