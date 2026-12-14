import { computePoolQuickRadiation, computeRadiationScore } from './radiation.js';
import { auditTokenMintRpc, SKR_MINT_ADDRESS } from './solanaRpc.js';
import {
  COINGECKO_ATTRIBUTION,
  type DataSourceMode,
  type FxRatesResponse,
  type OhlcvCandle,
  type PoolTradeItem,
  type RadarPoolItem,
  type TokenAuditResponse,
  type TopPoolSummary,
} from './types.js';

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
const CANONICAL_QUOTES = new Set([SOL_MINT, USDC_MINT, USDT_MINT]);

const PUBLIC_GT_BASE = 'https://api.geckoterminal.com/api/v2';
const PUBLIC_CG_BASE = 'https://api.coingecko.com/api/v3';
const PRO_CG_BASE = 'https://pro-api.coingecko.com/api/v3';

export function getConfiguredMode(): 'pro' | 'demo' | 'public' {
  const key = process.env.COINGECKO_API_KEY?.trim();
  if (!key) return 'public';
  return process.env.COINGECKO_PLAN?.trim().toLowerCase() === 'pro' ? 'pro' : 'demo';
}

function getUpstreamConfig(): {
  mode: DataSourceMode;
  onchainBase: string;
  marketBase: string;
  headers: Record<string, string>;
} {
  const key = process.env.COINGECKO_API_KEY?.trim();
  const plan = process.env.COINGECKO_PLAN?.trim().toLowerCase();
  const baseHeaders: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'geiger-proxy/1.0',
  };

  if (key && plan === 'pro') {
    return {
      mode: 'coingecko-pro',
      onchainBase: `${PRO_CG_BASE}/onchain`,
      marketBase: PRO_CG_BASE,
      headers: { ...baseHeaders, 'x-cg-pro-api-key': key },
    };
  }
  if (key) {
    return {
      mode: 'coingecko-demo',
      onchainBase: `${PUBLIC_CG_BASE}/onchain`,
      marketBase: PUBLIC_CG_BASE,
      headers: { ...baseHeaders, 'x-cg-demo-api-key': key },
    };
  }
  return {
    mode: 'coingecko-public',
    onchainBase: PUBLIC_GT_BASE,
    marketBase: PUBLIC_CG_BASE,
    headers: baseHeaders,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Serializes public GeckoTerminal requests with a small spacing so concurrent
// mobile screens (e.g. token + ohlcv + trades) do not trigger burst 429s.
let publicOnchainChain: Promise<void> = Promise.resolve();
let lastPublicOnchainAt = 0;
const PUBLIC_MIN_GAP_MS = 2200;

async function schedulePublicOnchain<T>(fn: () => Promise<T>): Promise<T> {
  // Cloudflare Workers forbids awaiting I/O promises created by a different request.
  if (typeof (globalThis as { caches?: unknown }).caches !== 'undefined') {
    return fn();
  }
  const run = publicOnchainChain.then(async () => {
    const elapsed = Date.now() - lastPublicOnchainAt;
    if (elapsed < PUBLIC_MIN_GAP_MS) {
      await sleep(PUBLIC_MIN_GAP_MS - elapsed);
    }
    lastPublicOnchainAt = Date.now();
    return fn();
  });
  publicOnchainChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function fetchJsonWithRetry<T>(
  url: string,
  headers: Record<string, string>,
): Promise<{ status: number; data: T | null }> {
  const maxAttempts = typeof (globalThis as { caches?: unknown }).caches !== 'undefined' ? 2 : 4;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
      if (res.ok) {
        const data = (await res.json()) as T;
        return { status: res.status, data };
      }
      if (res.status === 429 && attempt < maxAttempts - 1) {
        const retryAfterSec = Number(res.headers.get('retry-after') ?? '0');
        const delayMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(4000, retryAfterSec * 1000)
            : 1500 * (attempt + 1);
        await sleep(delayMs);
        continue;
      }
      return { status: res.status, data: null };
    } catch {
      if (attempt < maxAttempts - 1) {
        await sleep(600 * (attempt + 1));
        continue;
      }
      return { status: 0, data: null };
    }
  }
  return { status: 0, data: null };
}

export class UpstreamNotFoundError extends Error {
  readonly status = 404;
  constructor(message: string) {
    super(message);
    this.name = 'UpstreamNotFoundError';
  }
}

