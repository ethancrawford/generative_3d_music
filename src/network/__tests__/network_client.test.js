import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NetworkClient } from '../network_client.js';

describe('NetworkClient disposal', () => {
  let client;

  beforeEach(() => {
    client = new NetworkClient();
  });

  it('is expected to stop reconnection attempts after disposal', () => {
    vi.useFakeTimers();

    client.attemptReconnect();
    client.dispose();

    // Advance time - should not reconnect
    vi.advanceTimersByTime(10000);
    expect(client.connectionState).toBe('disconnected');

    vi.useRealTimers();
  });
});
