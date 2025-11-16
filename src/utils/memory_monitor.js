// src/utils/memory_monitor.js

/**
 * Development tool for detecting memory leaks
 * Uses modern APIs when available, with graceful fallbacks
 */
export class MemoryMonitor {
  constructor() {
    this.snapshots = [];
    this.isMonitoring = false;
    this.intervalId = null;
    this.useModernAPI = this.checkModernAPISupport();
  }

  /**
   * Check which memory APIs are available
   */
  checkModernAPISupport() {
    // Check for modern API
    if (typeof performance !== 'undefined' &&
        typeof performance.measureUserAgentSpecificMemory === 'function') {
      return 'modern';
    }

    // Check for deprecated API (Chrome-only, but still works)
    if (typeof performance !== 'undefined' &&
        performance.memory) {
      return 'legacy';
    }

    return 'none';
  }

  /**
   * Take a memory snapshot using available API
   */
  async takeSnapshot() {
    const timestamp = Date.now();

    try {
      if (this.useModernAPI === 'modern') {
        // Use modern API (Chrome 89+ with cross-origin isolation)
        const memory = await performance.measureUserAgentSpecificMemory();

        // Sum up all byte usage
        let totalBytes = 0;
        const breakdown = {};

        if (memory.breakdown) {
          for (const entry of memory.breakdown) {
            totalBytes += entry.bytes;
            const type = entry.types?.join('/') || 'unknown';
            breakdown[type] = entry.bytes;
          }
        }

        return {
          timestamp,
          bytes: totalBytes,
          breakdown,
          api: 'modern'
        };

      } else if (this.useModernAPI === 'legacy') {
        // Use legacy API (deprecated but widely supported)
        return {
          timestamp,
          bytes: performance.memory.usedJSHeapSize,
          totalBytes: performance.memory.totalJSHeapSize,
          limit: performance.memory.jsHeapSizeLimit,
          api: 'legacy'
        };

      } else {
        // No memory API available - use heuristic approach
        // Count major object types we know about
        const appState = this.estimateMemoryFromState();

        return {
          timestamp,
          estimated: true,
          ...appState,
          api: 'none'
        };
      }
    } catch (err) {
      console.warn('[MemoryMonitor] Error taking snapshot:', err);
      return null;
    }
  }

  /**
   * Estimate memory usage from application state
   * This is a fallback when no memory API is available
   */
  estimateMemoryFromState() {
    const counts = {
      entities: 0,
      systems: 0,
      subscriptions: 0,
      meshes: 0
    };

    try {
      if (window.app?.world) {
        counts.entities = window.app.world.entities?.size || 0;
        counts.systems = window.app.world.systems?.size || 0;
      }

      if (window.app?.eventBus) {
        // Count total subscriptions across all events
        for (const listeners of window.app.eventBus.listeners.values()) {
          counts.subscriptions += listeners.length;
        }
      }
    } catch (err) {
      // Ignore errors accessing app state
    }

    return counts;
  }

  /**
   * Start monitoring memory usage
   * @param {number} interval - Sampling interval in ms
   */
  async start(interval = 5000) {
    if (this.isMonitoring) {
      return;
    }

    this.isMonitoring = true;
    this.snapshots = [];

    // Take initial snapshot
    const initial = await this.takeSnapshot();
    if (initial) {
      this.snapshots.push(initial);
    }

    this.intervalId = setInterval(async () => {
      const snapshot = await this.takeSnapshot();
      if (snapshot) {
        this.snapshots.push(snapshot);

        // Keep only last 100 snapshots
        if (this.snapshots.length > 100) {
          this.snapshots.shift();
        }
      }
    }, interval);

    const apiName = this.useModernAPI === 'modern' ? 'modern API' :
                    this.useModernAPI === 'legacy' ? 'legacy API (deprecated)' :
                    'state estimation (no memory API available)';

    console.log(`🔍 Memory monitoring started using ${apiName}`);
  }

  /**
   * Stop monitoring
   */
  stop() {
    if (!this.isMonitoring) {
      return;
    }

    this.isMonitoring = false;

    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }

    console.log('🔍 Memory monitoring stopped');
    this.printReport();
  }

  /**
   * Print memory usage report
   */
  printReport() {
    if (this.snapshots.length === 0) {
      console.log('No snapshots collected');
      return;
    }

    const first = this.snapshots[0];
    const last = this.snapshots[this.snapshots.length - 1];
    const duration = ((last.timestamp - first.timestamp) / 1000).toFixed(1);

    console.log('📊 Memory Usage Report:');
    console.log(`   Duration: ${duration}s`);
    console.log(`   Samples: ${this.snapshots.length}`);

    if (first.api === 'modern' || first.api === 'legacy') {
      // Show byte-based metrics
      const startBytes = first.bytes || 0;
      const endBytes = last.bytes || 0;
      const diff = endBytes - startBytes;

      console.log(`   Memory: ${this.formatBytes(startBytes)} → ${this.formatBytes(endBytes)}`);
      console.log(`   Change: ${diff >= 0 ? '+' : ''}${this.formatBytes(diff)}`);

      // Show trend
      if (this.snapshots.length >= 3) {
        const trend = this.calculateTrend();
        if (Math.abs(trend) > 100000) { // 100 KB threshold
          const trendStr = trend > 0 ? '+' : '';
          console.log(`   Trend: ${trendStr}${this.formatBytes(trend)}/sample`);

          if (trend > 1000000) { // 1 MB per sample
            console.warn('   ⚠️  Significant memory growth detected!');
          }
        }
      }

    } else {
      // Show state-based metrics
      console.log('   Entity count:', first.entities, '→', last.entities);
      console.log('   System count:', first.systems, '→', last.systems);
      console.log('   Subscription count:', first.subscriptions, '→', last.subscriptions);

      const entityDiff = last.entities - first.entities;
      const subDiff = last.subscriptions - first.subscriptions;

      if (entityDiff > 50) {
        console.warn(`   ⚠️  Entity count grew by ${entityDiff}`);
      }
      if (subDiff > 20) {
        console.warn(`   ⚠️  Subscription count grew by ${subDiff} (possible leak)`);
      }
    }
  }

  /**
   * Calculate memory trend (average change per snapshot)
   */
  calculateTrend() {
    if (this.snapshots.length < 2) {
      return 0;
    }

    const diffs = [];
    for (let i = 1; i < this.snapshots.length; i++) {
      const prev = this.snapshots[i - 1].bytes || 0;
      const curr = this.snapshots[i].bytes || 0;
      diffs.push(curr - prev);
    }

    return diffs.reduce((a, b) => a + b, 0) / diffs.length;
  }

  /**
   * Format bytes to human-readable format
   */
  formatBytes(bytes) {
    if (bytes === 0) return '0 B';
    if (!bytes) return 'N/A';

    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(Math.abs(bytes)) / Math.log(k));

    return (bytes / Math.pow(k, i)).toFixed(2) + ' ' + sizes[i];
  }
}

// Create global instance in development
let globalMonitor = null;

export function startMemoryMonitoring(interval = 5000) {
  // Check both Vite and Node environments
  const isDev = (typeof import.meta !== 'undefined' && import.meta.env?.DEV) ||
                (typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production');

  if (isDev) {
    if (!globalMonitor) {
      globalMonitor = new MemoryMonitor();
    }
    globalMonitor.start(interval);
  }
}

export function stopMemoryMonitoring() {
  if (globalMonitor) {
    globalMonitor.stop();
  }
}

export function getMemoryMonitor() {
  return globalMonitor;
}
