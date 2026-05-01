import OpenAI from 'openai';

// NOTE: Previously NODE_TLS_REJECT_UNAUTHORIZED='0' was set here, globally
// disabling TLS verification — a severe security vulnerability (mitm risk).
// Removed. If you need to connect to a self-signed cert host, configure the
// OpenAI client with a custom httpAgent instead.

interface PooledClient {
  client: OpenAI;
  lastAccessed: number;
}

class ConnectionPool {
  private pool: Map<string, PooledClient> = new Map();
  private maxConnections = 10;
  private maxAgeMs = 30 * 60 * 1000; // 30 minutes TTL
  private cleanupIntervalMs = 10 * 60 * 1000; // Clean up every 10 minutes
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    // Start periodic cleanup
    if (typeof setInterval !== 'undefined') {
      this.cleanupTimer = setInterval(() => this.evictExpired(), this.cleanupIntervalMs);
      // Allow the process to exit even if the timer is running
      if (this.cleanupTimer && typeof this.cleanupTimer === 'object' && 'unref' in this.cleanupTimer) {
        this.cleanupTimer.unref();
      }
    }
  }

  getClient(apiKey: string, baseUrl: string): OpenAI {
    const key = `${apiKey}:${baseUrl}`;
    const existing = this.pool.get(key);
    if (existing) {
      existing.lastAccessed = Date.now();
      return existing.client;
    }

    if (this.pool.size >= this.maxConnections) {
      // Remove the least recently used connection
      let oldestKey: string | null = null;
      let oldestTime = Infinity;
      for (const [k, v] of this.pool) {
        if (v.lastAccessed < oldestTime) {
          oldestTime = v.lastAccessed;
          oldestKey = k;
        }
      }
      if (oldestKey) {
        this.pool.delete(oldestKey);
      }
    }

    const client = new OpenAI({ apiKey, baseURL: baseUrl });
    this.pool.set(key, { client, lastAccessed: Date.now() });
    return client;
  }

  private evictExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.pool) {
      if (now - entry.lastAccessed > this.maxAgeMs) {
        this.pool.delete(key);
      }
    }
  }

  clear(): void {
    this.pool.clear();
  }

  destroy(): void {
    this.clear();
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }
}

// 使用 globalThis 防止 HMR 重复创建实例和 setInterval
declare global {
  var __connectionPool: ConnectionPool | undefined;
}

export const connectionPool = globalThis.__connectionPool ?? new ConnectionPool();

if (process.env.NODE_ENV !== 'production') {
  globalThis.__connectionPool = connectionPool;
}
