import { RiskLevel } from '@/constants/geiger-theme'

export const LIVE_PUBLIC_PROXY_URL = 'https://geiger-seeker-proxy.agoenkcoeg4.workers.dev'

export interface Attribution {
  label: string
  url: string
}

export const DEFAULT_ATTRIBUTION: Attribution = {
  label: 'Powered by CoinGecko',
  url: 'https://www.coingecko.com?utm_source=geiger-seeker&utm_medium=referral',
}

export function getDefaultProxyUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_PROXY_URL?.trim()
  if (envUrl) return envUrl.replace(/\/+$/, '')
  return LIVE_PUBLIC_PROXY_URL
}

export interface ProxyHealthResponse {
  ok: true
  service: string
  mode: 'pro' | 'demo' | 'public'
  cacheEntries: number
  uptimeSec: number
}

export interface RadiationFactor {
  id: string
  label: string
  points: number
  maxPoints: number
  severity: 'clean' | 'caution' | 'hazard'
  detail: string
}

export interface TokenAuditResponse {
  ok: true
  source: string
  attribution: Attribution
  fetchedAt: string
  token: {
    mint: string
    symbol: string
    name: string
    imageUrl: string | null
    priceUsd: number
    priceChange24h: number
    fdvUsd: number | null
    marketCapUsd: number | null
    volume24hUsd: number
    verifiedInfo: boolean
  }
  topPool: {
    address: string
    name: string
    dex: string
    reserveUsd: number
    poolCreatedAt: string | null
    ageHours: number | null
    buys1h: number
    sells1h: number
    buys24h: number
    sells24h: number
    sellPressurePct: number
  } | null
  rpcAudit: {
    tokenProgram: 'spl-token' | 'token-2022' | 'unknown'
    mintAuthorityActive: boolean | null
    freezeAuthorityActive: boolean | null
    permanentDelegateActive: boolean
    transferFeeBps: number | null
    top10HolderPct: number | null
  }
  radiation: {
    score: number
    level: RiskLevel
    summary: string
    factors: RadiationFactor[]
  }
}

export interface OhlcvCandle {
  ts: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface OhlcvResponse {
  ok: true
  candles: OhlcvCandle[]
  source: string
  attribution: Attribution
  fetchedAt: string
}

export interface PoolTrade {
  txHash: string
  kind: 'buy' | 'sell'
  volumeUsd: number
  priceUsd: number
  timestamp: string
}

export interface TradesResponse {
  ok: true
  trades: PoolTrade[]
  source: string
  attribution: Attribution
  fetchedAt: string
}

export interface RadarPoolItem {
  score: number
  level: RiskLevel
  mint: string
  symbol: string
  name: string
  poolAddress: string
  dex: string
  priceUsd: number
  priceChange24h: number
  reserveUsd: number
  ageHours: number | null
  buys1h: number
  sells1h: number
  sellPressurePct: number
}

export interface RadarResponse {
  ok: true
  pools: RadarPoolItem[]
  source: string
  attribution: Attribution
  fetchedAt: string
}

export interface FxTokenQuote {
  usd: number
  change24h: number
}

export interface FxResponse {
  ok: true
  prices: {
    SOL: FxTokenQuote
    USDC: FxTokenQuote
    JUP: FxTokenQuote
    SKR: FxTokenQuote
  }
  changes24h?: Record<string, number>
  rates: Record<string, number>
  source: string
  attribution: Attribution
  fetchedAt: string
}

export interface SeekerWalletResponse {
  ok: true
  address: string
  cluster: string
  solBalance: number
  sgtVerified: boolean
  sgtDetail: string
  skrBalance: number
}

export class GeigerApiError extends Error {
  status?: number
  offline: boolean

