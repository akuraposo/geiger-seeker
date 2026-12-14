import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Linking from 'expo-linking'
import { router } from 'expo-router'
import React, {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { FiatCode, KNOWN_MINTS, RiskLevel } from '@/constants/geiger-theme'
import { fetchFxRates, fetchProxyHealth, FxResponse, getDefaultProxyUrl, LIVE_PUBLIC_PROXY_URL } from '@/src/geiger-api'
import { parseScanInput, SolanaPayPayload } from '@/src/solana-actions'

const STORAGE_KEYS = {
  proxyUrl: 'geiger:proxyUrl:v1',
  fiat: 'geiger:fiat:v1',
  watchlist: 'geiger:watchlist:v1',
  receipts: 'geiger:receipts:v1',
  alertsToday: 'geiger:alertsToday:v1',
} as const

export interface SentinelThresholds {
  liqDrop20: boolean
  priceMove15: boolean
  sellSurge3x: boolean
}

export interface SentinelWatchItem {
  mint: string
  symbol: string
  pairName: string
  lastPriceUsd: number
  lastLiquidityUsd: number
  lastScore: number
  lastLevel: RiskLevel
  armedAt: string
  thresholds: SentinelThresholds
}

export interface GeigerReceipt {
  id: string
  kind: 'memo' | 'pay'
  symbol: string
  mint: string
  score: number
  level: RiskLevel
  signature: string
  cluster: 'devnet' | 'mainnet-beta'
  timestamp: string
  memoPayload: string
  amountSol?: number
  recipient?: string
}

export interface ToastMessage {
  id: number
  title: string
  body?: string
  level: 'clean' | 'caution' | 'hazard' | 'info'
}

export interface ProxyStatus {
  online: boolean | null
  mode: string | null
  latencyMs: number | null
  error: string | null
}

const DEFAULT_WATCHLIST: SentinelWatchItem[] = [
  {
    mint: KNOWN_MINTS.BONK,
    symbol: 'BONK',
    pairName: 'BONK/SOL',
    lastPriceUsd: 0,
    lastLiquidityUsd: 0,
    lastScore: 18,
    lastLevel: 'CLEAN',
    armedAt: new Date().toISOString(),
    thresholds: { liqDrop20: true, priceMove15: true, sellSurge3x: false },
  },
  {
    mint: KNOWN_MINTS.JUP,
    symbol: 'JUP',
    pairName: 'JUP/SOL',
    lastPriceUsd: 0,
    lastLiquidityUsd: 0,
    lastScore: 12,
    lastLevel: 'CLEAN',
    armedAt: new Date().toISOString(),
    thresholds: { liqDrop20: true, priceMove15: true, sellSurge3x: false },
  },
  {
    mint: KNOWN_MINTS.WIF,
    symbol: 'WIF',
    pairName: 'WIF/USDC',
    lastPriceUsd: 0,
    lastLiquidityUsd: 0,
    lastScore: 34,
    lastLevel: 'CAUTION',
    armedAt: new Date().toISOString(),
    thresholds: { liqDrop20: true, priceMove15: true, sellSurge3x: false },
  },
]

export interface GeigerStoreValue {
  hydrated: boolean
  activeMint: string
  setActiveMint: (mint: string) => void
  activePayRequest: SolanaPayPayload | null
  setActivePayRequest: (payload: SolanaPayPayload | null) => void
  applyScanPayload: (raw: string) => { ok: boolean; label: string }

  fiat: FiatCode
  setFiat: (fiat: FiatCode) => void
  fiatRate: number

  proxyUrl: string
  setProxyUrl: (url: string) => Promise<void>
  proxyStatus: ProxyStatus
  pingProxy: (overrideUrl?: string) => Promise<boolean>

  fx: FxResponse | null
  refreshFx: () => Promise<void>

  watchlist: SentinelWatchItem[]
  armToken: (item: Omit<SentinelWatchItem, 'armedAt' | 'thresholds'>) => void
  disarmToken: (mint: string) => void
  isTokenArmed: (mint: string) => boolean
  toggleThreshold: (mint: string, key: keyof SentinelThresholds) => void
  updateWatchlistTelemetry: (
    mint: string,
    patch: Partial<Pick<SentinelWatchItem, 'lastPriceUsd' | 'lastLiquidityUsd' | 'lastScore' | 'lastLevel'>>,
  ) => void

  receipts: GeigerReceipt[]
  addReceipt: (receipt: Omit<GeigerReceipt, 'id'>) => void

  alertsFiredToday: number
  incrementAlertsFired: () => void

  toast: ToastMessage | null
  showToast: (title: string, body?: string, level?: ToastMessage['level']) => void
  dismissToast: () => void
}

const GeigerStoreContext = createContext<GeigerStoreValue | null>(null)

export function GeigerProvider({ children }: PropsWithChildren) {
  const [hydrated, setHydrated] = useState(false)
  const [activeMint, setActiveMintState] = useState<string>(KNOWN_MINTS.BONK)
  const [activePayRequest, setActivePayRequest] = useState<SolanaPayPayload | null>(null)
  const [fiat, setFiatState] = useState<FiatCode>('USD')
  const [proxyUrl, setProxyUrlState] = useState<string>(getDefaultProxyUrl())
  const [proxyStatus, setProxyStatus] = useState<ProxyStatus>({
    online: null,
    mode: null,
    latencyMs: null,
    error: null,
  })
  const [fx, setFx] = useState<FxResponse | null>(null)
  const [watchlist, setWatchlist] = useState<SentinelWatchItem[]>(DEFAULT_WATCHLIST)
  const [receipts, setReceipts] = useState<GeigerReceipt[]>([])
  const [alertsFiredToday, setAlertsFiredToday] = useState<number>(0)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = useCallback((title: string, body?: string, level: ToastMessage['level'] = 'info') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast({ id: Date.now(), title, body, level })
    toastTimerRef.current = setTimeout(() => {
      setToast(null)
    }, 4500)
  }, [])

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast(null)
  }, [])

  const setActiveMint = useCallback((mint: string) => {
    setActiveMintState(mint)
    setActivePayRequest(null)
  }, [])

  const applyScanPayload = useCallback(
    (raw: string): { ok: boolean; label: string } => {
      const parsed = parseScanInput(raw)
      if (!parsed) {
        return { ok: false, label: 'Unrecognized Solana mint or Solana Pay URI' }
      }
      if (parsed.kind === 'solana-pay') {
        setActivePayRequest(parsed)
        setActiveMintState(parsed.splToken ?? KNOWN_MINTS.SOL)
        showToast(
          'SOLANA PAY INTERCEPTED',
          `Auditing ${parsed.amount} ${parsed.splToken ? 'SPL' : 'SOL'} before signing`,
          'caution',
        )
        return { ok: true, label: `Solana Pay (${parsed.amount} ${parsed.splToken ? 'SPL' : 'SOL'})` }
      }
      setActivePayRequest(null)
      setActiveMintState(parsed.mint)
      return { ok: true, label: parsed.mint }
    },
    [showToast],
  )

  // Hydrate persisted preferences & logs
  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const [savedProxy, savedFiat, savedWatchlist, savedReceipts, savedAlerts] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEYS.proxyUrl),
          AsyncStorage.getItem(STORAGE_KEYS.fiat),
          AsyncStorage.getItem(STORAGE_KEYS.watchlist),
          AsyncStorage.getItem(STORAGE_KEYS.receipts),
          AsyncStorage.getItem(STORAGE_KEYS.alertsToday),
        ])
        if (!mounted) return
        if (savedProxy && savedProxy.trim()) {
          const cleanedProxy = savedProxy.trim().replace(/\/+$/, '')
          if (cleanedProxy.includes('geiger-seeker-proxy.netlify.app')) {
            setProxyUrlState(LIVE_PUBLIC_PROXY_URL)
            AsyncStorage.setItem(STORAGE_KEYS.proxyUrl, LIVE_PUBLIC_PROXY_URL).catch(() => undefined)
          } else {
            setProxyUrlState(cleanedProxy)
          }
        }
        if (savedFiat && ['USD', 'EUR', 'IDR', 'SGD', 'JPY'].includes(savedFiat)) {
          setFiatState(savedFiat as FiatCode)
        }
        if (savedWatchlist) {
          const parsed = JSON.parse(savedWatchlist) as SentinelWatchItem[]
          if (Array.isArray(parsed)) setWatchlist(parsed)
        }
        if (savedReceipts) {
          const parsed = JSON.parse(savedReceipts) as GeigerReceipt[]
          if (Array.isArray(parsed)) setReceipts(parsed)
        }
        if (savedAlerts) {
          const today = new Date().toISOString().slice(0, 10)
          try {
            const parsed = JSON.parse(savedAlerts) as { date?: string; count?: number } | number
            if (typeof parsed === 'object' && parsed !== null) {
              if (parsed.date === today && typeof parsed.count === 'number' && parsed.count >= 0) {
                setAlertsFiredToday(parsed.count)
              }
            } else if (typeof parsed === 'number' && Number.isFinite(parsed) && parsed >= 0) {
              setAlertsFiredToday(parsed)
            }
          } catch {
            // Ignore malformed alerts counter
          }
        }
      } catch {
        // Ignore AsyncStorage hydration failures
      } finally {
        if (mounted) setHydrated(true)
      }
    })()
    return () => {
      mounted = false
    }
  }, [])

  // Deep link intake (geiger-seeker://scan?mint=... and solana:...)
  useEffect(() => {
    const handleUrl = (url: string | null, isWarm: boolean) => {
      if (!url) return
      if (url.startsWith('solana:') || url.includes('mint=') || url.includes('/scan')) {
        const res = applyScanPayload(url)
        if (isWarm && res.ok) {
          try {
            router.navigate('/(tabs)')
          } catch {
            // Router not ready yet
          }
        }
      }
    }
    Linking.getInitialURL()
      .then((initial) => handleUrl(initial, false))
      .catch(() => undefined)
    const sub = Linking.addEventListener('url', (event) => handleUrl(event.url, true))
    return () => {
      sub.remove()
    }
  }, [applyScanPayload])

  const pingProxy = useCallback(
    async (overrideUrl?: string): Promise<boolean> => {
      const target = (overrideUrl ?? proxyUrl).trim().replace(/\/+$/, '') || getDefaultProxyUrl()
      try {
        const { health, latencyMs } = await fetchProxyHealth(target)
        setProxyStatus({ online: true, mode: health.mode, latencyMs, error: null })
        return true
      } catch (err) {
        setProxyStatus({
          online: false,
          mode: null,
          latencyMs: null,
          error: err instanceof Error ? err.message : 'Proxy unreachable',
        })
        return false
      }
    },
    [proxyUrl],
  )

  const refreshFx = useCallback(async () => {
    try {
      const data = await fetchFxRates(proxyUrl)
      setFx(data)
    } catch {
      // Keep last known FX if proxy is offline
    }
  }, [proxyUrl])

  useEffect(() => {
    if (!hydrated) return
    let active = true
    const target = proxyUrl.trim().replace(/\/+$/, '') || getDefaultProxyUrl()
    fetchProxyHealth(target)
      .then(({ health, latencyMs }) => {
        if (active) setProxyStatus({ online: true, mode: health.mode, latencyMs, error: null })
      })
      .catch((err) => {
        if (active) {
          setProxyStatus({
            online: false,
            mode: null,
            latencyMs: null,
            error: err instanceof Error ? err.message : 'Proxy unreachable',
          })
        }
      })
    fetchFxRates(target)
      .then((data) => {
        if (active) setFx(data)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [hydrated, proxyUrl])

  const setFiat = useCallback((next: FiatCode) => {
    setFiatState(next)
    AsyncStorage.setItem(STORAGE_KEYS.fiat, next).catch(() => undefined)
  }, [])

  const setProxyUrl = useCallback(async (url: string) => {
    const clean = url.trim().replace(/\/+$/, '') || getDefaultProxyUrl()
    setProxyUrlState(clean)
    await AsyncStorage.setItem(STORAGE_KEYS.proxyUrl, clean).catch(() => undefined)
  }, [])

  const persistWatchlist = useCallback((next: SentinelWatchItem[]) => {
    AsyncStorage.setItem(STORAGE_KEYS.watchlist, JSON.stringify(next)).catch(() => undefined)
  }, [])

  const armToken = useCallback(
    (item: Omit<SentinelWatchItem, 'armedAt' | 'thresholds'>) => {
      setWatchlist((prev) => {
        const exists = prev.some((w) => w.mint === item.mint)
        const next = exists
          ? prev.map((w) => (w.mint === item.mint ? { ...w, ...item } : w))
          : [
              {
                ...item,
                armedAt: new Date().toISOString(),
                thresholds: { liqDrop20: true, priceMove15: true, sellSurge3x: false },
              },
              ...prev,
            ]
        persistWatchlist(next)
        return next
      })
    },
    [persistWatchlist],
  )

  const disarmToken = useCallback(
    (mint: string) => {
      setWatchlist((prev) => {
        const next = prev.filter((w) => w.mint !== mint)
        persistWatchlist(next)
        return next
      })
    },
    [persistWatchlist],
  )

  const isTokenArmed = useCallback((mint: string) => watchlist.some((w) => w.mint === mint), [watchlist])

  const toggleThreshold = useCallback(
    (mint: string, key: keyof SentinelThresholds) => {
      setWatchlist((prev) => {
        const next = prev.map((w) =>
          w.mint === mint ? { ...w, thresholds: { ...w.thresholds, [key]: !w.thresholds[key] } } : w,
        )
        persistWatchlist(next)
        return next
      })
    },
    [persistWatchlist],
  )

  const updateWatchlistTelemetry = useCallback(
    (
      mint: string,
      patch: Partial<Pick<SentinelWatchItem, 'lastPriceUsd' | 'lastLiquidityUsd' | 'lastScore' | 'lastLevel'>>,
    ) => {
      setWatchlist((prev) => {
        const next = prev.map((w) => (w.mint === mint ? { ...w, ...patch } : w))
        persistWatchlist(next)
        return next
      })
    },
    [persistWatchlist],
  )

  const addReceipt = useCallback((receipt: Omit<GeigerReceipt, 'id'>) => {
    setReceipts((prev) => {
      const next: GeigerReceipt[] = [
        { ...receipt, id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}` },
        ...prev,
      ].slice(0, 50)
      AsyncStorage.setItem(STORAGE_KEYS.receipts, JSON.stringify(next)).catch(() => undefined)
      return next
    })
  }, [])

  const incrementAlertsFired = useCallback(() => {
    const today = new Date().toISOString().slice(0, 10)
    setAlertsFiredToday((prev) => {
      const next = prev + 1
      AsyncStorage.setItem(STORAGE_KEYS.alertsToday, JSON.stringify({ date: today, count: next })).catch(
        () => undefined,
      )
      return next
    })
  }, [])

  const fiatRate = useMemo(() => {
    if (fiat === 'USD') return 1
    return fx?.rates?.[fiat] ?? (fiat === 'EUR' ? 0.92 : fiat === 'IDR' ? 15800 : fiat === 'SGD' ? 1.34 : 152)
  }, [fiat, fx])

  const value = useMemo<GeigerStoreValue>(
    () => ({
      hydrated,
      activeMint,
      setActiveMint,
      activePayRequest,
      setActivePayRequest,
      applyScanPayload,
      fiat,
      setFiat,
      fiatRate,
      proxyUrl,
      setProxyUrl,
      proxyStatus,
      pingProxy,
      fx,
      refreshFx,
      watchlist,
      armToken,
      disarmToken,
      isTokenArmed,
      toggleThreshold,
      updateWatchlistTelemetry,
      receipts,
      addReceipt,
      alertsFiredToday,
      incrementAlertsFired,
      toast,
      showToast,
      dismissToast,
    }),
    [
      hydrated,
      activeMint,
      setActiveMint,
      activePayRequest,
      applyScanPayload,
      fiat,
      setFiat,
      fiatRate,
      proxyUrl,
      setProxyUrl,
      proxyStatus,
      pingProxy,
      fx,
      refreshFx,
      watchlist,
      armToken,
      disarmToken,
      isTokenArmed,
      toggleThreshold,
      updateWatchlistTelemetry,
      receipts,
      addReceipt,
      alertsFiredToday,
      incrementAlertsFired,
      toast,
      showToast,
      dismissToast,
    ],
  )

  return <GeigerStoreContext.Provider value={value}>{children}</GeigerStoreContext.Provider>
}

export function useGeigerStore(): GeigerStoreValue {
  const ctx = useContext(GeigerStoreContext)
  if (!ctx) throw new Error('useGeigerStore must be used inside <GeigerProvider />')
  return ctx
}
