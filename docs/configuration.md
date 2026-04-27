# Configuration Guide

The application uses a centralized configuration system located in `config/default.js`.

## Environment Variables

Configuration values can be overridden using environment variables:

### Network Configuration

- `SERVER_PORT` - Server port (default: 8080)
- `SERVER_HOST` - Server host (default: 0.0.0.0)
- `MAX_CLIENTS` - Maximum connected clients (default: 20)
- `ACCESS_TOKEN` - Authentication token (default: auto-generated)
- `SERVER_URL` - Client connection URL (default: ws://localhost:8080)

### OSC Configuration

- `OSC_WS_PORT` - OSC bridge WebSocket port (default: 8081)
- `OSC_IN_PORT` - OSC input port (default: 8080)
- `OSC_OUT_PORT` - OSC output port (default: 8082)
- `OSC_OUT_ADDRESS` - OSC output address (default: 127.0.0.1)

### World Configuration

- `TICK_RATE` - Simulation ticks per second (default: 60, range: 1-120)
- `DELTA_THRESHOLD` - State change threshold (default: 0.01)
- `MAX_ENTITIES` - Maximum entities warning threshold (default: 1000)

### Player Queue Configuration

- `QUEUE_ENABLED` - Enable player queue system (default: false)
- `TURN_DURATION` - Turn duration in ms (default: 60000)
- `PLANNING_SLOTS` - Number of planning slots (default: 10)

### Logging Configuration

- `LOG_LEVEL` - Logging level: debug|info|warn|error (default: info)
- `DEBUG` - Debug namespaces (default: app:*)
- `NODE_ENV` - Environment: development|production (default: development)

## Configuration Sections

### `network`

Controls client-server communication.

**Server settings** (`network.server`):
- `port`: Port number (1024-65535)
- `host`: Bind address
- `maxClients`: Maximum concurrent clients (1-100)
- `accessToken`: Authentication token (null = auto-generate)

**Client settings** (`network.client`):
- `serverUrl`: WebSocket server URL
- `reconnectDelay`: Initial reconnect delay in ms
- `maxReconnectDelay`: Maximum reconnect delay in ms
- `maxReconnectAttempts`: Maximum reconnection attempts
- `heartbeatInterval`: Heartbeat interval in ms
- `commandTimeout`: Command timeout in ms

**Heartbeat** (`network.heartbeat`):
- `interval`: Check interval in ms
- `timeout`: Timeout threshold in ms

### `interaction`

Controls user input behavior.

**Mouse** (`interaction.mouse`):
- `dragThreshold`: Pixels required to trigger drag (default: 3)
- `clickTimeout`: Maximum time for click vs hold (default: 300ms)
- `buttons`: Mouse button constants

**Cursor** (`interaction.cursor`):
- `pulseSpeed`: Animation speed (default: 0.003)
- `pulseAmplitude`: Pulse scale factor (default: 0.1)
- `size`: Base cursor size
- Ring/crosshair dimensions

### `rendering`

Three.js rendering configuration.

**Perspective Camera** (`rendering.cameras.perspective`):
- `fov`: Field of view (default: 75)
- `near`: Near clipping plane (default: 0.1)
- `far`: Far clipping plane (default: 1000)
- `defaultDistance`: Camera distance from origin
- `minDistance`/`maxDistance`: Zoom limits
- `defaultPosition`: Starting position {x, y, z}

**Orthographic Camera** (`rendering.cameras.orthographic`):
Left and right need to be multiplied by aspect ratio of viewport to avoid stretching.
- `left`: Left plane of camera frustrum (default -19.18)
- `right`: Right plane of camera frustrum (default 19.18)
- `top`: Top plane of camera frustrum (default 19.18)
- `bottom`: Bottom plane of camera frustrum (default -19.18)

**Grid** (`rendering.grid`):
- `size`: Grid cell size (default: 1.0)
- `lineWidth`: Line thickness
- `fadeDistance`: Distance fade factor
- `color`: Grid color (hex)
- `planeSize`: Overall grid plane size

**Lights** (`rendering.lights`):
- `ambient`: Ambient light settings
- `directional`: Directional light settings
- `accent`: Accent/fill light settings

**Shadows** (`rendering.shadows`):
- `enabled`: Enable shadow mapping
- `type`: Shadow algorithm (Basic|PCF|PCFSoft|VSM)
- `mapSize`: Shadow map resolution
- `camera`: Shadow camera frustum

**Renderer** (`rendering.renderer`):
- `antialias`: Enable antialiasing
- `clearColor`: Background color (hex)
- `physicallyCorrectLights`: Use physically-based lighting

**Orbit Controls** (`rendering.orbitControls`):
- `enableDamping`: Smooth camera movement
- `dampingFactor`: Damping strength
- `screenSpacePanning`: Pan in screen space vs world space

### `snapping`

Object snapping behavior.

- `enabled`: Enable snapping (default: false)
- `threshold`: Snap distance threshold (default: 2.0)
- `alignmentThreshold`: Alignment sensitivity (default: 0.7)
- `visualFeedback**: Show snap points visually

### primitives

Default geometry and material settings for 3D primitives.

**Geometry dimensions***:
- `cube`: width, height, depth (default: 2x2x2)
- `sphere`: radius, segments (default: 1.2, 32x16)
- `cylinder`: radii, height, segments (default: 1, 1, 2, 32)
- `cone`: radius, height, segments (default: 1, 2, 32)
- `torus`: radius, tube, segments (default: 1, 0.4, 16x100**

**Materials** (primitives.materials):
- `defaultColor`: null = random color
- `transparent`: Enable transparency
- `opacity`: Material opacity (0-1)

### lifecycle

Entity lifecycle management.

- `defaultMaxAge`: Default entity lifespan (Infinity = permanent)
- `gcInterval`: Garbage collection check interval (default: 5000ms)

### playerQueue

Multi-player turn-based system (Phase 4).

- `enabled`: Enable player queue
- `turnDuration`: Turn length in ms
- `planningSlots`: Number of objects players can plan
- `warningTime`: Warning before turn ends
- `gracePeriod**: Extra time after turn expires

### osc

OSC communication settings.

**Bridge** (osc.bridge):
- `websocketPort`: WebSocket port for browser connection
- `inputPort`: UDP port for incoming OSC
- `outputPort`: UDP port for outgoing OSC
- `outputAddress**: Target IP for OSC messages

**Emitter** (osc.emitter):
- `defaultInterval`: Default message interval
- `defaultLoop`: Default loop behavior
- `defaultEnabled`: Default enabled state

### ui
UI behavior settings.

- `notificationDuration`: Notification display time (ms)
- `animationDuration`: UI animation duration (ms)
- `defaultMode`: Starting mode (0=USER, 1=GENERATIVE)
- `defaultPrimitive`: Starting primitive (0=CUBE, etc.)
- `defaultTool`: Starting tool (0=SELECT, 1=CURSOR)

## Usage Examples

### Accessing Configuration
```
import { getConfig } from '../config/default.js';

// Get a value
const snapThreshold = getConfig('snapping.threshold');

// Get nested value
const cameraFov = getConfig('rendering.cameras.perspective.fov');

// In constructor
class MyClass {
  constructor() {
    this.dragThreshold = getConfig('interaction.mouse.dragThreshold');
  }
}
```

### Setting Configuration at Runtime
```
import { setConfig } from '../config/default.js';

// Change a value
setConfig('snapping.enabled', true);

// Change nested value
setConfig('rendering.cameras.perspective.fov', 90);
```

### Checking Environment
```
import { isDevelopment, isProduction } from '../config/default.js';

if (isDevelopment()) {
  console.log('Running in development mode');
}

if (isProduction()) {
  // Disable verbose logging
}
```

### Environment-Specific Configuration
```
# Start server with custom settings
SERVER_PORT=9000 TICK_RATE=30 npm run server

# Start with debug logging
DEBUG=app:* LOG_LEVEL=debug npm run dev

# Production mode
NODE_ENV=production npm start
```

## Validation

Configuration is validated on load. Invalid values will throw errors:
```
// Valid ranges are enforced:
// - tickRate: 1-120
// - server.port: 1024-65535
// - server.maxClients: 1-30
// - dragThreshold: >= 0
// - snapThreshold: >= 0
```

## Adding New Configuration

To add new configuration options:

1. Add to `config/default.js`:
```
myNewFeature: {
  enabled: true,
  timeout: 5000,
}
```
2. Add validation if needed:
```
if (cfg.myNewFeature.timeout < 1000) {
  throw new Error('myNewFeature.timeout must be >= 1000');
}
```
3.Document in this file under appropriate section
4.Use in code:
```
const timeout = getConfig('myNewFeature.timeout');
```

## Best Practices

### Security

#### Access Tokens
Access tokens are used to authenticate clients connecting to the server.

**Development:**
- The server uses a hardcoded mock token: `dev-token-12345`
- This is convenient for local testing but **NEVER use in production**

**Production:**
- Generate a secure token using Node.js crypto:
```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
- Set it via environment variable:
```bash
  ACCESS_TOKEN=your_generated_token_here yarn server
```
- Or configure it in your deployment platform's secrets/environment variables

**Security Notes:**
- Tokens are generated server-side only using `crypto.randomBytes()`
- Never generate tokens in client code
- Never commit production tokens to version control
- Rotate tokens regularly in production environments

### General

1. Always use getConfig() instead of accessing config directly
2. Cache config values in constructors rather than calling getConfig() repeatedly
3. Provide sensible defaults for all values
4. Validate ranges for numeric values
5. Use environment variables for deployment-specific settings
6. Document all new configuration options

## Troubleshooting

### "Configuration path not found" error

This means you're trying to access a config path that doesn't exist:

```
// ❌ Wrong
const value = getConfig('nonexistent.path');

// ✅ Correct - check config/default.js for valid paths
const value = getConfig('network.server.port');
```

### Configuration not being used

Ensure you're importing from the correct location:

```
// ✅ Correct
import { getConfig } from '../../../config/default.js';

// ❌ Wrong - relative path might be incorrect
import { getConfig } from '../config/default.js';
```

### Environment variable not working

1. Check variable name matches exactly (case-sensitive)
2. Restart the application after setting environment variables
3. Verify with: `console.log(process.env.YOUR_VAR)`
```