  constructor(message: string, opts?: { status?: number; offline?: boolean }) {
    super(message)
    this.name = 'GeigerApiError'
    this.status = opts?.status
    this.offline = opts?.offline ?? false
  }
}

async function fetchJson<T>(proxyUrl: string, path: string, timeoutMs = 22000): Promise<T> {
  const base = (proxyUrl || getDefaultProxyUrl()).replace(/\/+$/, '')
  const url = `${base}${path}`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })

    const text = await res.text()
    let data: unknown = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = null
    }

    if (!res.ok) {
      const errMsg =
        (data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
          ? (data as { error: string }).error
          : null) || `Proxy returned HTTP ${res.status}`
      throw new GeigerApiError(errMsg, { status: res.status, offline: false })
    }

    return data as T
  } catch (err) {
    if (err instanceof GeigerApiError) throw err
    const isAbort = err instanceof Error && err.name === 'AbortError'
    throw new GeigerApiError(
      isAbort
        ? `Proxy request timed out (${base}). Verify geiger-proxy is running.`
        : `Proxy unreachable at ${base}. Start geiger-proxy or update Proxy URL in Vault.`,
      { offline: true },
    )
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchProxyHealth(proxyUrl: string): Promise<{ health: ProxyHealthResponse; latencyMs: number }> {
  const t0 = Date.now()
  const health = await fetchJson<ProxyHealthResponse>(proxyUrl, '/health', 5000)
  return { health, latencyMs: Math.max(1, Date.now() - t0) }
}

export async function fetchTokenAudit(proxyUrl: string, mint: string): Promise<TokenAuditResponse> {
  return fetchJson<TokenAuditResponse>(proxyUrl, `/api/token/${encodeURIComponent(mint.trim())}`, 15000)
}

export async function fetchPoolOhlcv(proxyUrl: string, poolAddress: string): Promise<OhlcvResponse> {
  return fetchJson<OhlcvResponse>(proxyUrl, `/api/pool/${encodeURIComponent(poolAddress)}/ohlcv`, 12000)
}

export async function fetchPoolTrades(proxyUrl: string, poolAddress: string): Promise<TradesResponse> {
  return fetchJson<TradesResponse>(proxyUrl, `/api/pool/${encodeURIComponent(poolAddress)}/trades`, 12000)
}

function normalizeRadarResponse(raw: unknown): RadarResponse {
  const obj = (raw ?? {}) as Record<string, unknown>
  const list = (Array.isArray(obj.pools) ? obj.pools : Array.isArray(obj.items) ? obj.items : []) as RadarPoolItem[]
  return {
    ok: true,
    pools: list,
    source: typeof obj.source === 'string' ? obj.source : 'coingecko-public',
    attribution: (obj.attribution as Attribution) || DEFAULT_ATTRIBUTION,
    fetchedAt: typeof obj.fetchedAt === 'string' ? obj.fetchedAt : new Date().toISOString(),
  }
}

export async function fetchRadarPools(proxyUrl: string, tab: 'trending' | 'new' | 'rwa'): Promise<RadarResponse> {
  const raw = await fetchJson<unknown>(proxyUrl, `/api/radar?tab=${tab}`, 15000)
  return normalizeRadarResponse(raw)
}

export async function searchTokens(proxyUrl: string, query: string): Promise<RadarResponse> {
  const raw = await fetchJson<unknown>(proxyUrl, `/api/search?q=${encodeURIComponent(query.trim())}`, 15000)
  return normalizeRadarResponse(raw)
}

function extractChange(changesSrc: Record<string, unknown>, keys: string[]): number {
  for (const key of keys) {
    const val = changesSrc[key] ?? changesSrc[key.toUpperCase()] ?? changesSrc[key.toLowerCase()]
    const num = Number(val)
    if (val != null && Number.isFinite(num)) return num
  }
  return 0
}

function extractQuote(
  src: Record<string, unknown>,
  changesSrc: Record<string, unknown>,
  keys: string[],
  fallbackUsd: number,
): FxTokenQuote {
  const mapChange = extractChange(changesSrc, keys)
  for (const key of keys) {
    const entry = src[key]
    if (typeof entry === 'number' && Number.isFinite(entry)) {
      return { usd: entry, change24h: mapChange }
    }
    if (entry && typeof entry === 'object') {
      const rec = entry as Record<string, unknown>
      const usd = Number(rec.usd ?? rec.priceUsd ?? rec.price ?? fallbackUsd)
      const changeRaw = rec.change24h ?? rec.usd_24h_change ?? rec.priceChange24h
      const change24h = changeRaw != null && Number.isFinite(Number(changeRaw)) ? Number(changeRaw) : mapChange
      return {
        usd: Number.isFinite(usd) ? usd : fallbackUsd,
        change24h,
      }
    }
  }
  return { usd: fallbackUsd, change24h: mapChange }
}

export async function fetchFxRates(proxyUrl: string): Promise<FxResponse> {
  const raw = await fetchJson<Record<string, unknown>>(proxyUrl, '/api/fx?vs=usd,eur,idr,sgd,jpy', 10000)
  const priceRoot = ((raw.pricesUsd ?? raw.prices ?? raw.tokens ?? raw) || {}) as Record<string, unknown>
  const rawChanges = (raw.changes24h ?? {}) as Record<string, unknown>
  const rawRates = (raw.rates ?? {}) as Record<string, unknown>
  const rates: Record<string, number> = { USD: 1, EUR: 0.92, IDR: 15800, SGD: 1.34, JPY: 152 }
  const changes24h: Record<string, number> = {}

  for (const [k, v] of Object.entries(rawRates)) {
    const n = Number(v)
    if (Number.isFinite(n) && n > 0) {
      rates[k.toUpperCase()] = n
    }
  }

  for (const [k, v] of Object.entries(rawChanges)) {
    const n = Number(v)
    if (Number.isFinite(n)) {
      changes24h[k.toUpperCase()] = n
    }
  }

  return {
    ok: true,
    prices: {
      SOL: extractQuote(priceRoot, rawChanges, ['SOL', 'sol', 'solana'], 0),
      USDC: extractQuote(priceRoot, rawChanges, ['USDC', 'usdc', 'usd-coin'], 1),
      JUP: extractQuote(priceRoot, rawChanges, ['JUP', 'jup', 'jupiter-exchange-solana'], 0),
      SKR: extractQuote(priceRoot, rawChanges, ['SKR', 'skr', 'seeker'], 0),
    },
    changes24h,
    rates,
    source: typeof raw.source === 'string' ? raw.source : 'coingecko-public',
    attribution: (raw.attribution as Attribution) || DEFAULT_ATTRIBUTION,
    fetchedAt: typeof raw.fetchedAt === 'string' ? raw.fetchedAt : new Date().toISOString(),
  }
}

export async function fetchSeekerWallet(
  proxyUrl: string,
  address: string,
  cluster: 'devnet' | 'mainnet-beta',
): Promise<SeekerWalletResponse> {
  return fetchJson<SeekerWalletResponse>(
    proxyUrl,
    `/api/wallet/${encodeURIComponent(address)}/seeker?cluster=${cluster}`,
    12000,
  )
}

export interface BlockhashResponse {
  ok: true
  cluster: 'devnet' | 'mainnet-beta'
  blockhash: string
  lastValidBlockHeight: number
  minContextSlot: number
  fetchedAt: string
}

export async function fetchLatestBlockhash(
  proxyUrl: string,
  cluster: 'devnet' | 'mainnet-beta',
): Promise<BlockhashResponse> {
  return fetchJson<BlockhashResponse>(proxyUrl, `/api/rpc/blockhash?cluster=${cluster}`, 8000)
}

export interface SwapQuoteResponse {
  ok: true
  source: 'jupiter-lite' | 'jupiter-link'
  inputMint: string
  outputMint: string
  inAmount: string
  outAmount: string | null
  slippageBps?: number
  priceImpactPct: number | null
  routeCount: number
  quoteResponse?: Record<string, unknown> | null
  swapUrl: string
  attribution: Attribution
  fetchedAt: string
}

export interface SwapTxResponse {
  ok: true
  swapTransaction: string
  lastValidBlockHeight: number | null
  prioritizationFeeLamports: number | null
  attribution: Attribution
  fetchedAt: string
}

export interface WalletHoldingAuditItem {
  mint: string
  symbol: string
  name: string
  balance: number
  priceUsd: number
  valueUsd: number
  reserveUsd: number
  score: number
  level: RiskLevel
  tokenProgram: 'spl-token' | 'token-2022'
  indexed: boolean
}

export interface WalletHoldingsResponse {
  ok: true
  address: string
  cluster: 'devnet' | 'mainnet-beta'
  holdings: WalletHoldingAuditItem[]
  summary: { total: number; clean: number; caution: number; hazard: number }
  source: string
  attribution: Attribution
  fetchedAt: string
}

export async function fetchWalletHoldings(
  proxyUrl: string,
  address: string,
  cluster: 'devnet' | 'mainnet-beta',
): Promise<WalletHoldingsResponse> {
  return fetchJson<WalletHoldingsResponse>(
    proxyUrl,
    `/api/wallet/${encodeURIComponent(address)}/holdings?cluster=${cluster}`,
    15000,
  )
}

export async function fetchSwapQuote(
  proxyUrl: string,
  inputMint: string,
  outputMint: string,
  amount = '100000000',
  slippageBps = 100,
): Promise<SwapQuoteResponse> {
  return fetchJson<SwapQuoteResponse>(
    proxyUrl,
    `/api/quote?inputMint=${encodeURIComponent(inputMint)}&outputMint=${encodeURIComponent(outputMint)}&amount=${encodeURIComponent(amount)}&slippageBps=${slippageBps}`,
    8000,
  )
}

export async function fetchJupiterSwapTx(
  proxyUrl: string,
  userPublicKey: string,
  quoteResponse: Record<string, unknown>,
): Promise<SwapTxResponse> {
  const base = proxyUrl.trim().replace(/\/+$/, '') || getDefaultProxyUrl()
  // 1. Try GEIGER proxy first
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 10000)
    try {
      const res = await fetch(`${base}/api/swap/tx`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ userPublicKey, quoteResponse }),
        signal: controller.signal,
      })
      const data = (await res.json().catch(() => null)) as (SwapTxResponse & { error?: string }) | null
      if (res.ok && data?.ok && data.swapTransaction) {
        return data
      }
    } finally {
      clearTimeout(timer)
    }
  } catch {
    // Fall through to direct Jupiter public swap API from device IP
  }

  // 2. Direct Jupiter public swap API fallback (zero-key, avoids shared edge egress 429)
  const directController = new AbortController()
  const directTimer = setTimeout(() => directController.abort(), 12000)
  try {
    const directRes = await fetch('https://lite-api.jup.ag/swap/v1/swap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        quoteResponse,
        userPublicKey,
        wrapAndUnwrapSol: true,
        dynamicComputeUnitLimit: true,
        prioritizationFeeLamports: 'auto',
      }),
      signal: directController.signal,
    })
    const directData = (await directRes.json().catch(() => null)) as {
      swapTransaction?: string
      lastValidBlockHeight?: number
      prioritizationFeeLamports?: number
      error?: string
      message?: string
    } | null
    if (!directRes.ok || !directData?.swapTransaction) {
      throw new Error(directData?.error || directData?.message || `Jupiter swap HTTP ${directRes.status}`)
    }
    return {
      ok: true,
      swapTransaction: directData.swapTransaction,
      lastValidBlockHeight: directData.lastValidBlockHeight ?? null,
      prioritizationFeeLamports: directData.prioritizationFeeLamports ?? null,
      attribution: DEFAULT_ATTRIBUTION,
      fetchedAt: new Date().toISOString(),
    }
  } finally {
    clearTimeout(directTimer)
  }
}
