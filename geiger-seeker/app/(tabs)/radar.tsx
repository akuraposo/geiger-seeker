import { useFocusEffect, useRouter } from 'expo-router'
import { Accelerometer } from 'expo-sensors'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Svg, { Circle, Path } from 'react-native-svg'
import { CoinGeckoFooter } from '@/components/geiger/CoinGeckoFooter'
import { GeigerSignalMark, INSTRUMENT_MAX_WIDTH, RiskBadge } from '@/components/geiger/HardwarePrimitives'
import {
  FIAT_ORDER,
  formatAgeHours,
  formatCompactFiat,
  formatDeltaPct,
  formatPrice,
  GEIGER,
  KNOWN_MINTS,
  TABULAR_NUMS,
} from '@/constants/geiger-theme'
import { fetchRadarPools, RadarPoolItem, searchTokens } from '@/src/geiger-api'
import { useGeigerStore } from '@/src/geiger-store'
import { triggerKeycapClick, triggerSweepPulse } from '@/src/haptics'
import { isValidSolanaPublicKey } from '@/src/solana-actions'

export default function RadarScreen() {
  const router = useRouter()
  const { proxyUrl, fx, refreshFx, fiat, setFiat, fiatRate, setActiveMint, showToast } = useGeigerStore()

  const [tab, setTab] = useState<'trending' | 'new' | 'rwa'>('trending')
  const [query, setQuery] = useState('')
  const [pools, setPools] = useState<RadarPoolItem[]>([])
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [sweepStatus, setSweepStatus] = useState<'READY' | 'SWEEPING'>('READY')
  const lastShakeRef = useRef<number>(0)
  const loadReqIdRef = useRef<number>(0)

  const loadPools = useCallback(
    async (activeTab: 'trending' | 'new' | 'rwa', searchStr = '', withPulse = false) => {
      const reqId = ++loadReqIdRef.current
      setLoading(true)
      setSweepStatus('SWEEPING')
      setErrorMsg(null)
      if (withPulse) triggerSweepPulse()

      try {
        const trimmed = searchStr.trim()
        if (trimmed && isValidSolanaPublicKey(trimmed)) {
          setActiveMint(trimmed)
          router.navigate('/(tabs)')
          return
        }
        const res = trimmed ? await searchTokens(proxyUrl, trimmed) : await fetchRadarPools(proxyUrl, activeTab)
        if (loadReqIdRef.current !== reqId) return
        setPools(res.pools)
      } catch (err) {
        if (loadReqIdRef.current === reqId) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to reach geiger-proxy')
        }
      } finally {
        if (loadReqIdRef.current === reqId) {
          setLoading(false)
          setSweepStatus('READY')
        }
      }
    },
    [proxyUrl, router, setActiveMint],
  )

  useEffect(() => {
    let active = true
    ;(async () => {
      await Promise.resolve()
      if (!active) return
      setLoading(true)
      setSweepStatus('SWEEPING')
      setErrorMsg(null)
      try {
        const res = await fetchRadarPools(proxyUrl, tab)
        if (active) setPools(res.pools)
      } catch (err) {
        if (active) setErrorMsg(err instanceof Error ? err.message : 'Unable to reach geiger-proxy')
      } finally {
        if (active) {
          setLoading(false)
          setSweepStatus('READY')
        }
      }
    })()
    return () => {
      active = false
    }
  }, [tab, proxyUrl])

  // Real Accelerometer Shake-to-Sweep listener (native Android/iOS only, active ONLY when Radar tab is focused)
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === 'web') return undefined
      let subscription: { remove: () => void } | null = null
      try {
        Accelerometer.setUpdateInterval(150)
        subscription = Accelerometer.addListener(({ x, y, z }) => {
          const magnitude = Math.sqrt(x * x + y * y + z * z)
          const now = Date.now()
          if (magnitude > 1.85 && now - lastShakeRef.current > 2000) {
            lastShakeRef.current = now
            showToast('SHAKE DETECTED', 'Sweeping live CoinGecko Solana pools...', 'info')
            refreshFx()
            loadPools(tab, query, true)
          }
        })
      } catch {
        // Ignore accelerometer unsupported in headless emulator
      }
      return () => {
        subscription?.remove()
      }
    }, [tab, query, loadPools, refreshFx, showToast]),
  )

  const handleCycleFiat = () => {
    triggerKeycapClick()
    const idx = FIAT_ORDER.indexOf(fiat)
    setFiat(FIAT_ORDER[(idx + 1) % FIAT_ORDER.length])
  }

  const handleManualSweep = () => {
    refreshFx()
    loadPools(tab, query, true)
  }

  const handleSelectPool = (mint: string) => {
    triggerKeycapClick()
    setActiveMint(mint)
    router.navigate('/(tabs)')
  }

  const solQ = fx?.prices.SOL
  const skrQ = fx?.prices.SKR
  const jupQ = fx?.prices.JUP
  const solDelta = fx?.changes24h?.SOL ?? solQ?.change24h ?? 0
  const skrDelta = fx?.changes24h?.SKR ?? skrQ?.change24h ?? 0
  const jupDelta = fx?.changes24h?.JUP ?? jupQ?.change24h ?? 0

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Top Bar */}
      <View style={styles.topBarOuter}>
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <GeigerSignalMark size={18} />
            <Text style={[TABULAR_NUMS, styles.wordmark]} numberOfLines={1}>
              GEIGER · RADAR
            </Text>
          </View>
          <Pressable onPress={handleCycleFiat} style={styles.fiatPill}>
            <Text style={[TABULAR_NUMS, styles.fiatText]}>{fiat}</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Pinned Seeker Ecosystem Carbon OLED Strip */}
        <View style={styles.ecoStrip}>
          <EcoCell
            symbol="SOL"
            price={formatPrice(solQ?.usd, fiat, fiatRate)}
            delta={solDelta}
            onPress={() => handleSelectPool(KNOWN_MINTS.SOL)}
          />
          <View style={styles.ecoDivider} />
          <EcoCell
            symbol="SKR"
            price={formatPrice(skrQ?.usd, fiat, fiatRate)}
            delta={skrDelta}
            onPress={() => handleSelectPool(KNOWN_MINTS.SKR)}
          />
          <View style={styles.ecoDivider} />
          <EcoCell
            symbol="JUP"
            price={formatPrice(jupQ?.usd, fiat, fiatRate)}
            delta={jupDelta}
            onPress={() => handleSelectPool(KNOWN_MINTS.JUP)}
          />
        </View>

        {/* Search Input + Safety Orange SWEEP Trigger (Max 1 Orange Control) */}
        <View style={styles.searchRow}>
          <View style={styles.searchInputWrap}>
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
              <Circle cx={11} cy={11} r={7} stroke={GEIGER.inkSecondary} strokeWidth={1.8} />
              <Path d="M20 20l-3.8-3.8" stroke={GEIGER.inkSecondary} strokeWidth={1.8} strokeLinecap="round" />
            </Svg>
            <TextInput
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={handleManualSweep}
              placeholder="Search tokens or mint..."
              placeholderTextColor={GEIGER.inkMuted}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              style={[TABULAR_NUMS, styles.searchInput]}
            />
            {query.length > 0 ? (
              <Pressable
                onPress={() => {
                  setQuery('')
                  loadPools(tab, '', false)
                }}
              >
                <Text style={[TABULAR_NUMS, styles.clearX]}>×</Text>
              </Pressable>
            ) : null}
          </View>

          <Pressable
            onPress={handleManualSweep}
            style={({ pressed }) => [styles.sweepBtn, pressed && styles.sweepBtnPressed]}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                <Circle cx={12} cy={12} r={8} stroke="#FFFFFF" strokeWidth={1.8} />
                <Circle cx={12} cy={12} r={4} stroke="#FFFFFF" strokeWidth={1.5} />
                <Circle cx={12} cy={12} r={1.6} fill="#FFFFFF" />
              </Svg>
            )}
            <Text style={[TABULAR_NUMS, styles.sweepText]}>SWEEP</Text>
          </Pressable>
        </View>

        {/* Shake-to-Sweep Telemetry Status Line */}
        <View style={styles.statusRow}>
          <Text style={[TABULAR_NUMS, styles.statusHint]} numberOfLines={1}>
            {Platform.OS === 'web' ? 'TAP SWEEP TO REFRESH POOLS' : 'SHAKE TO SWEEP POOLS'}
          </Text>
          <Text style={[TABULAR_NUMS, styles.statusRight]} numberOfLines={1}>
            {sweepStatus} · {pools.length} POOLS
          </Text>
        </View>

        {/* TRENDING POOLS / NEW POOLS Segmented Toggle */}
        <View style={styles.segmentWrap}>
          <Pressable
            onPress={() => {
              triggerKeycapClick()
              setQuery('')
              setTab('trending')
            }}
            style={[styles.segmentBtn, tab === 'trending' && styles.segmentBtnActive]}
          >
            <Text
              style={[TABULAR_NUMS, styles.segmentText, tab === 'trending' && styles.segmentTextActive]}
              numberOfLines={1}
            >
              TRENDING POOLS
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              triggerKeycapClick()
              setQuery('')
              setTab('new')
            }}
            style={[styles.segmentBtn, tab === 'new' && styles.segmentBtnActive]}
          >
            <Text
              style={[TABULAR_NUMS, styles.segmentText, tab === 'new' && styles.segmentTextActive]}
              numberOfLines={1}
            >
              NEW POOLS
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              triggerKeycapClick()
              setQuery('')
              setTab('rwa')
            }}
            style={[styles.segmentBtn, tab === 'rwa' && styles.segmentBtnActive]}
          >
            <Text
              style={[TABULAR_NUMS, styles.segmentText, tab === 'rwa' && styles.segmentTextActive]}
              numberOfLines={1}
            >
              RWA
            </Text>
          </Pressable>
        </View>

        {/* Offline / Error Banner */}
        {errorMsg ? (
          <View style={styles.errorCard}>
            <Text style={[TABULAR_NUMS, styles.errorTitle]}>PROXY UNREACHABLE</Text>
            <Text style={styles.errorBody}>{errorMsg}</Text>
          </View>
        ) : null}

        {/* Pool List Cards */}
        {loading && pools.length === 0 ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={GEIGER.accentOrange} />
            <Text style={[TABULAR_NUMS, styles.loadingLabel]}>SWEEPING COINGECKO SOLANA POOLS...</Text>
          </View>
        ) : null}

        {pools.map((pool) => {
          const total = pool.buys1h + pool.sells1h
          const buyRatio = total > 0 ? Math.round((pool.buys1h / total) * 100) : 50
          const sellRatio = 100 - buyRatio

          return (
            <Pressable
              key={`${pool.poolAddress}-${pool.mint}`}
              onPress={() => handleSelectPool(pool.mint)}
              style={({ pressed }) => [styles.poolCard, pressed && styles.poolCardPressed]}
            >
              <View style={styles.poolTopRow}>
                <Text style={[TABULAR_NUMS, styles.poolSymbol]} numberOfLines={1}>
                  {pool.symbol}
                </Text>
                <View style={styles.poolPriceGroup}>
                  <Text style={[TABULAR_NUMS, styles.poolPrice]} numberOfLines={1}>
                    {formatPrice(pool.priceUsd, fiat, fiatRate)}
                  </Text>
                  <Text
                    style={[
                      TABULAR_NUMS,
                      styles.poolDelta,
                      { color: pool.priceChange24h >= 0 ? GEIGER.ledClean : GEIGER.ledHazard },
                    ]}
                    numberOfLines={1}
                  >
                    {formatDeltaPct(pool.priceChange24h)}
                  </Text>
                </View>
              </View>

              <View style={styles.poolMidRow}>
                <Text style={[TABULAR_NUMS, styles.poolMeta]} numberOfLines={1}>
                  LIQ {formatCompactFiat(pool.reserveUsd, fiat, fiatRate)} · AGE {formatAgeHours(pool.ageHours)}
                </Text>
                <RiskBadge level={pool.level} score={pool.score} />
              </View>

              <View style={styles.poolBottomRow}>
                <Text style={[TABULAR_NUMS, styles.bsLabel]}>1H B/S</Text>
                <View style={styles.bsTrack}>
                  <View style={[styles.bsBuy, { flex: Math.max(4, buyRatio) }]} />
                  <View style={[styles.bsSell, { flex: Math.max(4, sellRatio) }]} />
                </View>
                <Text style={[TABULAR_NUMS, styles.dexTag]} numberOfLines={1}>
                  {pool.dex.toUpperCase()}
                </Text>
              </View>
            </Pressable>
          )
        })}

        <CoinGeckoFooter prefix="ONCHAIN POOLS" />
      </ScrollView>
    </SafeAreaView>
  )
}

