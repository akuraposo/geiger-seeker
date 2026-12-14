import {
  getConfiguredMode,
  getFxRates,
  getPoolOhlcv,
  getPoolTrades,
  getRadarPools,
  getTokenAudit,
  getWalletHoldingsAudit,
  searchSolanaPools,
  UpstreamNotFoundError,
} from './coingecko.js';
import { getLatestBlockhashRpc, getWalletSeekerStatus, isValidSolanaAddress } from './solanaRpc.js';
import { COINGECKO_ATTRIBUTION } from './types.js';

export interface WorkerEnv {
  COINGECKO_API_KEY?: string;
  COINGECKO_PLAN?: string;
  SOLANA_RPC_URL?: string;
  SOLANA_DEVNET_RPC_URL?: string;
  CACHE_TTL_MS?: string;
  STALE_TTL_MS?: string;
}

interface CfExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

interface CfCacheStorage {
  default: Cache;
}

const MAX_MEM_ENTRIES = 200;
const memCache = new Map<string, { value: unknown; storedAt: number }>();
const ipRateMap = new Map<string, { count: number; windowStart: number }>();
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQ = 120;
let firstRequestAtMs = 0;

function safeDecodeURIComponent(raw: string): string | null {
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return null;
  }
}

function isRateLimited(request: Request): boolean {
  const ip = request.headers.get('cf-connecting-ip') || 'anon';
  const now = Date.now();
  const entry = ipRateMap.get(ip);
  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    if (ipRateMap.size >= 500) {
      const oldest = ipRateMap.keys().next().value;
      if (oldest !== undefined) ipRateMap.delete(oldest);
    }
    ipRateMap.set(ip, { count: 1, windowStart: now });
    return false;
  }
  entry.count += 1;
  return entry.count > RATE_LIMIT_MAX_REQ;
}

const ASSET_LINKS_JSON = [
  {
    relation: ['delegate_permission/common.handle_all_urls'],
    target: {
      namespace: 'android_app',
      package_name: 'com.geiger.seeker',
      sha256_cert_fingerprints: [
        '2F:8D:58:66:A5:CF:0E:0F:DB:E1:22:D5:A6:93:66:4A:72:5E:94:29:36:4C:DF:26:90:45:16:63:0A:EF:A3:6B',
      ],
    },
  },
];

function setBoundedMemCache(key: string, value: unknown): void {
  if (memCache.size >= MAX_MEM_ENTRIES) {
    const oldest = memCache.keys().next().value;
    if (oldest !== undefined) memCache.delete(oldest);
  }
  memCache.set(key, { value, storedAt: Date.now() });
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept',
};

