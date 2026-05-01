interface RateLimitEntry {
  count: number;
  resetTime: number;
}

interface RateLimitResult {
  success: boolean;
  remaining: number;
  resetTime: number;
}

interface RateLimitStore {
  get(key: string): Promise<RateLimitEntry | null>;
  set(key: string, entry: RateLimitEntry): Promise<void>;
  delete(key: string): Promise<void>;
  cleanup(): Promise<void>;
}

const WINDOW_MS = 60 * 1000;
const MAX_REQUESTS = 30;

class MemoryRateLimitStore implements RateLimitStore {
  private store = new Map<string, RateLimitEntry>();

  async get(key: string): Promise<RateLimitEntry | null> {
    return this.store.get(key) || null;
  }

  async set(key: string, entry: RateLimitEntry): Promise<void> {
    this.store.set(key, entry);
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  async cleanup(): Promise<void> {
    const now = Date.now();
    for (const [key, entry] of this.store.entries()) {
      if (now > entry.resetTime) {
        this.store.delete(key);
      }
    }
  }
}

let store: RateLimitStore;
let isRedisEnabled = false;

// 使用 globalThis 防止 HMR 重复初始化
declare global {
  var __rateLimitStore: RateLimitStore | undefined;
  var __rateLimitRedisEnabled: boolean | undefined;
  var __rateLimitCleanupTimer: ReturnType<typeof setInterval> | undefined;
}

// 复用已有 store，避免 HMR 重复创建
if (globalThis.__rateLimitStore) {
  store = globalThis.__rateLimitStore;
  isRedisEnabled = globalThis.__rateLimitRedisEnabled ?? false;
} else {
  store = new MemoryRateLimitStore();
  globalThis.__rateLimitStore = store;
  globalThis.__rateLimitRedisEnabled = false;
}

export function useMemoryStore(): void {
  store = new MemoryRateLimitStore();
  isRedisEnabled = false;
  console.log('Rate limiting: Memory store initialized');
}

export function isRedisStoreEnabled(): boolean {
  return isRedisEnabled;
}

export async function rateLimit(key: string): Promise<RateLimitResult> {
  const now = Date.now();
  const entry = await store.get(key);

  if (!entry || now > entry.resetTime) {
    const newEntry: RateLimitEntry = {
      count: 1,
      resetTime: now + WINDOW_MS,
    };
    await store.set(key, newEntry);
    return {
      success: true,
      remaining: MAX_REQUESTS - 1,
      resetTime: now + WINDOW_MS,
    };
  }

  if (entry.count >= MAX_REQUESTS) {
    return {
      success: false,
      remaining: 0,
      resetTime: entry.resetTime,
    };
  }

  entry.count++;
  await store.set(key, entry);
  return {
    success: true,
    remaining: MAX_REQUESTS - entry.count,
    resetTime: entry.resetTime,
  };
}

export function getClientKey(req: Request, sessionId?: string): string {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0] ||
    req.headers.get('x-real-ip') ||
    'unknown';

  if (sessionId) {
    return `${ip}:${sessionId}`;
  }
  return ip;
}

export async function cleanupExpiredEntries(): Promise<void> {
  await store.cleanup();
}

// 只在首次加载时创建 cleanup timer，防止 HMR 累积
if (!globalThis.__rateLimitCleanupTimer) {
  const cleanupTimer = setInterval(() => {
    cleanupExpiredEntries().catch(console.error);
  }, 60 * 1000);

  // Allow the process to exit even if the timer is running
  if (typeof cleanupTimer === 'object' && 'unref' in cleanupTimer) {
    cleanupTimer.unref();
  }

  globalThis.__rateLimitCleanupTimer = cleanupTimer;
}

export type { RateLimitStore, RateLimitEntry, RateLimitResult };