function EcoCell({
  symbol,
  price,
  delta,
  onPress,
}: {
  symbol: string
  price: string
  delta: number
  onPress: () => void
}) {
  return (
    <Pressable onPress={onPress} style={styles.ecoCell}>
      <View style={styles.ecoTop}>
        <Text style={[TABULAR_NUMS, styles.ecoSymbol]} numberOfLines={1}>
          {symbol}
        </Text>
        <Text
          style={[TABULAR_NUMS, styles.ecoDelta, { color: delta >= 0 ? GEIGER.ledClean : GEIGER.ledHazard }]}
          numberOfLines={1}
        >
          {formatDeltaPct(delta)}
        </Text>
      </View>
      <Text style={[TABULAR_NUMS, styles.ecoPrice]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>
        {price}
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: GEIGER.bgChassis,
  },
  topBarOuter: {
    width: '100%',
    borderBottomWidth: 1,
    borderBottomColor: GEIGER.borderChassis,
    alignItems: 'center',
  },
  topBar: {
    width: '100%',
    maxWidth: INSTRUMENT_MAX_WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
    minWidth: 0,
  },
  wordmark: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: GEIGER.inkPrimary,
  },
  fiatPill: {
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexShrink: 0,
  },
  fiatText: {
    fontSize: 11,
    fontWeight: '600',
    color: GEIGER.inkPrimary,
  },
  scrollContent: {
    width: '100%',
    maxWidth: INSTRUMENT_MAX_WIDTH,
    alignSelf: 'center',
    padding: 16,
    paddingBottom: 36,
    gap: 10,
  },
  ecoStrip: {
    flexDirection: 'row',
    backgroundColor: GEIGER.bgOled,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: GEIGER.borderOled,
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  ecoCell: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 6,
  },
  ecoDivider: {
    width: 1,
    backgroundColor: GEIGER.borderOled,
  },
  ecoTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 4,
  },
  ecoSymbol: {
    color: GEIGER.inkOledSecondary,
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  ecoDelta: {
    fontSize: 10,
    fontWeight: '600',
    flexShrink: 1,
  },
  ecoPrice: {
    color: GEIGER.inkOledPrimary,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 4,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'stretch',
  },
  searchInputWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 54,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    color: GEIGER.inkPrimary,
  },
  clearX: {
    fontSize: 18,
    color: GEIGER.inkSecondary,
    paddingHorizontal: 4,
  },
  sweepBtn: {
    width: 68,
    height: 54,
    backgroundColor: GEIGER.accentOrange,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    flexShrink: 0,
  },
  sweepBtnPressed: {
    backgroundColor: GEIGER.accentOrangePressed,
  },
  sweepText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 2,
  },
  statusHint: {
    flex: 1,
    minWidth: 0,
    fontSize: 10,
    letterSpacing: 0.8,
    color: GEIGER.inkSecondary,
  },
  statusRight: {
    flexShrink: 0,
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.7,
    color: GEIGER.inkPrimary,
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: GEIGER.bgTrack,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 8,
    padding: 3,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 6,
  },
  segmentBtnActive: {
    backgroundColor: GEIGER.bgOled,
  },
  segmentText: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 1,
    color: GEIGER.inkSecondary,
  },
  segmentTextActive: {
    color: GEIGER.inkOledPrimary,
  },
  errorCard: {
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.ledHazard,
    borderRadius: 12,
    padding: 12,
  },
  errorTitle: {
    color: GEIGER.ledHazard,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  errorBody: {
    color: GEIGER.inkSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  loadingBox: {
    paddingVertical: 28,
    alignItems: 'center',
    gap: 10,
  },
  loadingLabel: {
    fontSize: 10,
    letterSpacing: 1,
    color: GEIGER.inkSecondary,
  },
  poolCard: {
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  poolCardPressed: {
    backgroundColor: GEIGER.bgKeycapPressed,
  },
  poolTopRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  poolPriceGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    flexShrink: 0,
  },
  poolSymbol: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    fontWeight: '700',
    color: GEIGER.inkPrimary,
  },
  poolPrice: {
    fontSize: 14,
    fontWeight: '600',
    color: GEIGER.inkPrimary,
  },
  poolDelta: {
    fontSize: 11,
    fontWeight: '600',
  },
  poolMidRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  poolMeta: {
    flex: 1,
    minWidth: 0,
    fontSize: 11,
    color: GEIGER.inkSecondary,
  },
  poolBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bsLabel: {
    fontSize: 10,
    color: GEIGER.inkMuted,
  },
  bsTrack: {
    flex: 1,
    maxWidth: 140,
    flexDirection: 'row',
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: GEIGER.bgTrack,
    gap: 2,
  },
  bsBuy: {
    backgroundColor: GEIGER.ledClean,
    borderRadius: 2,
  },
  bsSell: {
    backgroundColor: GEIGER.ledHazard,
    borderRadius: 2,
  },
  dexTag: {
    marginLeft: 'auto',
    maxWidth: 110,
    fontSize: 9,
    color: GEIGER.inkMuted,
    letterSpacing: 0.7,
  },
})
