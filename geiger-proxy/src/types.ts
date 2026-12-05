export type DataSourceMode = 'coingecko-pro' | 'coingecko-demo' | 'coingecko-public';

export interface Attribution {
  label: string;
  url: string;
}

export const COINGECKO_ATTRIBUTION: Attribution = {
  label: 'Powered by CoinGecko',
  url: 'https://www.coingecko.com?utm_source=geiger-seeker&utm_medium=referral',
};

export type RadiationLevel = 'CLEAN' | 'CAUTION' | 'HAZARD';
export type FactorSeverity = 'clean' | 'caution' | 'hazard';

export interface RadiationFactor {
  id: string;
  label: string;
  points: number;
  maxPoints: number;
  severity: FactorSeverity;
  detail: string;
}

export interface RadiationReport {
  score: number;
  level: RadiationLevel;
  summary: string;
  factors: RadiationFactor[];
}

export interface TopPoolSummary {
  address: string;
  name: string;
  dex: string;
  reserveUsd: number;
  poolCreatedAt: string | null;
  ageHours: number | null;
  buys1h: number;
  sells1h: number;
  buys24h: number;
  sells24h: number;
  sellPressurePct: number;
}

export interface RpcAuditResult {
  tokenProgram: 'spl-token' | 'token-2022' | 'unknown';
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  permanentDelegateActive: boolean;
  transferFeeBps: number | null;
  top10HolderPct: number | null;
}

export interface TokenAuditResponse {
  ok: true;
  source: DataSourceMode;
  attribution: Attribution;
  fetchedAt: string;
  token: {
    mint: string;
    symbol: string;
    name: string;
    imageUrl: string | null;
    priceUsd: number;
    priceChange24h: number;
    fdvUsd: number | null;
    marketCapUsd: number | null;
    volume24hUsd: number;
    verifiedInfo: boolean;
  };
  topPool: TopPoolSummary | null;
  rpcAudit: RpcAuditResult;
  radiation: RadiationReport;
}

export interface OhlcvCandle {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface PoolTradeItem {
  txHash: string;
  kind: 'buy' | 'sell';
  volumeUsd: number;
  priceUsd: number;
  timestamp: string;
}

export interface RadarPoolItem {
  score: number;
  level: RadiationLevel;
  mint: string;
  symbol: string;
  name: string;
  poolAddress: string;
  dex: string;
  priceUsd: number;
  priceChange24h: number;
  reserveUsd: number;
  ageHours: number | null;
  buys1h: number;
  sells1h: number;
  sellPressurePct: number;
}

export interface FxRatesResponse {
  ok: true;
  source: DataSourceMode;
  attribution: Attribution;
  fetchedAt: string;
  base: 'usd';
  rates: Record<string, number>;
  pricesUsd: {
    SOL: number;
    USDC: number;
    JUP: number;
    SKR: number;
  };
  changes24h: {
    SOL: number;
    USDC: number;
    JUP: number;
    SKR: number;
  };
  tokens: Record<'SOL' | 'USDC' | 'JUP' | 'SKR', Record<string, number>>;
}

export interface WalletSeekerResponse {
  ok: true;
  source: DataSourceMode;
  attribution: Attribution;
  fetchedAt: string;
  address: string;
  cluster: 'devnet' | 'mainnet-beta';
  solBalance: number;
  sgtVerified: boolean;
  sgtDetail: string;
  skrBalance: number;
}