const LANDING_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>GEIGER Proxy — Cloudflare Workers Zero-Key CoinGecko Relay</title>
    <style>
      body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background: #F4F2EC; color: #121316; margin: 0; padding: 32px 20px; }
      .card { max-width: 560px; margin: 0 auto; background: #121316; color: #F8F9FA; border-radius: 16px; padding: 24px; border: 1px solid #2A2D35; }
      .led { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: #00C853; margin-right: 8px; }
      a { color: #FF4D00; text-decoration: none; }
      code { background: #1B1D22; padding: 2px 6px; border-radius: 4px; }
      ul { line-height: 1.8; padding-left: 20px; color: #9CA0AA; }
    </style>
  </head>
  <body>
    <div class="card">
      <div><span class="led"></span><strong>GEIGER · ZERO-KEY COINGECKO PROXY (CLOUDFLARE EDGE)</strong></div>
      <p style="color:#9CA0AA;font-size:13px;">Edge telemetry relay for the GEIGER Solana Seeker Android app. Zero API keys ship inside the APK.</p>
      <ul>
        <li><a href="/health">GET /health</a></li>
        <li><code>GET /api/token/:mint</code></li>
        <li><code>GET /api/pool/:pool/ohlcv</code> &amp; <code>/trades</code></li>
        <li><a href="/api/radar?tab=trending">GET /api/radar?tab=trending</a></li>
        <li><a href="/api/fx?vs=usd,eur,idr,sgd,jpy">GET /api/fx?vs=usd,eur,idr,sgd,jpy</a></li>
        <li><code>GET /api/wallet/:address/seeker</code></li>
      </ul>
      <p style="font-size:12px;margin-top:20px;color:#9CA0AA;">
        Data: <a href="https://www.coingecko.com?utm_source=geiger-seeker&utm_medium=referral" target="_blank" rel="noreferrer">Powered by CoinGecko ↗</a>
      </p>
    </div>
  </body>
</html>`;

function syncProcessEnv(env: WorkerEnv): void {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  if (!proc) {
    (globalThis as { process?: { env: Record<string, string | undefined> } }).process = { env: {} };
  }
  const target = (globalThis as { process: { env: Record<string, string | undefined> } }).process.env;
  if (env.COINGECKO_API_KEY !== undefined) target.COINGECKO_API_KEY = env.COINGECKO_API_KEY;
  if (env.COINGECKO_PLAN !== undefined) target.COINGECKO_PLAN = env.COINGECKO_PLAN;
  if (env.SOLANA_RPC_URL !== undefined) target.SOLANA_RPC_URL = env.SOLANA_RPC_URL;
  if (env.SOLANA_DEVNET_RPC_URL !== undefined) target.SOLANA_DEVNET_RPC_URL = env.SOLANA_DEVNET_RPC_URL;
}

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function cacheHeaders(cacheStatus: 'hit' | 'stale' | 'miss', edgeSec = 30): Record<string, string> {
  return {
    'X-Geiger-Cache': cacheStatus.toUpperCase(),
    'Cache-Control': `public, max-age=${edgeSec}, s-maxage=${edgeSec}, stale-while-revalidate=300`,
  };
}

async function cachedEdgeJson<T>(
  request: Request,
  ctx: CfExecutionContext | undefined,
  key: string,
  edgeSec: number,
  fetcher: () => Promise<T>,
  shouldCache: (val: T) => boolean = () => true,
): Promise<Response> {
  // 1. Check Cloudflare global Edge Cache (caches.default) first using canonical cache key URL
  const edgeCache = (globalThis as unknown as { caches?: CfCacheStorage }).caches?.default;
  const cacheReq = new Request(`https://geiger-cache.internal/${encodeURIComponent(key)}`, {
    method: 'GET',
  });
  if (edgeCache) {
    const edgeHit = await edgeCache.match(cacheReq);
    if (edgeHit) {
      const headers = new Headers(edgeHit.headers);
      headers.set('X-Geiger-Cache', 'HIT');
      return new Response(edgeHit.body, { status: edgeHit.status, headers });
    }
  }

  // 2. Check bounded isolate memory cache
  const now = Date.now();
  const memHit = memCache.get(key);
  if (memHit && now - memHit.storedAt <= edgeSec * 1000) {
    return jsonResponse(memHit.value, 200, cacheHeaders('hit', edgeSec));
  }

  // 3. Fetch fresh upstream data
  try {
    const fresh = await fetcher();
    const allowCache = shouldCache(fresh);
    const res = jsonResponse(
      fresh,
      200,
      allowCache ? cacheHeaders('miss', edgeSec) : { 'X-Geiger-Cache': 'BYPASS', 'Cache-Control': 'no-store' },
    );

    if (allowCache) {
      setBoundedMemCache(key, fresh);
      if (edgeCache) {
        const putPromise = edgeCache.put(cacheReq, res.clone());
        if (ctx?.waitUntil) ctx.waitUntil(putPromise);
        else await putPromise;
      }
    }
    return res;
  } catch (err) {
    if (err instanceof UpstreamNotFoundError) throw err;
    if (memHit && now - memHit.storedAt <= 900_000) {
      return jsonResponse(memHit.value, 200, cacheHeaders('stale', edgeSec));
    }
    throw err;
  }
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx?: CfExecutionContext): Promise<Response> {
    syncProcessEnv(env);
    if (firstRequestAtMs === 0) firstRequestAtMs = Date.now();

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (request.method !== 'GET' && request.method !== 'POST') {
      return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (path === '/.well-known/assetlinks.json') {
      return jsonResponse(ASSET_LINKS_JSON, 200, { 'Cache-Control': 'public, max-age=3600' });
    }

    if (path.startsWith('/api/') && isRateLimited(request)) {
      return jsonResponse(
        { ok: false, error: 'Rate limit exceeded. Please retry in a moment.' },
        429,
        { 'Retry-After': '15' },
      );
    }

    try {
      if (path === '/') {
        return new Response(LANDING_HTML, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8', ...CORS_HEADERS },
        });
      }

      // 1. GET /health
      if (path === '/health') {
        return jsonResponse(
          {
            ok: true,
            service: 'geiger-proxy',
            runtime: 'cloudflare-workers',
            mode: getConfiguredMode(),
            cacheEntries: memCache.size,
            uptimeSec: Math.max(0, Math.floor((Date.now() - firstRequestAtMs) / 1000)),
            attribution: COINGECKO_ATTRIBUTION,
            fetchedAt: new Date().toISOString(),
          },
          200,
          { 'Cache-Control': 'no-store' },
        );
      }

      // 2. GET /api/token/:mint (skip caching if Solana RPC returned unknown to avoid 429 cache poisoning)
      const tokenMatch = path.match(/^\/api\/token\/([^/]+)$/);
      if (tokenMatch) {
        const mint = safeDecodeURIComponent(tokenMatch[1]);
        if (!mint || !isValidSolanaAddress(mint)) {
          return jsonResponse({ ok: false, error: 'Invalid Solana mint address' }, 400);
        }
        return await cachedEdgeJson(
          request,
          ctx,
          `token:${mint}`,
          30,
          () => getTokenAudit(mint),
          (val) => val.rpcAudit.tokenProgram !== 'unknown',
        );
      }

      // 3. GET /api/pool/:pool/ohlcv
      const ohlcvMatch = path.match(/^\/api\/pool\/([^/]+)\/ohlcv$/);
      if (ohlcvMatch) {
        const pool = safeDecodeURIComponent(ohlcvMatch[1]);
        if (!pool || !isValidSolanaAddress(pool)) {
          return jsonResponse({ ok: false, error: 'Invalid Solana pool address' }, 400);
        }
        return await cachedEdgeJson(request, ctx, `ohlcv:${pool}`, 60, () => getPoolOhlcv(pool));
      }

      // 4. GET /api/pool/:pool/trades
      const tradesMatch = path.match(/^\/api\/pool\/([^/]+)\/trades$/);
      if (tradesMatch) {
        const pool = safeDecodeURIComponent(tradesMatch[1]);
        if (!pool || !isValidSolanaAddress(pool)) {
          return jsonResponse({ ok: false, error: 'Invalid Solana pool address' }, 400);
        }
        return await cachedEdgeJson(request, ctx, `trades:${pool}`, 25, () => getPoolTrades(pool));
      }

      // 5. GET /api/radar?tab=trending|new|rwa
      if (path === '/api/radar') {
        const rawTab = (url.searchParams.get('tab') ?? 'trending').toLowerCase();
        if (rawTab !== 'trending' && rawTab !== 'new' && rawTab !== 'rwa') {
          return jsonResponse(
            { ok: false, error: 'Invalid tab parameter; expected trending, new, or rwa' },
            400,
          );
        }
        return await cachedEdgeJson(request, ctx, `radar:${rawTab}`, 30, () =>
          getRadarPools(rawTab),
        );
      }

      // 6. GET /api/search?q=<query>
      if (path === '/api/search') {
        const rawQuery = (url.searchParams.get('q') ?? '').trim();
        if (!rawQuery || rawQuery.length > 64) {
          return jsonResponse({ ok: false, error: 'Query parameter q must be 1-64 characters' }, 400);
        }
        return await cachedEdgeJson(request, ctx, `search:${rawQuery.toLowerCase()}`, 30, () =>
          searchSolanaPools(rawQuery),
        );
      }

      // 7. GET /api/fx?vs=usd,eur,idr,sgd,jpy
      if (path === '/api/fx') {
        const rawVs = url.searchParams.get('vs') ?? 'usd,eur,idr,sgd,jpy';
        const currencies = rawVs
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter((s) => /^[a-z]{3,5}$/.test(s))
          .slice(0, 10);
        if (currencies.length === 0) {
          return jsonResponse({ ok: false, error: 'No valid fiat currency codes provided in vs' }, 400);
        }
        const cacheKey = `fx:${[...currencies].sort().join(',')}`;
        return await cachedEdgeJson(request, ctx, cacheKey, 45, () => getFxRates(currencies));
      }

      // 8. GET /api/wallet/:address/seeker?cluster=devnet|mainnet-beta (never publicly edge-cached)
      const walletMatch = path.match(/^\/api\/wallet\/([^/]+)\/seeker$/);
      if (walletMatch && request.method === 'GET') {
        const address = safeDecodeURIComponent(walletMatch[1]);
        if (!address || !isValidSolanaAddress(address)) {
          return jsonResponse({ ok: false, error: 'Invalid Solana wallet address' }, 400);
        }
        const rawCluster = (url.searchParams.get('cluster') ?? 'devnet').toLowerCase();
        if (rawCluster !== 'devnet' && rawCluster !== 'mainnet-beta') {
          return jsonResponse(
            { ok: false, error: 'Invalid cluster; expected devnet or mainnet-beta' },
            400,
          );
        }
        const status = await getWalletSeekerStatus(address, rawCluster);
        const mode = getConfiguredMode();
        return jsonResponse(
          {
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
          },
          200,
          { 'Cache-Control': 'private, no-store', 'X-Geiger-Cache': 'PRIVATE' },
        );
      }

      // 8b. GET /api/wallet/:address/holdings?cluster=devnet|mainnet-beta (never publicly edge-cached)
      const holdingsMatch = path.match(/^\/api\/wallet\/([^/]+)\/holdings$/);
      if (holdingsMatch && request.method === 'GET') {
        const address = safeDecodeURIComponent(holdingsMatch[1]);
        if (!address || !isValidSolanaAddress(address)) {
          return jsonResponse({ ok: false, error: 'Invalid Solana wallet address' }, 400);
        }
        const rawCluster = (url.searchParams.get('cluster') ?? 'mainnet-beta').toLowerCase();
        if (rawCluster !== 'devnet' && rawCluster !== 'mainnet-beta') {
          return jsonResponse(
            { ok: false, error: 'Invalid cluster; expected devnet or mainnet-beta' },
            400,
          );
        }
        const holdings = await getWalletHoldingsAudit(address, rawCluster);
        return jsonResponse(holdings, 200, {
          'Cache-Control': 'private, no-store',
          'X-Geiger-Cache': 'PRIVATE',
        });
      }

      // 9. GET /api/rpc/blockhash?cluster=devnet|mainnet-beta
      if (path === '/api/rpc/blockhash') {
        const rawCluster = (url.searchParams.get('cluster') ?? 'devnet').toLowerCase();
        if (rawCluster !== 'devnet' && rawCluster !== 'mainnet-beta') {
          return jsonResponse(
            { ok: false, error: 'Invalid cluster; expected devnet or mainnet-beta' },
            400,
          );
        }
        const bh = await getLatestBlockhashRpc(rawCluster);
        if (!bh) {
          return jsonResponse({ ok: false, error: 'Unable to fetch Solana blockhash' }, 502);
        }
        return jsonResponse(
          {
            ok: true,
            cluster: rawCluster,
            ...bh,
            fetchedAt: new Date().toISOString(),
          },
          200,
          { 'Cache-Control': 'no-store' },
        );
      }

      // 10. GET /api/quote?inputMint=...&outputMint=...&amount=...&slippageBps=...
      if (path === '/api/quote' && request.method === 'GET') {
        const inputMint = (url.searchParams.get('inputMint') ?? '').trim();
        const outputMint = (url.searchParams.get('outputMint') ?? '').trim();
        const amount = (url.searchParams.get('amount') ?? '100000000').trim();
        const rawSlippage = Number(url.searchParams.get('slippageBps') ?? '100');
        const slippageBps =
          Number.isFinite(rawSlippage) && rawSlippage >= 10 && rawSlippage <= 500
            ? Math.round(rawSlippage)
            : 100;
        if (!isValidSolanaAddress(inputMint) || !isValidSolanaAddress(outputMint)) {
          return jsonResponse({ ok: false, error: 'Invalid inputMint or outputMint address' }, 400);
        }
        if (!/^\d{1,18}$/.test(amount) || amount === '0') {
          return jsonResponse({ ok: false, error: 'Invalid integer amount in base units' }, 400);
        }
        const swapUrl = `https://jup.ag/swap/${inputMint}-${outputMint}`;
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
              return jsonResponse(
                {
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
                },
                200,
                { 'Cache-Control': 'no-store' },
              );
            }
          }
        } catch {
          // Fall through to link-only response when Jupiter is unreachable
        }
        return jsonResponse(
          {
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
          },
          200,
          { 'Cache-Control': 'no-store' },
        );
      }

      // 11. POST /api/swap/tx — Build unsigned Jupiter VersionedTransaction for MWA signing
      if (path === '/api/swap/tx' && request.method === 'POST') {
        let body: { userPublicKey?: string; quoteResponse?: Record<string, unknown> } | null = null;
        try {
          body = (await request.json()) as {
            userPublicKey?: string;
            quoteResponse?: Record<string, unknown>;
          };
        } catch {
          return jsonResponse({ ok: false, error: 'Invalid JSON request body' }, 400);
        }
        const userPublicKey = (body?.userPublicKey ?? '').trim();
        const quoteResponse = body?.quoteResponse;
        if (!isValidSolanaAddress(userPublicKey)) {
          return jsonResponse({ ok: false, error: 'Invalid userPublicKey' }, 400);
        }
        if (!quoteResponse || typeof quoteResponse !== 'object' || !quoteResponse.outAmount) {
          return jsonResponse({ ok: false, error: 'Missing valid quoteResponse from /api/quote' }, 400);
        }
        const swapPayload = JSON.stringify({
          quoteResponse,
          userPublicKey,
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
          prioritizationFeeLamports: 'auto',
        });
        const swapEndpoints = [
          'https://lite-api.jup.ag/swap/v1/swap',
          'https://api.jup.ag/swap/v1/swap',
        ];
        let swapData: {
          swapTransaction?: string;
          lastValidBlockHeight?: number;
          prioritizationFeeLamports?: number;
        } | null = null;
        let lastErr = 'Jupiter swap build failed';
        for (const endpoint of swapEndpoints) {
          try {
            const jupSwapRes = await fetch(endpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: swapPayload,
              signal: AbortSignal.timeout(8000),
            });
            if (jupSwapRes.ok) {
              const parsed = (await jupSwapRes.json()) as {
                swapTransaction?: string;
                lastValidBlockHeight?: number;
                prioritizationFeeLamports?: number;
              };
              if (parsed.swapTransaction) {
                swapData = parsed;
                break;
              }
            } else {
              const errText = await jupSwapRes.text().catch(() => '');
              lastErr = `Jupiter swap build failed (${jupSwapRes.status})${errText ? `: ${errText.slice(0, 140)}` : ''}`;
            }
          } catch (e) {
            lastErr = e instanceof Error ? e.message : 'Jupiter swap network error';
          }
        }
        if (!swapData?.swapTransaction) {
          return jsonResponse({ ok: false, error: lastErr }, 502);
        }
        return jsonResponse(
          {
            ok: true,
            swapTransaction: swapData.swapTransaction,
            lastValidBlockHeight: swapData.lastValidBlockHeight ?? null,
            prioritizationFeeLamports: swapData.prioritizationFeeLamports ?? null,
            attribution: COINGECKO_ATTRIBUTION,
            fetchedAt: new Date().toISOString(),
          },
          200,
          { 'Cache-Control': 'private, no-store' },
        );
      }

      return jsonResponse({ ok: false, error: 'Not found' }, 404);
    } catch (err) {
      if (err instanceof UpstreamNotFoundError) {
        return jsonResponse(
          {
            ok: false,
            error: err.message,
            attribution: COINGECKO_ATTRIBUTION,
            fetchedAt: new Date().toISOString(),
          },
          404,
        );
      }
      const message = err instanceof Error ? err.message : 'Upstream proxy error';
      return jsonResponse(
        {
          ok: false,
          error: message,
          attribution: COINGECKO_ATTRIBUTION,
          fetchedAt: new Date().toISOString(),
        },
        502,
      );
    }
  },
};