/**
 * Fetches an on-chain endpoint using configured CoinGecko Pro/Demo key when
 * available, automatically falling back to public GeckoTerminal on 401/403/429.
 * Never falls back on 404 (not found) to avoid cascading rate-limit bursts.
 */
async function fetchOnchain<T>(path: string): Promise<{ data: T; source: DataSourceMode }> {
  const cfg = getUpstreamConfig();
  if (cfg.mode !== 'coingecko-public') {
    const primary = await fetchJsonWithRetry<T>(`${cfg.onchainBase}${path}`, cfg.headers);
    if (primary.data !== null) {
      return { data: primary.data, source: cfg.mode };
    }
    if (primary.status === 404) {
      throw new UpstreamNotFoundError('Token or pool not found on CoinGecko Solana index');
    }
  }

  const fallback = await schedulePublicOnchain(() =>
    fetchJsonWithRetry<T>(`${PUBLIC_GT_BASE}${path}`, {
      Accept: 'application/json',
      'User-Agent': 'geiger-proxy/1.0',
    }),
  );
  if (fallback.status === 404) {
    throw new UpstreamNotFoundError('Token or pool not found on CoinGecko Solana index');
  }
  if (fallback.data === null) {
    throw new Error(`CoinGecko/GeckoTerminal onchain request failed (HTTP ${fallback.status || 'network'})`);
  }
  return { data: fallback.data, source: 'coingecko-public' };
}

async function fetchMarket<T>(path: string): Promise<{ data: T; source: DataSourceMode }> {
  const cfg = getUpstreamConfig();
  if (cfg.mode !== 'coingecko-public') {
    const primary = await fetchJsonWithRetry<T>(`${cfg.marketBase}${path}`, cfg.headers);
    if (primary.data !== null) {
      return { data: primary.data, source: cfg.mode };
    }
  }

  const fallback = await fetchJsonWithRetry<T>(`${PUBLIC_CG_BASE}${path}`, {
    Accept: 'application/json',
    'User-Agent': 'geiger-proxy/1.0',
  });
  if (fallback.data === null) {
    throw new Error(`CoinGecko market request failed (HTTP ${fallback.status || 'network'})`);
  }
  return { data: fallback.data, source: 'coingecko-public' };
}

function toNum(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function toNullableNum(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const parsed = Number(val);
  return Number.isFinite(parsed) ? parsed : null;
}

function computeAgeHours(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Number(((Date.now() - ms) / 3_600_000).toFixed(1)));
}

