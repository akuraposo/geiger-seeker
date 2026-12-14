import {
  AndroidImportance,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
} from 'expo-notifications'
import { useRouter } from 'expo-router'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, AppState, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'
import { CoinGeckoFooter } from '@/components/geiger/CoinGeckoFooter'
import { GeigerSignalMark, INSTRUMENT_MAX_WIDTH, LedDot, RiskBadge } from '@/components/geiger/HardwarePrimitives'
import { formatPrice, GEIGER, KNOWN_MINTS, TABULAR_NUMS } from '@/constants/geiger-theme'
import { fetchTokenAudit } from '@/src/geiger-api'
import { FREE_WATCHLIST_LIMIT, SentinelThresholds, SentinelWatchItem, useGeigerStore } from '@/src/geiger-store'
import { triggerKeycapClick, triggerRadiationHaptic } from '@/src/haptics'

function formatUtcClock(date: Date): string {
  return `${date.toISOString().slice(11, 19)} UTC`
}

export default function SentinelScreen() {
  const router = useRouter()
  const {
    watchlist,
    disarmToken,
    toggleThreshold,
    updateWatchlistTelemetry,
    alertsFiredToday,
    incrementAlertsFired,
    proxyUrl,
    proxyStatus,
    pingProxy,
    fiat,
    fiatRate,
    setActiveMint,
    hasSgtPerks,
    showToast,
  } = useGeigerStore()

  const [utcNow, setUtcNow] = useState<string>('--:--:-- UTC')
  const [syncing, setSyncing] = useState(false)
  const [firingAlert, setFiringAlert] = useState(false)

  useEffect(() => {
    const updateClock = () => setUtcNow(formatUtcClock(new Date()))
    const immediate = setTimeout(updateClock, 0)
    const timer = setInterval(updateClock, 1000)
    return () => {
      clearTimeout(immediate)
      clearInterval(timer)
    }
  }, [])

  const dispatchNativeAlert = useCallback(
    async (title: string, body: string, mint?: string) => {
      await triggerRadiationHaptic('HAZARD')
      incrementAlertsFired()

      if (Platform.OS !== 'web') {
        try {
          if (Platform.OS === 'android') {
            await setNotificationChannelAsync('geiger-alerts', {
              name: 'GEIGER Hazard Alerts',
              importance: AndroidImportance.MAX,
              vibrationPattern: [0, 45, 55, 45, 40, 65, 35, 90],
              lightColor: GEIGER.accentOrange,
            })
          }
          const perms = await getPermissionsAsync()
          let status = perms.status
          if (status !== 'granted') {
            const req = await requestPermissionsAsync()
            status = req.status
          }
          if (status === 'granted') {
            await scheduleNotificationAsync({
              content: {
                title,
                body,
                sound: true,
                data: mint ? { mint } : undefined,
              },
              trigger: Platform.OS === 'android' ? { channelId: 'geiger-alerts' } : null,
            })
          }
        } catch {
          // Always show in-app toast fallback below
        }
      }

      showToast(title, body, 'hazard')
    },
    [incrementAlertsFired, showToast],
  )

  const handleFireTestAlert = async () => {
    if (firingAlert) return
    setFiringAlert(true)
    try {
      const sample = watchlist[0]
      const sym = sample?.symbol ?? 'BONK'
      const mint = sample?.mint ?? KNOWN_MINTS.BONK
      await dispatchNativeAlert(
        `GEIGER HAZARD · ${sym}`,
        `Simulated alert check: >3x sell ratio and liquidity drop threshold.`,
        mint,
      )
    } finally {
      setFiringAlert(false)
    }
  }

  const syncingRef = useRef(false)

  const syncWatchlistRules = useCallback(
    async (silent = false) => {
      if (syncingRef.current || watchlist.length === 0) return
      syncingRef.current = true
      if (!silent) triggerKeycapClick()
      setSyncing(true)
      try {
        await pingProxy()
        let breaches = 0
        for (const item of watchlist) {
          try {
            const audit = await fetchTokenAudit(proxyUrl, item.mint)
            const nextPrice = audit.token.priceUsd
            const nextLiq = audit.topPool?.reserveUsd ?? 0
            const buys1h = audit.topPool?.buys1h ?? 0
            const sells1h = audit.topPool?.sells1h ?? 0

            // Evaluate all armed rules independently (including 100% sell-only dumps where buys1h === 0)
            if (item.thresholds.liqDrop20 && item.lastLiquidityUsd > 0 && nextLiq < item.lastLiquidityUsd * 0.8) {
              breaches += 1
              await dispatchNativeAlert(
                `LIQ DROP · ${item.symbol}`,
                `Pool liquidity dropped >20% on CoinGecko feed.`,
                item.mint,
              )
            }
            if (
              item.thresholds.priceMove15 &&
              item.lastPriceUsd > 0 &&
              Math.abs(nextPrice - item.lastPriceUsd) / item.lastPriceUsd >= 0.15
            ) {
              breaches += 1
              await dispatchNativeAlert(
                `PRICE SWING · ${item.symbol}`,
                `Price moved ±15% from armed baseline.`,
                item.mint,
              )
            }
            if (item.thresholds.sellSurge3x && (buys1h > 0 ? sells1h >= buys1h * 3 : sells1h >= 5)) {
              breaches += 1
              await dispatchNativeAlert(
                `SELL SURGE >3X · ${item.symbol}`,
                `1H sells (${sells1h}) exceed threshold vs buys (${buys1h}).`,
                item.mint,
              )
            }

            updateWatchlistTelemetry(item.mint, {
              lastPriceUsd: nextPrice,
              lastLiquidityUsd: nextLiq,
              lastScore: audit.radiation.score,
              lastLevel: audit.radiation.level,
            })
          } catch {
            // Continue checking remaining armed tokens
          }
        }
        if (!silent && breaches === 0) {
          showToast('WATCHDOG SYNCED', `Verified ${watchlist.length} armed tokens · 0 rule breaches`, 'clean')
        }
      } finally {
        syncingRef.current = false
        setSyncing(false)
      }
    },
    [watchlist, pingProxy, proxyUrl, dispatchNativeAlert, updateWatchlistTelemetry, showToast],
  )

  const handleLiveSync = () => {
    void syncWatchlistRules(false)
  }

  // Real foreground watchdog polling (initial sync + every 60s + on app resume)
  useEffect(() => {
    if (watchlist.length === 0) return
    void syncWatchlistRules(true)
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') {
        void syncWatchlistRules(true)
      }
    }, 60_000)
    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void syncWatchlistRules(true)
      }
    })
    return () => {
      clearInterval(interval)
      appSub.remove()
    }
  }, [syncWatchlistRules, watchlist.length])

  const handleOpenInReticle = (item: SentinelWatchItem) => {
    triggerKeycapClick()
    setActiveMint(item.mint)
    router.navigate('/(tabs)')
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Top Bar */}
      <View style={styles.topBarOuter}>
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <GeigerSignalMark size={18} />
            <Text style={[TABULAR_NUMS, styles.wordmark]} numberOfLines={1}>
              GEIGER · SENTINEL
            </Text>
          </View>
          <View style={styles.armedPill}>
            <LedDot color={watchlist.length > 0 ? GEIGER.ledClean : GEIGER.inkMuted} size={6} />
            <Text style={[TABULAR_NUMS, styles.armedPillText]} numberOfLines={1}>
              {hasSgtPerks ? `${watchlist.length} · SGT PRO` : `${watchlist.length}/${FREE_WATCHLIST_LIMIT} ARMED`}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Recessed Carbon OLED Watchdog Status Card */}
        <View style={styles.watchdogCard}>
          <View style={styles.watchdogTopRow}>
            <View style={styles.watchdogStatusRow}>
              <LedDot color={proxyStatus.online === false ? GEIGER.ledHazard : GEIGER.ledClean} size={7} />
              <Text style={[TABULAR_NUMS, styles.watchdogStatusText]} numberOfLines={1}>
                WATCHDOG: {syncing ? 'SYNCING' : proxyStatus.online === false ? 'OFFLINE' : 'ACTIVE'}
              </Text>
            </View>
            <Text style={[TABULAR_NUMS, styles.utcClock]} numberOfLines={1}>
              {utcNow}
            </Text>
          </View>

          <View style={styles.watchdogDivider} />

          <View style={styles.telemetryRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[TABULAR_NUMS, styles.telemetryLabel]} numberOfLines={1}>
                TELEMETRY LOG
              </Text>
              <Text
                style={[TABULAR_NUMS, styles.alertsCount]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                {alertsFiredToday} {alertsFiredToday === 1 ? 'ALERT' : 'ALERTS'} FIRED TODAY
              </Text>
            </View>
            <Pressable onPress={handleLiveSync} style={styles.latencyPill}>
              {syncing ? (
                <ActivityIndicator color={GEIGER.ledClean} size="small" />
              ) : (
                <Text
                  style={[
                    TABULAR_NUMS,
                    styles.latencyText,
                    { color: proxyStatus.online === false ? GEIGER.ledHazard : GEIGER.ledClean },
                  ]}
                  numberOfLines={1}
                >
                  {proxyStatus.latencyMs != null ? `API ${proxyStatus.latencyMs}ms` : 'SYNC ↻'}
                </Text>
              )}
            </Pressable>
          </View>

          {/* Safety Orange Hero Trigger (Max 1 orange control on Sentinel) */}
          <Pressable
            onPress={handleFireTestAlert}
            disabled={firingAlert}
            style={({ pressed }) => [styles.fireAlertBtn, pressed && styles.fireAlertBtnPressed]}
          >
            <View style={styles.fireAlertLeft}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M12 3a6 6 0 0 0-6 6v4l-1.5 2.5h15L18 13V9a6 6 0 0 0-6-6Z"
                  stroke="#FFFFFF"
                  strokeWidth={1.8}
                  strokeLinejoin="round"
                />
                <Path d="M9.5 18.5a2.5 2.5 0 0 0 5 0" stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" />
              </Svg>
              <Text style={[TABULAR_NUMS, styles.fireAlertText]} numberOfLines={1}>
                FIRE TEST ALERT
              </Text>
            </View>
            <Text style={[TABULAR_NUMS, styles.fireAlertSub]} numberOfLines={1}>
              HAPTIC + PUSH
            </Text>
          </Pressable>
        </View>

        {/* Section Header */}
        <View style={styles.sectionHeader}>
          <Text style={[TABULAR_NUMS, styles.sectionTitle]}>ARMED WATCHLIST</Text>
          <Pressable onPress={handleLiveSync}>
            <Text style={[TABULAR_NUMS, styles.syncLink]}>{syncing ? 'CHECKING...' : 'SYNC RULES ↻'}</Text>
          </Pressable>
        </View>

        {/* Watchlist Cards */}
        {watchlist.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={[TABULAR_NUMS, styles.emptyTitle]}>NO TOKENS ARMED</Text>
            <Text style={styles.emptyBody}>
              Scan any Solana token in Reticle and tap the shield keycap to arm Sentinel alerts.
            </Text>
            <Pressable
              onPress={() => {
                triggerKeycapClick()
                router.navigate('/(tabs)')
              }}
              style={styles.emptyActionBtn}
            >
              <Text style={[TABULAR_NUMS, styles.emptyActionText]}>OPEN RETICLE ›</Text>
            </Pressable>
          </View>
        ) : (
          watchlist.map((item) => (
            <View key={item.mint} style={styles.tokenCard}>
              <View style={styles.tokenHeaderRow}>
                <View style={styles.tokenNameRow}>
                  <Text style={styles.tokenName} numberOfLines={1}>
                    {item.pairName}
                  </Text>
                  <RiskBadge level={item.lastLevel} score={item.lastScore} />
                </View>
                <View style={styles.tokenActions}>
                  <Pressable onPress={() => handleOpenInReticle(item)} style={styles.scanBtn}>
                    <Text style={[TABULAR_NUMS, styles.scanBtnText]}>SCAN ›</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      triggerKeycapClick()
                      disarmToken(item.mint)
                    }}
                    style={styles.removeBtn}
                    accessibilityLabel={`Remove ${item.symbol}`}
                  >
                    <Text style={[TABULAR_NUMS, styles.removeText]}>×</Text>
                  </Pressable>
                </View>
              </View>

              <Text style={[TABULAR_NUMS, styles.tokenPrice]} numberOfLines={1}>
                {formatPrice(item.lastPriceUsd, fiat, fiatRate)}
              </Text>

              <View style={styles.tokenDivider} />

              <View style={styles.thresholdRow}>
                <ThresholdSwitch
                  label="LIQ -20%"
                  active={item.thresholds.liqDrop20}
                  onPress={() => {
                    triggerKeycapClick()
                    toggleThreshold(item.mint, 'liqDrop20')
                  }}
                />
                <ThresholdSwitch
                  label="PRICE ±15%"
                  active={item.thresholds.priceMove15}
                  onPress={() => {
                    triggerKeycapClick()
                    toggleThreshold(item.mint, 'priceMove15')
                  }}
                />
                <ThresholdSwitch
                  label="SELL >3X"
                  active={item.thresholds.sellSurge3x}
                  onPress={() => {
                    triggerKeycapClick()
                    toggleThreshold(item.mint, 'sellSurge3x')
                  }}
                />
              </View>
            </View>
          ))
        )}

        <CoinGeckoFooter prefix="LIVE FEED" />
      </ScrollView>
    </SafeAreaView>
  )
}

