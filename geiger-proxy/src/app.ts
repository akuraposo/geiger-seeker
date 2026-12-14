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
  getWalletHoldingsAudit,
  searchSolanaPools,
} from './coingecko.js';
import { getLatestBlockhashRpc, getWalletSeekerStatus, isValidSolanaAddress } from './solanaRpc.js';
import { COINGECKO_ATTRIBUTION } from './types.js';

const CACHE_TTL_MS = Number(process.env.CACHE_TTL_MS ?? 25_000) || 25_000;
const STALE_TTL_MS = Number(process.env.STALE_TTL_MS ?? 900_000) || 900_000;

const cache = new TtlCache(CACHE_TTL_MS, STALE_TTL_MS);
const startedAtMs = Date.now();
const ipRateMap = new Map<string, { count: number; windowStart: number }>();
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQ = 120;

function expressRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'anon';
  const now = Date.now();
  const entry = ipRateMap.get(ip);
  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    if (ipRateMap.size >= 500) {
      const oldest = ipRateMap.keys().next().value;
      if (oldest !== undefined) ipRateMap.delete(oldest);
    }
    ipRateMap.set(ip, { count: 1, windowStart: now });
    next();
    return;
  }
  entry.count += 1;
  if (entry.count > RATE_LIMIT_MAX_REQ) {
    res.setHeader('Retry-After', '15');
    res.status(429).json({ ok: false, error: 'Rate limit exceeded. Please retry in a moment.' });
    return;
  }
  next();
}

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
  app.use('/api', expressRateLimiter);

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

  // 5. GET /api/radar?tab=trending|new|rwa
  app.get('/api/radar', async (req, res, next) => {
    try {
      const rawTab = typeof req.query.tab === 'string' ? req.query.tab.toLowerCase() : 'trending';
      if (rawTab !== 'trending' && rawTab !== 'new' && rawTab !== 'rwa') {
        res
          .status(400)
          .json({ ok: false, error: 'Invalid tab parameter; expected trending, new, or rwa' });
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

      const status = await getWalletSeekerStatus(address, rawCluster);
      const mode = getConfiguredMode();
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Geiger-Cache', 'PRIVATE');
      res.json({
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
      });
    } catch (err) {
      next(err);
    }
  });

  // 8b. GET /api/wallet/:address/holdings?cluster=devnet|mainnet-beta
  app.get('/api/wallet/:address/holdings', async (req, res, next) => {
    try {
      const address = req.params.address?.trim() ?? '';
      if (!isValidSolanaAddress(address)) {
        res.status(400).json({ ok: false, error: 'Invalid Solana wallet address' });
        return;
      }
      const rawCluster =
        typeof req.query.cluster === 'string' ? req.query.cluster.toLowerCase() : 'mainnet-beta';
      if (rawCluster !== 'devnet' && rawCluster !== 'mainnet-beta') {
        res
          .status(400)
          .json({ ok: false, error: 'Invalid cluster; expected devnet or mainnet-beta' });
        return;
      }
      const value = await getWalletHoldingsAudit(address, rawCluster);
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Geiger-Cache', 'PRIVATE');
      res.json(value);
    } catch (err) {
      next(err);
    }
  });

  // 9. GET /api/rpc/blockhash?cluster=devnet|mainnet-beta
  app.get('/api/rpc/blockhash', async (req, res, next) => {
    try {
      const rawCluster =
        typeof req.query.cluster === 'string' ? req.query.cluster.toLowerCase() : 'devnet';
      if (rawCluster !== 'devnet' && rawCluster !== 'mainnet-beta') {
        res
          .status(400)
          .json({ ok: false, error: 'Invalid cluster; expected devnet or mainnet-beta' });
        return;
      }
      const bh = await getLatestBlockhashRpc(rawCluster);
      if (!bh) {
        res.status(502).json({ ok: false, error: 'Unable to fetch Solana blockhash' });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, cluster: rawCluster, ...bh, fetchedAt: new Date().toISOString() });
    } catch (err) {
      next(err);
    }
  });

  // 10. GET /api/quote?inputMint=...&outputMint=...&amount=...&slippageBps=...
  app.get('/api/quote', async (req, res, next) => {
    try {
      const inputMint = typeof req.query.inputMint === 'string' ? req.query.inputMint.trim() : '';
      const outputMint =
        typeof req.query.outputMint === 'string' ? req.query.outputMint.trim() : '';
      const amount =
        typeof req.query.amount === 'string' ? req.query.amount.trim() : '100000000';
      const rawSlippage = Number(
        typeof req.query.slippageBps === 'string' ? req.query.slippageBps : '100',
      );
      const slippageBps =
        Number.isFinite(rawSlippage) && rawSlippage >= 10 && rawSlippage <= 500
          ? Math.round(rawSlippage)
          : 100;
      if (!isValidSolanaAddress(inputMint) || !isValidSolanaAddress(outputMint)) {
        res.status(400).json({ ok: false, error: 'Invalid inputMint or outputMint address' });
        return;
      }
      if (!/^\d{1,18}$/.test(amount) || amount === '0') {
        res.status(400).json({ ok: false, error: 'Invalid integer amount in base units' });
        return;
      }
      const swapUrl = `https://jup.ag/swap/${inputMint}-${outputMint}`;
      res.setHeader('Cache-Control', 'no-store');
      try {
        const jupRes = await fetch(
          `https://lite-api.jup.ag/swap/v1/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${amount}&slippageBps=${slippageBps}`,
          { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6000) },
        );
        if (jupRes.ok) {
          const jup = (await jupRes.json()) as {
            outAmount?: string;
            priceImpactPct?: string;
            routePlan?: unknown[];
            [key: string]: unknown;
          };
          if (jup.outAmount) {
            res.json({
              ok: true,
              source: 'jupiter-lite',
              inputMint,
              outputMint,
              inAmount: amount,
              outAmount: jup.outAmount,
              slippageBps,
              priceImpactPct: Number(jup.priceImpactPct ?? 0),
              routeCount: Array.isArray(jup.routePlan) ? jup.routePlan.length : 1,
              quoteResponse: jup,
              swapUrl,
              attribution: COINGECKO_ATTRIBUTION,
              fetchedAt: new Date().toISOString(),
            });
            return;
          }
        }
      } catch {
        // Fallback to link-only
      }
      res.json({
        ok: true,
        source: 'jupiter-link',
        inputMint,
        outputMint,
        inAmount: amount,
        outAmount: null,
        slippageBps,
        priceImpactPct: null,
        routeCount: 0,
        quoteResponse: null,
        swapUrl,
        attribution: COINGECKO_ATTRIBUTION,
        fetchedAt: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  // 11. POST /api/swap/tx
  app.post('/api/swap/tx', async (req, res, next) => {
    try {
      const body = req.body as { userPublicKey?: string; quoteResponse?: Record<string, unknown> };
      const userPublicKey = (body?.userPublicKey ?? '').trim();
      const quoteResponse = body?.quoteResponse;
      if (!isValidSolanaAddress(userPublicKey)) {
        res.status(400).json({ ok: false, error: 'Invalid userPublicKey' });
        return;
      }
      if (!quoteResponse || typeof quoteResponse !== 'object' || !quoteResponse.outAmount) {
        res.status(400).json({ ok: false, error: 'Missing valid quoteResponse from /api/quote' });
        return;
      }
      const jupSwapRes = await fetch('https://lite-api.jup.ag/swap/v1/swap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          quoteResponse,
          userPublicKey,
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
          prioritizationFeeLamports: 'auto',
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!jupSwapRes.ok) {
        const errText = await jupSwapRes.text().catch(() => '');
        res.status(502).json({
          ok: false,
          error: `Jupiter swap build failed (${jupSwapRes.status})${errText ? `: ${errText.slice(0, 140)}` : ''}`,
        });
        return;
      }
      const swapData = (await jupSwapRes.json()) as {
        swapTransaction?: string;
        lastValidBlockHeight?: number;
        prioritizationFeeLamports?: number;
      };
      if (!swapData.swapTransaction) {
        res.status(502).json({ ok: false, error: 'Jupiter did not return swapTransaction' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store');
      res.json({
        ok: true,
        swapTransaction: swapData.swapTransaction,
        lastValidBlockHeight: swapData.lastValidBlockHeight ?? null,
        prioritizationFeeLamports: swapData.prioritizationFeeLamports ?? null,
        attribution: COINGECKO_ATTRIBUTION,
        fetchedAt: new Date().toISOString(),
      });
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
