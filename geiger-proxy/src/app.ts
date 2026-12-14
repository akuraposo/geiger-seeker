import 'dotenv/config';
import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { TtlCache } from './cache.js';
import {
  UpstreamNotFoundError,
  getConfiguredMode,
  getFxRates,
  getPoolOhlcv,
  getPoolTrades,
  getRadarPools,
  getTokenAudit,
  searchSolanaPools,
} from './coingecko.js';
import { getWalletSeekerStatus, isValidSolanaAddress } from './solanaRpc.js';
import { COINGECKO_ATTRIBUTION } from './types.js';

const CACHE_TTL_MS = Number(process.env.CACHE_TTL_MS ?? 25_000) || 25_000;
const STALE_TTL_MS = Number(process.env.STALE_TTL_MS ?? 900_000) || 900_000;

const cache = new TtlCache(CACHE_TTL_MS, STALE_TTL_MS);
const startedAtMs = Date.now();

function sendCacheHeader(res: Response, status: 'hit' | 'stale' | 'miss', edgeSeconds = 25): void {
  res.setHeader('X-Geiger-Cache', status.toUpperCase());
  res.setHeader(
    'Cache-Control',
    `public, max-age=${edgeSeconds}, s-maxage=${edgeSeconds}, stale-while-revalidate=300`,
  );
}