function ThresholdSwitch({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.switchPill, active ? styles.switchPillOn : styles.switchPillOff]}>
      <LedDot color={active ? GEIGER.accentOrange : GEIGER.inkMuted} size={6} />
      <Text
        style={[TABULAR_NUMS, styles.switchText, { color: active ? GEIGER.inkOledPrimary : GEIGER.inkSecondary }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
      >
        {label}
      </Text>
    </Pressable>
  )
}

export type _EnsureThresholdsUsed = keyof SentinelThresholds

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
  armedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 6,
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  armedPillText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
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
  watchdogCard: {
    backgroundColor: GEIGER.bgOled,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: GEIGER.borderOled,
    padding: 18,
    gap: 14,
  },
  watchdogTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  watchdogStatusRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  watchdogStatusText: {
    flex: 1,
    color: GEIGER.inkOledPrimary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.9,
  },
  utcClock: {
    flexShrink: 0,
    color: GEIGER.inkOledSecondary,
    fontSize: 10,
    letterSpacing: 0.7,
  },
  watchdogDivider: {
    height: 1,
    backgroundColor: GEIGER.borderOled,
  },
  telemetryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: 8,
  },
  telemetryLabel: {
    color: GEIGER.inkOledSecondary,
    fontSize: 9,
    letterSpacing: 1.1,
  },
  alertsCount: {
    color: GEIGER.inkOledPrimary,
    fontSize: 15,
    fontWeight: '600',
    marginTop: 4,
  },
  latencyPill: {
    flexShrink: 0,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: GEIGER.bgOledElevated,
    borderWidth: 1,
    borderColor: GEIGER.borderOled,
  },
  latencyText: {
    fontSize: 10,
    fontWeight: '700',
  },
  fireAlertBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: GEIGER.accentOrange,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  fireAlertBtnPressed: {
    backgroundColor: GEIGER.accentOrangePressed,
  },
  fireAlertLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fireAlertText: {
    flexShrink: 1,
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.9,
  },
  fireAlertSub: {
    flexShrink: 0,
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 2,
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: GEIGER.inkSecondary,
  },
  syncLink: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.9,
    color: GEIGER.inkPrimary,
  },
  emptyCard: {
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: GEIGER.inkPrimary,
    letterSpacing: 1,
  },
  emptyBody: {
    fontSize: 12,
    color: GEIGER.inkSecondary,
    textAlign: 'center',
  },
  emptyActionBtn: {
    marginTop: 4,
    backgroundColor: GEIGER.bgOled,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  emptyActionText: {
    color: GEIGER.inkOledPrimary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  tokenCard: {
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  tokenHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  tokenNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
    flexWrap: 'wrap',
  },
  tokenName: {
    flexShrink: 1,
    fontSize: 17,
    fontWeight: '600',
    color: GEIGER.inkPrimary,
  },
  tokenActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  scanBtn: {
    backgroundColor: GEIGER.bgChassis,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  scanBtnText: {
    fontSize: 10,
    fontWeight: '700',
    color: GEIGER.inkPrimary,
  },
  removeBtn: {
    backgroundColor: GEIGER.bgChassis,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  removeText: {
    fontSize: 13,
    color: GEIGER.inkSecondary,
  },
  tokenPrice: {
    fontSize: 14,
    color: GEIGER.inkSecondary,
  },
  tokenDivider: {
    height: 1,
    backgroundColor: GEIGER.borderChassis,
    marginVertical: 2,
  },
  thresholdRow: {
    flexDirection: 'row',
    gap: 6,
  },
  switchPill: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderWidth: 1,
  },
  switchPillOn: {
    backgroundColor: GEIGER.bgOled,
    borderColor: GEIGER.bgOled,
  },
  switchPillOff: {
    backgroundColor: GEIGER.bgChassis,
    borderColor: GEIGER.borderChassis,
  },
  switchText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
})