interface GtPoolRecord {
  id?: string;
  attributes?: {
    address?: string;
    name?: string;
    pool_created_at?: string | null;
    base_token_price_usd?: string | null;
    quote_token_price_usd?: string | null;
    reserve_in_usd?: string | null;
    price_change_percentage?: { h24?: string | null; h1?: string | null };
    transactions?: {
      m5?: { buys?: number; sells?: number };
      h1?: { buys?: number; sells?: number };
      h24?: { buys?: number; sells?: number };
    };
    volume_usd?: { h24?: string | null };
  };
  relationships?: {
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
}

interface GtTokenResponse {
  data?: {
    attributes?: {
      address?: string;
      name?: string;
      symbol?: string;
      image_url?: string | null;
      price_usd?: string | null;
      fdv_usd?: string | null;
      market_cap_usd?: string | null;
      volume_usd?: { h24?: string | null };
    };
  };
  included?: GtPoolRecord[];
}

interface GtTokenInfoResponse {
  data?: {
    attributes?: {
      name?: string;
      symbol?: string;
      image_url?: string | null;
      gt_verified?: boolean;
      coingecko_coin_id?: string | null;
      mint_authority?: string;
      freeze_authority?: string;
      holders?: {
        distribution_percentage?: {
          top_10?: string | number;
        };
      };
    };
  };
}

interface GtPoolsListResponse {
  data?: GtPoolRecord[];
}

function normalizeTopPool(pool: GtPoolRecord | undefined): TopPoolSummary | null {
  const attr = pool?.attributes;
  if (!pool || !attr?.address) return null;

  const buys1h = toNum(attr.transactions?.h1?.buys, 0);
  const sells1h = toNum(attr.transactions?.h1?.sells, 0);
  const buys24h = toNum(attr.transactions?.h24?.buys, 0);
  const sells24h = toNum(attr.transactions?.h24?.sells, 0);
  const total1h = buys1h + sells1h;
  const total24h = buys24h + sells24h;
  const sellPressurePct =
    total1h > 0
      ? Math.round((sells1h / total1h) * 100)
      : total24h > 0
        ? Math.round((sells24h / total24h) * 100)
        : 0;

  return {
    address: attr.address,
    name: attr.name ?? 'SOL Pool',
    dex: pool.relationships?.dex?.data?.id ?? 'solana-dex',
    reserveUsd: toNum(attr.reserve_in_usd, 0),
    poolCreatedAt: attr.pool_created_at ?? null,
    ageHours: computeAgeHours(attr.pool_created_at),
    buys1h,
    sells1h,
    buys24h,
    sells24h,
    sellPressurePct,
  };
}

function stripNetworkPrefix(id?: string): string {
  if (!id) return '';
  return id.startsWith('solana_') ? id.slice('solana_'.length) : id;
}

function normalizeRadarPool(pool: GtPoolRecord): RadarPoolItem | null {
  const attr = pool.attributes;
  if (!attr?.address) return null;

  const baseMint = stripNetworkPrefix(pool.relationships?.base_token?.data?.id);
  const quoteMint = stripNetworkPrefix(pool.relationships?.quote_token?.data?.id);
  const flipped =
    CANONICAL_QUOTES.has(baseMint) && Boolean(quoteMint) && !CANONICAL_QUOTES.has(quoteMint);
  const targetMint = flipped ? quoteMint : baseMint || quoteMint;
  if (!targetMint) return null;

  const rawName = attr.name ?? 'UNKNOWN / SOL';
  const parts = rawName.split('/').map((s) => s.trim());
  const symbol = flipped && parts[1] ? parts[1] : parts[0] || targetMint.slice(0, 6);

  const reserveUsd = toNum(attr.reserve_in_usd, 0);
  const ageHours = computeAgeHours(attr.pool_created_at);
  const rawBuys1h = toNum(attr.transactions?.h1?.buys, 0);
  const rawSells1h = toNum(attr.transactions?.h1?.sells, 0);
  const buys1h = flipped ? rawSells1h : rawBuys1h;
  const sells1h = flipped ? rawBuys1h : rawSells1h;
  const total1h = buys1h + sells1h;
  const sellPressurePct = total1h > 0 ? Math.round((sells1h / total1h) * 100) : 0;

  const priceUsd =
    targetMint === quoteMint && targetMint !== baseMint
      ? toNum(attr.quote_token_price_usd, 0)
      : toNum(attr.base_token_price_usd, 0);

  const quick = computePoolQuickRadiation({ reserveUsd, ageHours, buys1h, sells1h });

  return {
    score: quick.score,
    level: quick.level,
    mint: targetMint,
    symbol,
    name: rawName,
    poolAddress: attr.address,
    dex: pool.relationships?.dex?.data?.id ?? 'solana-dex',
    priceUsd,
    priceChange24h: toNum(attr.price_change_percentage?.h24, 0),
    reserveUsd,
    ageHours,
    buys1h,
    sells1h,
    sellPressurePct,
  };
}

export async function getTokenAudit(mint: string): Promise<TokenAuditResponse> {
  // Run CoinGecko/GeckoTerminal token overview + /info + Solana RPC checks concurrently.
  // Only fetch /pools?page=1 if ?include=top_pools returned no included pools, conserving rate limits.
  const [tokenRes, infoRes, rpcAudit] = await Promise.allSettled([
    fetchOnchain<GtTokenResponse>(`/networks/solana/tokens/${mint}?include=top_pools`),
    fetchOnchain<GtTokenInfoResponse>(`/networks/solana/tokens/${mint}/info`),
    auditTokenMintRpc(mint),
  ]);

  if (tokenRes.status === 'rejected') {
    throw tokenRes.reason;
  }

  const tokenPayload = tokenRes.value.data;
  const tokenAttr = tokenPayload.data?.attributes;
  if (!tokenAttr) {
    throw new Error(`Token ${mint} not found on Solana on-chain index`);
  }

  const infoAttr = infoRes.status === 'fulfilled' ? infoRes.value.data.data?.attributes : undefined;
  let poolsList = tokenPayload.included ?? [];
  const hasBasePool = poolsList.some(
    (p) => stripNetworkPrefix(p.relationships?.base_token?.data?.id) === mint,
  );
  if (poolsList.length === 0 || !hasBasePool) {
    try {
      const poolsFallback = await fetchOnchain<GtPoolsListResponse>(
        `/networks/solana/tokens/${mint}/pools?page=1`,
      );
      if (Array.isArray(poolsFallback.data.data) && poolsFallback.data.data.length > 0) {
        const seen = new Set(poolsList.map((p) => p.attributes?.address));
        for (const p of poolsFallback.data.data) {
          if (p.attributes?.address && !seen.has(p.attributes.address)) {
            poolsList.push(p);
          }
        }
      }
    } catch {
      // Proceed with existing poolsList if fallback fails
    }
  }

  // Rank candidate pools: prefer base-side pools with canonical quotes & real 24h volume
  // over spoofed/single-sided CLMM pools with inflated nominal reserves (e.g. MONERO / SOL).
  const poolRank = (pool: GtPoolRecord): number => {
    const attr = pool.attributes;
    const reserve = toNum(attr?.reserve_in_usd, 0);
    const vol24h = toNum(attr?.volume_usd?.h24, 0);
    const tx1h = toNum(attr?.transactions?.h1?.buys, 0) + toNum(attr?.transactions?.h1?.sells, 0);
    const tx24h = toNum(attr?.transactions?.h24?.buys, 0) + toNum(attr?.transactions?.h24?.sells, 0);
    const baseId = stripNetworkPrefix(pool.relationships?.base_token?.data?.id);
    const quoteId = stripNetworkPrefix(pool.relationships?.quote_token?.data?.id);
    const isBase = baseId === mint;
    const hasCanonicalQuote = CANONICAL_QUOTES.has(isBase ? quoteId : baseId);
    const suspiciousClmm =
      (reserve >= 250_000 && vol24h < 1_000) || (reserve >= 10_000_000 && tx1h === 0);
    const effectiveReserve = suspiciousClmm ? Math.min(reserve, 1_000) : reserve;

    let score = Math.log10(effectiveReserve + 10) * 10 + Math.log10(vol24h + 10) * 10;
    if (isBase) score += 100;
    if (hasCanonicalQuote) score += 20;
    if (tx1h > 0) score += 15;
    if (tx24h >= 10) score += 5;
    if (suspiciousClmm) score -= 120;
    return score;
  };

  const sortedPools = [...poolsList].sort((a, b) => poolRank(b) - poolRank(a));
  const topPoolRaw = sortedPools[0] ?? tokenPayload.included?.[0];
  const topPool = normalizeTopPool(topPoolRaw);

  const rpc =
    rpcAudit.status === 'fulfilled'
      ? rpcAudit.value
      : {
          tokenProgram: 'unknown' as const,
          mintAuthorityActive: null,
          freezeAuthorityActive: null,
          permanentDelegateActive: false,
          transferFeeBps: null,
          top10HolderPct: null,
        };

  // Fallback to GeckoTerminal /info holder distribution if public RPC rate-limited getTokenLargestAccounts
  if (rpc.top10HolderPct === null) {
    const gtTop10 = toNullableNum(infoAttr?.holders?.distribution_percentage?.top_10);
    if (gtTop10 !== null) {
      rpc.top10HolderPct = Number(gtTop10.toFixed(2));
    }
  }
  // Fallback to GT info authority flags only if RPC failed completely
  if (rpc.mintAuthorityActive === null && infoAttr?.mint_authority) {
    rpc.mintAuthorityActive = infoAttr.mint_authority === 'yes';
  }
  if (rpc.freezeAuthorityActive === null && infoAttr?.freeze_authority) {
    rpc.freezeAuthorityActive = infoAttr.freeze_authority === 'yes';
  }

  const topPoolVol24h = toNum(topPoolRaw?.attributes?.volume_usd?.h24, 0);
  const verifiedInfo = Boolean(infoAttr?.gt_verified || infoAttr?.coingecko_coin_id);
  const radiation = computeRadiationScore({
    reserveUsd: topPool?.reserveUsd ?? null,
    volume24hUsd: topPoolVol24h,
    ageHours: topPool?.ageHours ?? null,
    buys1h: topPool?.buys1h ?? 0,
    sells1h: topPool?.sells1h ?? 0,
    buys24h: topPool?.buys24h ?? 0,
    sells24h: topPool?.sells24h ?? 0,
    verifiedInfo,
    rpcAudit: rpc,
  });

  const priceChange24h = toNum(topPoolRaw?.attributes?.price_change_percentage?.h24, 0);

  return {
    ok: true,
    source: tokenRes.value.source,
    attribution: COINGECKO_ATTRIBUTION,
    fetchedAt: new Date().toISOString(),
    token: {
      mint,
      symbol: (tokenAttr.symbol || infoAttr?.symbol || mint.slice(0, 6)).toUpperCase(),
      name: tokenAttr.name || infoAttr?.name || 'Solana Token',
      imageUrl: tokenAttr.image_url ?? infoAttr?.image_url ?? null,
      priceUsd: toNum(tokenAttr.price_usd, 0),
      priceChange24h,
      fdvUsd: toNullableNum(tokenAttr.fdv_usd),
      marketCapUsd: toNullableNum(tokenAttr.market_cap_usd),
      volume24hUsd: toNum(tokenAttr.volume_usd?.h24, 0),
      verifiedInfo,
    },
    topPool,
    rpcAudit: rpc,
    radiation,
  };
}

interface GtOhlcvResponse {
  data?: {
    attributes?: {
      ohlcv_list?: number[][];
    };
  };
}

export async function getPoolOhlcv(pool: string): Promise<{
  ok: true;
  pool: string;
  candles: OhlcvCandle[];
  source: DataSourceMode;
  attribution: typeof COINGECKO_ATTRIBUTION;
  fetchedAt: string;
}> {
  const res = await fetchOnchain<GtOhlcvResponse>(
    `/networks/solana/pools/${pool}/ohlcv/hour?aggregate=1&limit=24`,
  );
  const rawList = res.data.data?.attributes?.ohlcv_list ?? [];
  const candles: OhlcvCandle[] = rawList
    .filter((row) => Array.isArray(row) && row.length >= 6)
    .map(([ts, open, high, low, close, volume]) => ({
      ts: Number(ts),
      open: Number(open),
      high: Number(high),
      low: Number(low),
      close: Number(close),
      volume: Number(volume),
    }))
    .sort((a, b) => a.ts - b.ts);

  return {
    ok: true,
    pool,
    candles,
    source: res.source,
    attribution: COINGECKO_ATTRIBUTION,
    fetchedAt: new Date().toISOString(),
  };
}

interface GtTradesResponse {
  data?: Array<{
    attributes?: {
      tx_hash?: string;
      kind?: string;
      volume_in_usd?: string | number;
      price_to_in_usd?: string | number;
      price_from_in_usd?: string | number;
      block_timestamp?: string;
    };
  }>;
}

export async function getPoolTrades(pool: string): Promise<{
  ok: true;
  pool: string;
  trades: PoolTradeItem[];
  source: DataSourceMode;
  attribution: typeof COINGECKO_ATTRIBUTION;
  fetchedAt: string;
}> {
  const res = await fetchOnchain<GtTradesResponse>(`/networks/solana/pools/${pool}/trades`);
  const trades: PoolTradeItem[] = (res.data.data ?? []).slice(0, 12).map((item) => {
    const attr = item.attributes ?? {};
    const kind: 'buy' | 'sell' = attr.kind === 'sell' ? 'sell' : 'buy';
    const rawPrice = kind === 'buy' ? attr.price_to_in_usd : attr.price_from_in_usd;
    return {
      txHash: attr.tx_hash ?? '',
      kind,
      volumeUsd: toNum(attr.volume_in_usd, 0),
      priceUsd: toNum(rawPrice, 0),
      timestamp: attr.block_timestamp ?? new Date().toISOString(),
    };
  });

  return {
    ok: true,
    pool,
    trades,
    source: res.source,
    attribution: COINGECKO_ATTRIBUTION,
    fetchedAt: new Date().toISOString(),
  };
}

export async function getRadarPools(tab: 'trending' | 'new'): Promise<{
  ok: true;
  tab: 'trending' | 'new';
  pools: RadarPoolItem[];
  source: DataSourceMode;
  attribution: typeof COINGECKO_ATTRIBUTION;
  fetchedAt: string;
}> {
  const endpoint =
    tab === 'new' ? '/networks/solana/new_pools' : '/networks/solana/trending_pools';
  const res = await fetchOnchain<GtPoolsListResponse>(endpoint);
  const pools = (res.data.data ?? [])
    .map(normalizeRadarPool)
    .filter((item): item is RadarPoolItem => item !== null)
    .slice(0, 20);

  return {
    ok: true,
    tab,
    pools,
    source: res.source,
    attribution: COINGECKO_ATTRIBUTION,
    fetchedAt: new Date().toISOString(),
  };
}

export async function searchSolanaPools(query: string): Promise<{
  ok: true;
  query: string;
  pools: RadarPoolItem[];
  source: DataSourceMode;
  attribution: typeof COINGECKO_ATTRIBUTION;
  fetchedAt: string;
}> {
  const encoded = encodeURIComponent(query);
  const res = await fetchOnchain<GtPoolsListResponse>(
    `/search/pools?query=${encoded}&network=solana`,
  );
  const pools = (res.data.data ?? [])
    .filter((p) => !p.id || p.id.startsWith('solana_'))
    .map(normalizeRadarPool)
    .filter((item): item is RadarPoolItem => item !== null)
    .slice(0, 20);

  return {
    ok: true,
    query,
    pools,
    source: res.source,
    attribution: COINGECKO_ATTRIBUTION,
    fetchedAt: new Date().toISOString(),
  };
}

type SimplePricePayload = Record<string, Record<string, number>>;

export async function getFxRates(vsCurrencies: string[]): Promise<FxRatesResponse> {
  const vsList = vsCurrencies.length > 0 ? vsCurrencies : ['usd', 'eur', 'idr', 'sgd', 'jpy'];
  const withUsd = Array.from(new Set(['usd', ...vsList]));
  const vsParam = encodeURIComponent(withUsd.join(','));

  const [marketRes, skrRes] = await Promise.allSettled([
    fetchMarket<SimplePricePayload>(
      `/simple/price?ids=solana,usd-coin,jupiter-exchange-solana&vs_currencies=${vsParam}&include_24hr_change=true`,
    ),
    fetchOnchain<GtTokenResponse>(`/networks/solana/tokens/${SKR_MINT_ADDRESS}?include=top_pools`),
  ]);

  if (marketRes.status === 'rejected') {
    throw marketRes.reason;
  }

  const market = marketRes.value.data;
  const solMap = market.solana ?? {};
  const usdcMap = market['usd-coin'] ?? {};
  const jupMap = market['jupiter-exchange-solana'] ?? {};

  const solUsd = toNum(solMap.usd, 0);
  const usdcUsd = toNum(usdcMap.usd, 1);
  const jupUsd = toNum(jupMap.usd, 0);

  // Derive fiat FX rates relative to 1 USD using USDC or SOL cross-rate
  const rates: Record<string, number> = { usd: 1 };
  for (const cur of vsList) {
    if (cur === 'usd') {
      rates.usd = 1;
      continue;
    }
    const usdcFiat = usdcMap[cur];
    if (typeof usdcFiat === 'number' && usdcUsd > 0) {
      rates[cur] = Number((usdcFiat / usdcUsd).toFixed(6));
    } else if (typeof solMap[cur] === 'number' && solUsd > 0) {
      rates[cur] = Number((solMap[cur] / solUsd).toFixed(6));
    }
  }

  const skrUsd =
    skrRes.status === 'fulfilled'
      ? toNum(skrRes.value.data.data?.attributes?.price_usd, 0)
      : 0;
  const skrChange24h =
    skrRes.status === 'fulfilled'
      ? toNum(skrRes.value.data.included?.[0]?.attributes?.price_change_percentage?.h24, 0)
      : 0;

  const buildTokenCurrencies = (
    directMap: Record<string, number>,
    usdPrice: number,
  ): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const cur of vsList) {
      if (typeof directMap[cur] === 'number') {
        out[cur] = directMap[cur];
      } else if (typeof rates[cur] === 'number') {
        out[cur] = Number((usdPrice * rates[cur]).toPrecision(6));
      }
    }
    return out;
  };

  return {
    ok: true,
    source: marketRes.value.source,
    attribution: COINGECKO_ATTRIBUTION,
    fetchedAt: new Date().toISOString(),
    base: 'usd',
    rates,
    pricesUsd: {
      SOL: solUsd,
      USDC: usdcUsd,
      JUP: jupUsd,
      SKR: skrUsd,
    },
    changes24h: {
      SOL: Number(toNum(solMap.usd_24h_change, 0).toFixed(2)),
      USDC: Number(toNum(usdcMap.usd_24h_change, 0).toFixed(2)),
      JUP: Number(toNum(jupMap.usd_24h_change, 0).toFixed(2)),
      SKR: Number(skrChange24h.toFixed(2)),
    },
    tokens: {
      SOL: buildTokenCurrencies(solMap, solUsd),
      USDC: buildTokenCurrencies(usdcMap, usdcUsd),
      JUP: buildTokenCurrencies(jupMap, jupUsd),
      SKR: buildTokenCurrencies({}, skrUsd),
    },
  };
}
