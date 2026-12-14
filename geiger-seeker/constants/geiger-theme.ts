import { Platform, TextStyle } from 'react-native'

export const GEIGER = {
  bgChassis: '#F4F2EC',
  bgKeycap: '#FFFFFF',
  bgKeycapPressed: '#EAE7DF',
  bgTrack: '#E5E2D9',

  bgOled: '#121316',
  bgOledElevated: '#1B1D22',
  borderOled: '#2A2D35',

  borderChassis: '#D8D4C8',
  borderStrong: '#B9B4A6',

  inkPrimary: '#121316',
  inkSecondary: '#5C5B56',
  inkMuted: '#8A8880',
  inkOledPrimary: '#F8F9FA',
  inkOledSecondary: '#9CA0AA',

  accentOrange: '#FF4D00',
  accentOrangePressed: '#D94100',
  ledClean: '#00C853',
  ledCaution: '#FFB300',
  ledHazard: '#E53935',
} as const

export const MONO_FONT = Platform.select({
  ios: 'SpaceMono',
  android: 'SpaceMono',
  default: 'SpaceMono, ui-monospace, SFMono-Regular, Menlo, monospace',
})

export const TABULAR_NUMS: TextStyle = {
  fontFamily: MONO_FONT,
  fontVariant: ['tabular-nums'],
}

export type RiskLevel = 'CLEAN' | 'CAUTION' | 'HAZARD'
export type FiatCode = 'USD' | 'EUR' | 'IDR' | 'SGD' | 'JPY'

export const FIAT_ORDER: FiatCode[] = ['USD', 'EUR', 'IDR', 'SGD', 'JPY']

export const FIAT_SYMBOLS: Record<FiatCode, string> = {
  USD: '$',
  EUR: '€',
  IDR: 'Rp',
  SGD: 'S$',
  JPY: '¥',
}

export function getRiskColor(level: RiskLevel | 'clean' | 'caution' | 'hazard'): string {
  const normalized = level.toUpperCase()
  if (normalized === 'HAZARD') return GEIGER.ledHazard
  if (normalized === 'CAUTION') return GEIGER.ledCaution
  return GEIGER.ledClean
}

export function truncateMint(address: string, lead = 4, tail = 4): string {
  if (!address || address.length <= lead + tail + 3) return address || '—'
  return `${address.slice(0, lead)}...${address.slice(-tail)}`
}

export function formatCompactUsd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`
  if (value >= 1) return `$${value.toFixed(0)}`
  return `$${value.toFixed(2)}`
}

export function formatCompactFiat(usdValue: number | null | undefined, fiat: FiatCode = 'USD', rate = 1): string {
  if (usdValue == null || !Number.isFinite(usdValue)) return '—'
  const converted = usdValue * (Number.isFinite(rate) && rate > 0 ? rate : 1)
  const sym = FIAT_SYMBOLS[fiat]
  if (converted >= 1_000_000_000_000) return `${sym}${(converted / 1_000_000_000_000).toFixed(2)}T`
  if (converted >= 1_000_000_000) return `${sym}${(converted / 1_000_000_000).toFixed(2)}B`
  if (converted >= 1_000_000) return `${sym}${(converted / 1_000_000).toFixed(2)}M`
  if (converted >= 1_000) return `${sym}${(converted / 1_000).toFixed(1)}K`
  if (converted >= 1) return `${sym}${converted.toFixed(0)}`
  return `${sym}${converted.toFixed(2)}`
}

export function formatPrice(usdValue: number | null | undefined, fiat: FiatCode = 'USD', rate = 1): string {
  if (usdValue == null || !Number.isFinite(usdValue)) return '—'
  const converted = usdValue * (Number.isFinite(rate) && rate > 0 ? rate : 1)
  const sym = FIAT_SYMBOLS[fiat]
  if (fiat === 'IDR' || fiat === 'JPY') {
    if (converted >= 100) return `${sym}${Math.round(converted).toLocaleString('en-US')}`
    if (converted >= 1) return `${sym}${converted.toFixed(2)}`
    return `${sym}${converted.toFixed(4)}`
  }
  if (converted >= 1000) return `${sym}${converted.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
  if (converted >= 1) return `${sym}${converted.toFixed(2)}`
  if (converted >= 0.01) return `${sym}${converted.toFixed(4)}`
  if (converted >= 0.0001) return `${sym}${converted.toFixed(6)}`
  if (converted > 0) return `${sym}${converted.toFixed(8)}`
  return `${sym}0.00`
}

export function formatFiatValue(usdValue: number | null | undefined, fiat: FiatCode = 'USD', rate = 1): string {
  if (usdValue == null || !Number.isFinite(usdValue)) return '—'
  const converted = usdValue * (Number.isFinite(rate) && rate > 0 ? rate : 1)
  const sym = FIAT_SYMBOLS[fiat]
  if (fiat === 'IDR' || fiat === 'JPY') {
    return `${sym}${Math.round(converted).toLocaleString('en-US')}`
  }
  return `${sym}${converted.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function formatAgeHours(ageHours: number | null | undefined): string {
  if (ageHours == null || !Number.isFinite(ageHours)) return 'N/A'
  if (ageHours < 1) return `${Math.max(1, Math.round(ageHours * 60))}M`
  if (ageHours < 48) return `${Math.round(ageHours)}H`
  const days = Math.round(ageHours / 24)
  if (days >= 365) return `${(days / 365).toFixed(1)}Y`
  return `${days}D`
}

export function formatDeltaPct(delta: number | null | undefined): string {
  if (delta == null || !Number.isFinite(delta)) return '0.0%'
  const sign = delta > 0 ? '+' : ''
  return `${sign}${delta.toFixed(1)}%`
}

export const KNOWN_MINTS = {
  SOL: 'So11111111111111111111111111111111111111112',
  USDC: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  BONK: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
  JUP: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  WIF: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
  SKR: 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3',
} as const
