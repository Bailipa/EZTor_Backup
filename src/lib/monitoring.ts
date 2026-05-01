interface ProviderMetric {
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  totalDuration: number;
  lastRequestAt: Date;
  errors: Map<string, number>;
  createdAt: number;
}

class MonitoringService {
  private metrics: Map<string, ProviderMetric> = new Map();
  private maxMetricsAgeMs = 24 * 60 * 60 * 1000; // Keep metrics for up to 24 hours
  private maxErrorsPerProvider = 20; // Limit error types stored per provider
  private maxEntries = 1000; // Maximum number of provider entries to prevent unbounded growth
  private cleanupIntervalMs = 60 * 60 * 1000; // Clean up every hour
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    if (typeof setInterval !== 'undefined') {
      this.cleanupTimer = setInterval(() => this.evictExpired(), this.cleanupIntervalMs);
      if (this.cleanupTimer && typeof this.cleanupTimer === 'object' && 'unref' in this.cleanupTimer) {
        this.cleanupTimer.unref();
      }
    }
  }

  recordRequest(providerId: string, duration: number, success: boolean, error?: string) {
    const key = `provider:${providerId}`;
    if (!this.metrics.has(key)) {
      // Evict oldest entry if at capacity
      if (this.metrics.size >= this.maxEntries) {
        let oldestKey: string | null = null;
        let oldestTime = Infinity;
        for (const [k, v] of this.metrics) {
          if (v.createdAt < oldestTime) {
            oldestTime = v.createdAt;
            oldestKey = k;
          }
        }
        if (oldestKey) this.metrics.delete(oldestKey);
      }
      this.metrics.set(key, {
        totalRequests: 0,
        successfulRequests: 0,
        failedRequests: 0,
        totalDuration: 0,
        lastRequestAt: new Date(),
        errors: new Map<string, number>(),
        createdAt: Date.now(),
      });
    }

    const metric = this.metrics.get(key)!;
    metric.totalRequests++;
    if (success) {
      metric.successfulRequests++;
    } else {
      metric.failedRequests++;
      if (error) {
        // Truncate error message to prevent storing huge strings
        const truncatedError = error.substring(0, 200);
        const errorCount = metric.errors.get(truncatedError) || 0;
        metric.errors.set(truncatedError, errorCount + 1);

        // Evict least frequent errors if over limit
        if (metric.errors.size > this.maxErrorsPerProvider) {
          let minKey: string | null = null;
          let minCount = Infinity;
          for (const [k, v] of metric.errors) {
            if (v < minCount) {
              minCount = v;
              minKey = k;
            }
          }
          if (minKey) metric.errors.delete(minKey);
        }
      }
    }
    metric.totalDuration += duration;
    metric.lastRequestAt = new Date();
  }

  getMetrics(): Record<string, ProviderMetric> {
    return Object.fromEntries(this.metrics);
  }

  getProviderStats(providerId: string): ProviderMetric | undefined {
    const key = `provider:${providerId}`;
    return this.metrics.get(key);
  }

  private evictExpired(): void {
    const now = Date.now();
    for (const [key, metric] of this.metrics) {
      if (now - metric.createdAt > this.maxMetricsAgeMs) {
        this.metrics.delete(key);
      }
    }
  }

  destroy(): void {
    this.metrics.clear();
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }
}

// 使用 globalThis 防止 HMR 重复创建实例和 setInterval
declare global {
  var __monitoringService: MonitoringService | undefined;
}

export const monitoringService = globalThis.__monitoringService ?? new MonitoringService();

if (process.env.NODE_ENV !== 'production') {
  globalThis.__monitoringService = monitoringService;
}
