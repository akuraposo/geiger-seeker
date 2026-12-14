interface CacheEntry<T> {
  value: T;
  storedAt: number;
}

export interface CacheFetchResult<T> {
  value: T;
  cacheStatus: 'hit' | 'stale' | 'miss';
}

/**
 * In-memory TTL cache with stale-while-revalidate (SWR) and in-flight
 * request deduplication to protect CoinGecko/Solana RPC rate limits.
 */
export class TtlCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly freshTtlMs: number;
  private readonly staleTtlMs: number;
  private readonly maxEntries: number;

  constructor(freshTtlMs = 25_000, staleTtlMs = 900_000, maxEntries = 500) {
    this.freshTtlMs = freshTtlMs;
    this.staleTtlMs = Math.max(freshTtlMs, staleTtlMs);
    this.maxEntries = maxEntries;
  }

  size(): number {
    this.pruneExpired();
    return this.store.size;
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.store.entries()) {
      if (now - entry.storedAt > this.staleTtlMs) {
        this.store.delete(key);
      }
    }
  }

  async getOrFetch<T>(
    key: string,
    fetcher: () => Promise<T>,
    shouldCache: (val: T) => boolean = () => true,
  ): Promise<CacheFetchResult<T>> {
    const now = Date.now();
    const existing = this.store.get(key) as CacheEntry<T> | undefined;

    if (existing) {
      const age = now - existing.storedAt;
      if (age <= this.freshTtlMs) {
        return { value: existing.value, cacheStatus: 'hit' };
      }
      if (age <= this.staleTtlMs) {
        this.revalidateInBackground(key, fetcher, shouldCache);
        return { value: existing.value, cacheStatus: 'stale' };
      }
      this.store.delete(key);
    }

    try {
      const freshValue = await this.dedupedFetch(key, fetcher, shouldCache);
      return { value: freshValue, cacheStatus: 'miss' };
    } catch (error) {
      // Last-chance stale fallback if entry aged while awaiting upstream
      if (existing) {
        return { value: existing.value, cacheStatus: 'stale' };
      }
      throw error;
    }
  }

  private revalidateInBackground<T>(
    key: string,
    fetcher: () => Promise<T>,
    shouldCache: (val: T) => boolean,
  ): void {
    if (this.inflight.has(key)) return;
    void this.dedupedFetch(key, fetcher, shouldCache).catch(() => {
      // Keep stale entry silently until next successful refresh
    });
  }

  private dedupedFetch<T>(
    key: string,
    fetcher: () => Promise<T>,
    shouldCache: (val: T) => boolean,
  ): Promise<T> {
    const active = this.inflight.get(key) as Promise<T> | undefined;
    if (active) return active;

    const promise = fetcher()
      .then((value) => {
        if (shouldCache(value)) {
          if (this.store.size >= this.maxEntries) {
            this.pruneExpired();
            if (this.store.size >= this.maxEntries) {
              const oldest = this.store.keys().next().value;
              if (oldest !== undefined) this.store.delete(oldest);
            }
          }
          this.store.set(key, { value, storedAt: Date.now() });
        }
        return value;
      })
      .finally(() => {
        this.inflight.delete(key);
      });

    this.inflight.set(key, promise);
    return promise;
  }
}
