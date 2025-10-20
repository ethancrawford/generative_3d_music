import debug from 'debug';
import { CoreWorld } from './simulation/core_world.js';
import { TransformSystem } from '../src/ecs/systems/transform_system.js';
import { OSCSystem } from '../src/ecs/systems/osc_system.js';
import { SnapPointSystem } from '../src/ecs/systems/snap_point_system.js';
import { EventBus } from '../src/event_bus.js';
import { StateStore } from '../src/state_store.js';

const log = debug('app:server');
log.log = console.log.bind(console);

async function startServer() {
  const stateStore = new StateStore();
  const eventBus = new EventBus();

  // Create headless world
  const world = new CoreWorld(stateStore, eventBus);

  // Add systems
  world.addSystem(new TransformSystem(world));
  world.addSystem(new OSCSystem(world, eventBus));
  world.addSystem(new SnapPointSystem(world, eventBus, null)); // null = no rendering

  // Setup and start with networking enabled
  try {
    world.setup(true); // true enables networking

    // TODO: Remove hardcoded dummy token once the SvelteKit UI is merged
    if (process.env.NODE_ENV !== 'production') {
      world.networkServer.accessToken = 'dev-token-12345';
      console.log('[START] Using development token (hardcoded)');
    }
    stateStore.set('worldRunning', true);
    world.start();

    log('Server started successfully');
    log(`Network access token: ${world.networkServer.accessToken}`);
    log('Server running... Press Ctrl+C to stop');

    // Graceful shutdown
    process.on('SIGINT', async () => {
      log('\nShutting down server...');
      stateStore.set('worldRunning', false);
      await world.stop();
      process.exit(0);
    });

  } catch (err) {
    log('Failed to start server:', err);
    process.exit(1);
  }
}

startServer();