export function createApp(): Express {
  const app = express();
  app.use(cors({ origin: '*' }));
  app.use(express.json({ limit: '64kb' }));

  // 1. GET /health
  app.get('/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      service: 'geiger-proxy',
      mode: getConfiguredMode(),
      cacheEntries: cache.size(),
      uptimeSec: Math.floor((Date.now() - startedAtMs) / 1000),
      attribution: COINGECKO_ATTRIBUTION,
      fetchedAt: new Date().toISOString(),
    });
  });

  // 2. GET /api/token/:mint
  app.get('/api/token/:mint', async (req, res, next) => {
    try {
      const mint = req.params.mint?.trim() ?? '';
      if (!isValidSolanaAddress(mint)) {
        res.status(400).json({ ok: false, error: 'Invalid Solana mint address' });
        return;
      }

      const { value, cacheStatus } = await cache.getOrFetch(
        `token:${mint}`,
        () => getTokenAudit(mint),
        (val) => val.rpcAudit.tokenProgram !== 'unknown',
      );
      sendCacheHeader(res, cacheStatus, 30);
      res.json(value);
    } catch (err) {
      next(err);
    }
  });

  // 3. GET /api/pool/:pool/ohlcv
  app.get('/api/pool/:pool/ohlcv', async (req, res, next) => {
    try {
      const pool = req.params.pool?.trim() ?? '';
      if (!isValidSolanaAddress(pool)) {
        res.status(400).json({ ok: false, error: 'Invalid Solana pool address' });
        return;
      }

      const { value, cacheStatus } = await cache.getOrFetch(`ohlcv:${pool}`, () =>
        getPoolOhlcv(pool),
      );
      sendCacheHeader(res, cacheStatus, 60);
      res.json(value);
    } catch (err) {
      next(err);
    }
  });

  // 4. GET /api/pool/:pool/trades
  app.get('/api/pool/:pool/trades', async (req, res, next) => {
    try {
      const pool = req.params.pool?.trim() ?? '';
      if (!isValidSolanaAddress(pool)) {
        res.status(400).json({ ok: false, error: 'Invalid Solana pool address' });
        return;
      }

      const { value, cacheStatus } = await cache.getOrFetch(`trades:${pool}`, () =>
        getPoolTrades(pool),
      );
      sendCacheHeader(res, cacheStatus, 25);
      res.json(value);
    } catch (err) {
      next(err);
    }
  });

  // 5. GET /api/radar?tab=trending|new
  app.get('/api/radar', async (req, res, next) => {
    try {
      const rawTab = typeof req.query.tab === 'string' ? req.query.tab.toLowerCase() : 'trending';
      if (rawTab !== 'trending' && rawTab !== 'new') {
        res.status(400).json({ ok: false, error: 'Invalid tab parameter; expected trending or new' });
        return;
      }

      const { value, cacheStatus } = await cache.getOrFetch(`radar:${rawTab}`, () =>
        getRadarPools(rawTab),
      );
      sendCacheHeader(res, cacheStatus, 30);
      res.json(value);
    } catch (err) {
      next(err);
    }
  });

  // 6. GET /api/search?q=<query>
  app.get('/api/search', async (req, res, next) => {
    try {
      const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (!rawQuery || rawQuery.length > 64) {
        res.status(400).json({ ok: false, error: 'Query parameter q must be 1-64 characters' });
        return;
      }

      const normalizedKey = rawQuery.toLowerCase();
      const { value, cacheStatus } = await cache.getOrFetch(`search:${normalizedKey}`, () =>
        searchSolanaPools(rawQuery),
      );
      sendCacheHeader(res, cacheStatus, 30);
      res.json(value);
    } catch (err) {
      next(err);
    }
  });

  // 7. GET /api/fx?vs=usd,eur,idr,sgd,jpy
  app.get('/api/fx', async (req, res, next) => {
    try {
      const rawVs = typeof req.query.vs === 'string' ? req.query.vs : 'usd,eur,idr,sgd,jpy';
      const currencies = rawVs
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => /^[a-z]{3,5}$/.test(s))
        .slice(0, 10);

      if (currencies.length === 0) {
        res.status(400).json({ ok: false, error: 'No valid fiat currency codes provided in vs' });
        return;
      }

      const cacheKey = `fx:${[...currencies].sort().join(',')}`;
      const { value, cacheStatus } = await cache.getOrFetch(cacheKey, () =>
        getFxRates(currencies),
      );
      sendCacheHeader(res, cacheStatus, 45);
      res.json(value);
    } catch (err) {
      next(err);
    }
  });

  // 8. GET /api/wallet/:address/seeker?cluster=devnet|mainnet-beta
  app.get('/api/wallet/:address/seeker', async (req, res, next) => {
    try {
      const address = req.params.address?.trim() ?? '';
      if (!isValidSolanaAddress(address)) {
        res.status(400).json({ ok: false, error: 'Invalid Solana wallet address' });
        return;
      }

      const rawCluster =
        typeof req.query.cluster === 'string' ? req.query.cluster.toLowerCase() : 'devnet';
      if (rawCluster !== 'devnet' && rawCluster !== 'mainnet-beta') {
        res
          .status(400)
          .json({ ok: false, error: 'Invalid cluster; expected devnet or mainnet-beta' });
        return;
      }

      const { value, cacheStatus } = await cache.getOrFetch(
        `wallet:${rawCluster}:${address}`,
        async () => {
          const status = await getWalletSeekerStatus(address, rawCluster);
          const mode = getConfiguredMode();
          return {
            ok: true as const,
            source:
              mode === 'pro'
                ? ('coingecko-pro' as const)
                : mode === 'demo'
                  ? ('coingecko-demo' as const)
                  : ('coingecko-public' as const),
            attribution: COINGECKO_ATTRIBUTION,
            fetchedAt: new Date().toISOString(),
            address,
            cluster: rawCluster,
            ...status,
          };
        },
      );

      sendCacheHeader(res, cacheStatus, 20);
      res.json(value);
    } catch (err) {
      next(err);
    }
  });

  app.use((_req, res) => {
    res.status(404).json({ ok: false, error: 'Not found' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Upstream proxy error';
    const status = err instanceof UpstreamNotFoundError ? 404 : 502;
    res.status(status).json({
      ok: false,
      error: message,
      attribution: COINGECKO_ATTRIBUTION,
      fetchedAt: new Date().toISOString(),
    });
  });

  return app;
}
