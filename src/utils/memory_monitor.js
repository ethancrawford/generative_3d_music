// src/utils/memory_monitor.js

/**
 * Development tool for detecting memory leaks
 * Only active in development mode
 */
export class MemoryMonitor {
  constructor() {
    this.snapshots = [];
    this.isMonitoring = false;
    this.intervalId = null;
  }

  /**
   * Start monitoring memory usage
   * @param {number} interval - Sampling interval in ms
   */
  start(interval = 5000) {
    if (this.isMonitoring) {
      return;
    }

    this.isMonitoring = true;
    this.snapshots = [];

    this.intervalId = setInterval(() => {
      this.takeSnapshot();
    }, interval);

    console.log('🔍 Memory monitoring started');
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
   * Take a memory snapshot
   */
  takeSnapshot() {
    if (!performance.memory) {
      console.warn('performance.memory not available');
      return;
    }

    const snapshot = {
      timestamp: Date.now(),
      usedJSHeapSize: performance.memory.usedJSHeapSize,
      totalJSHeapSize: performance.memory.totalJSHeapSize,
      jsHeapSizeLimit: performance.memory.jsHeapSizeLimit
    };

    this.snapshots.push(snapshot);

    // Keep only last 100 snapshots
    if (this.snapshots.length > 100) {
      this.snapshots.shift();
    }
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

    const usedDiff = last.usedJSHeapSize - first.usedJSHeapSize;
    const totalDiff = last.totalJSHeapSize - first.totalJSHeapSize;

    console.log('📊 Memory Usage Report:');
    console.log(`   Duration: ${((last.timestamp - first.timestamp) / 1000).toFixed(1)}s`);
    console.log(`   Used Heap: ${this.formatBytes(first.usedJSHeapSize)} → ${this.formatBytes(last.usedJSHeapSize)}`);
    console.log(`   Change: ${usedDiff >= 0 ? '+' : ''}${this.formatBytes(usedDiff)}`);
    console.log(`   Total Heap: ${this.formatBytes(first.totalJSHeapSize)} → ${this.formatBytes(last.totalJSHeapSize)}`);

    // Warning if memory increased significantly
    if (usedDiff > 10 * 1024 * 1024) { // 10 MB
      console.warn('⚠️  Significant memory increase detected! Possible memory leak.');
    }

    // Show trend
    if (this.snapshots.length >= 3) {
      const trend = this.calculateTrend();
      if (trend > 0) {
        console.warn(`⚠️  Memory trending upward: +${this.formatBytes(trend)}/snapshot`);
      }
    }
  }

  /**
   * Calculate memory trend
   */
  calculateTrend() {
    if (this.snapshots.length < 2) {
      return 0;
    }

    const diffs = [];
    for (let i = 1; i < this.snapshots.length; i++) {
      const diff = this.snapshots[i].usedJSHeapSize - this.snapshots[i - 1].usedJSHeapSize;
      diffs.push(diff);
    }

    return diffs.reduce((a, b) => a + b, 0) / diffs.length;
  }

  /**
   * Format bytes to human-readable format
   */
  formatBytes(bytes) {
    if (bytes === 0) return '0 B';

    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(Math.abs(bytes)) / Math.log(k));

    return (bytes / Math.pow(k, i)).toFixed(2) + ' ' + sizes[i];
  }
}

// Create global instance in development
let globalMonitor = null;

export function startMemoryMonitoring(interval = 5000) {
  if (process.env.NODE_ENV !== 'production') {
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
