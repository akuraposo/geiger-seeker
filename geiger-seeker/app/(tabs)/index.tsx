import { Buffer } from 'buffer'
import Clipboard from '@react-native-clipboard/clipboard'
import { VersionedTransaction } from '@solana/web3.js'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { BarcodeScanningResult, CameraView, useCameraPermissions } from 'expo-camera'
import { useRouter } from 'expo-router'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import Svg, { Circle, Path } from 'react-native-svg'
import { useCluster } from '@/components/cluster/cluster-provider'
import { ClusterNetwork } from '@/components/cluster/cluster-network'
import { CoinGeckoFooter } from '@/components/geiger/CoinGeckoFooter'
import { GeigerSignalMark, INSTRUMENT_MAX_WIDTH, LedDot, RiskBadge } from '@/components/geiger/HardwarePrimitives'
import { Sparkline } from '@/components/geiger/Sparkline'
import {
  FIAT_ORDER,
  formatAgeHours,
  formatCompactUsd,
  formatDeltaPct,
  formatFiatValue,
  formatPrice,
  GEIGER,
  getRiskColor,
  KNOWN_MINTS,
  TABULAR_NUMS,
  truncateMint,
} from '@/constants/geiger-theme'
import {
  fetchJupiterSwapTx,
  fetchPoolOhlcv,
  fetchPoolTrades,
  fetchRadarPools,
  fetchSeekerWallet,
  fetchSwapQuote,
  fetchTokenAudit,
  OhlcvCandle,
  PoolTrade,
  RadarPoolItem,
  SwapQuoteResponse,
  TokenAuditResponse,
} from '@/src/geiger-api'
import { playGeigerAudio, syncHomeScreenWidget } from '@/src/geiger-native'
import { useGeigerStore } from '@/src/geiger-store'
import { triggerHoldTick, triggerKeycapClick, triggerRadiationHaptic, triggerStampConfirm } from '@/src/haptics'
import { buildAuditMemoTransaction, buildSolanaPayTransaction } from '@/src/solana-actions'

const DEMO_SOLANA_PAY_URI =
  'solana:vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg?amount=0.01&label=GEIGER%20Field%20Demo&memo=GEIGER-PAY'

function safeCopyText(text: string): void {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {
      try {
        Clipboard.setString(text)
      } catch {
        // Ignore clipboard write failure on restricted web context
      }
    })
    return
  }
  try {
    Clipboard.setString(text)
  } catch {
    // Ignore clipboard write failure
  }
}

export default function ReticleScreen() {
  const router = useRouter()
  const { account, connect, connection, signAndSendTransaction } = useMobileWallet()
  const { selectedCluster, clusters, setSelectedCluster } = useCluster()
  const {
    activeMint,
    setActiveMint,
    activePayRequest,
    setActivePayRequest,
    applyScanPayload,
    fiat,
    setFiat,
    fiatRate,
    fx,
    proxyUrl,
    isTokenArmed,
    armToken,
    disarmToken,
    addReceipt,
    audioEnabled,
    showToast,
  } = useGeigerStore()

  const [audit, setAudit] = useState<TokenAuditResponse | null>(null)
  const [candles, setCandles] = useState<OhlcvCandle[]>([])
  const [trades, setTrades] = useState<PoolTrade[]>([])
  const [swapQuote, setSwapQuote] = useState<SwapQuoteResponse | null>(null)
  const [hazardSwapArmed, setHazardSwapArmed] = useState(false)
  const [swapModalOpen, setSwapModalOpen] = useState(false)
  const [swapSolAmount, setSwapSolAmount] = useState<number>(0.1)
  const [swapSlippageBps, setSwapSlippageBps] = useState<number>(100)
  const [modalQuote, setModalQuote] = useState<SwapQuoteResponse | null>(null)
  const [quoteLoading, setQuoteLoading] = useState(false)
  const [swapping, setSwapping] = useState(false)
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [detailTab, setDetailTab] = useState<'factors' | 'trades'>('factors')
  const auditRequestIdRef = useRef<number>(0)

  // Camera lens HUD
  const [cameraPermission, requestCameraPermission] = useCameraPermissions()
  const [cameraOpen, setCameraOpen] = useState(false)
  const lastScannedRef = useRef<number>(0)

  // Lens Targets drawer
  const [targetsOpen, setTargetsOpen] = useState(false)
  const [manualInput, setManualInput] = useState('')
  const [highRiskTarget, setHighRiskTarget] = useState<RadarPoolItem | null>(null)

  // SGT status in header (keyed by address so no synchronous setState needed when disconnected)
  const [sgtState, setSgtState] = useState<{ address: string; verified: boolean } | null>(null)
  const accountAddress = account?.publicKey?.toBase58() ?? null
  const sgtVerified = accountAddress && sgtState?.address === accountAddress ? sgtState.verified : null

  // Hold-to-stamp state
  const [holdProgress, setHoldProgress] = useState(0)
  const [signing, setSigning] = useState(false)
  const holdIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const holdStartedRef = useRef<number>(0)
  const holdCompletedRef = useRef<boolean>(false)

  const clusterSlug = selectedCluster.network === ClusterNetwork.Mainnet ? 'mainnet-beta' : 'devnet'
  const armed = isTokenArmed(activeMint)

  // Fetch token audit + OHLCV + trades (callable from Retry button)
  const runAudit = useCallback(
    async (mintToAudit: string, fireHaptics = true) => {
      const reqId = ++auditRequestIdRef.current
      setLoading(true)
      setErrorMsg(null)
      setAudit((prev) => (prev?.token.mint === mintToAudit ? prev : null))
      try {
        const res = await fetchTokenAudit(proxyUrl, mintToAudit)
        if (auditRequestIdRef.current !== reqId) return
        setAudit(res)
        if (fireHaptics) {
          triggerRadiationHaptic(res.radiation.level)
          playGeigerAudio(res.radiation.level, audioEnabled)
        }
        syncHomeScreenWidget({
          mint: res.token.mint,
          symbol: res.token.symbol,
          score: res.radiation.score,
          level: res.radiation.level,
          priceText: formatPrice(res.token.priceUsd, fiat, fiatRate),
          skrPriceText: formatPrice(fx?.prices.SKR.usd, fiat, fiatRate),
        })
        if (res.topPool?.address) {
          const [ohlcvRes, tradesRes] = await Promise.allSettled([
            fetchPoolOhlcv(proxyUrl, res.topPool.address),
            fetchPoolTrades(proxyUrl, res.topPool.address),
          ])
          if (auditRequestIdRef.current !== reqId) return
          if (ohlcvRes.status === 'fulfilled') setCandles(ohlcvRes.value.candles)
          else setCandles([])
          if (tradesRes.status === 'fulfilled') setTrades(tradesRes.value.trades)
          else setTrades([])
        } else {
          setCandles([])
          setTrades([])
        }
      } catch (err) {
        if (auditRequestIdRef.current === reqId) {
          setAudit(null)
          setCandles([])
          setTrades([])
          setErrorMsg(err instanceof Error ? err.message : 'Unable to audit token via proxy')
        }
      } finally {
        if (auditRequestIdRef.current === reqId) setLoading(false)
      }
    },
    [proxyUrl],
  )

  useEffect(() => {
    const reqId = ++auditRequestIdRef.current
    ;(async () => {
      await Promise.resolve()
      if (auditRequestIdRef.current !== reqId) return
      setAudit(null)
      setCandles([])
      setTrades([])
      setLoading(true)
      setErrorMsg(null)
      try {
        const res = await fetchTokenAudit(proxyUrl, activeMint)
        if (auditRequestIdRef.current !== reqId) return
        setAudit(res)
        triggerRadiationHaptic(res.radiation.level)
        playGeigerAudio(res.radiation.level, audioEnabled)
        syncHomeScreenWidget({
          mint: res.token.mint,
          symbol: res.token.symbol,
          score: res.radiation.score,
          level: res.radiation.level,
          priceText: formatPrice(res.token.priceUsd, fiat, fiatRate),
          skrPriceText: formatPrice(fx?.prices.SKR.usd, fiat, fiatRate),
        })
        if (activeMint !== KNOWN_MINTS.SOL) {
          fetchSwapQuote(proxyUrl, KNOWN_MINTS.SOL, activeMint, '100000000')
            .then((q) => {
              if (auditRequestIdRef.current === reqId) setSwapQuote(q)
            })
            .catch(() => {
              if (auditRequestIdRef.current === reqId) setSwapQuote(null)
            })
        } else {
          setSwapQuote(null)
        }
        if (res.topPool?.address) {
          const [ohlcvRes, tradesRes] = await Promise.allSettled([
            fetchPoolOhlcv(proxyUrl, res.topPool.address),
            fetchPoolTrades(proxyUrl, res.topPool.address),
          ])
          if (auditRequestIdRef.current !== reqId) return
          if (ohlcvRes.status === 'fulfilled') setCandles(ohlcvRes.value.candles)
          else setCandles([])
          if (tradesRes.status === 'fulfilled') setTrades(tradesRes.value.trades)
          else setTrades([])
        } else {
          setCandles([])
          setTrades([])
        }
      } catch (err) {
        if (auditRequestIdRef.current === reqId) {
          setAudit(null)
          setCandles([])
          setTrades([])
          setErrorMsg(err instanceof Error ? err.message : 'Unable to audit token via proxy')
        }
      } finally {
        if (auditRequestIdRef.current === reqId) setLoading(false)
      }
    })()
    return () => {
      auditRequestIdRef.current += 1
    }
  }, [activeMint, proxyUrl])

  // Check SGT status when wallet connects
  useEffect(() => {
    if (!accountAddress) return
    let active = true
    fetchSeekerWallet(proxyUrl, accountAddress, clusterSlug)
      .then((res) => {
        if (active) setSgtState({ address: accountAddress, verified: res.sgtVerified })
      })
      .catch(() => {
        if (active) setSgtState({ address: accountAddress, verified: false })
      })
    return () => {
      active = false
    }
  }, [accountAddress, proxyUrl, clusterSlug])

  // Fetch live high-risk new pool when Lens Targets drawer opens
  useEffect(() => {
    if (!targetsOpen) return
    let active = true
    fetchRadarPools(proxyUrl, 'new')
      .then((res) => {
        if (!active || !res.pools.length) return
        const sorted = [...res.pools].sort((a, b) => b.score - a.score)
        setHighRiskTarget(sorted[0] ?? null)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [targetsOpen, proxyUrl])

  const handleToggleCluster = () => {
    triggerKeycapClick()
    const next = clusters.find((c) => c.id !== selectedCluster.id) ?? clusters[0]
    if (next) setSelectedCluster(next)
  }

  const handleCycleFiat = () => {
    triggerKeycapClick()
    const idx = FIAT_ORDER.indexOf(fiat)
    setFiat(FIAT_ORDER[(idx + 1) % FIAT_ORDER.length])
  }

  const handleToggleCamera = async () => {
    triggerKeycapClick()
    if (Platform.OS === 'web') {
      showToast('WEB PREVIEW LENS', 'Live QR camera runs on native Android. Opening Lens Targets.', 'info')
      setTargetsOpen(true)
      return
    }
    if (cameraOpen) {
      setCameraOpen(false)
      return
    }
    if (!cameraPermission?.granted) {
      const perm = await requestCameraPermission()
      if (!perm.granted) {
        showToast('CAMERA PERMISSION DENIED', 'Use Lens Targets or Paste to audit any mint.', 'caution')
        return
      }
    }
    setCameraOpen(true)
  }

  const handleBarcodeScanned = (result: BarcodeScanningResult) => {
    const now = Date.now()
    if (now - lastScannedRef.current < 1600) return
    const parsed = applyScanPayload(result.data)
    if (parsed.ok) {
      lastScannedRef.current = now
      setCameraOpen(false)
      triggerKeycapClick()
      showToast('QR TARGET LOCKED', parsed.label, 'clean')
    }
  }

  const handlePasteClipboard = async () => {
    triggerKeycapClick()
    try {
      let clipText = ''
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
        clipText = await navigator.clipboard.readText()
      } else {
        clipText = await Clipboard.getString()
      }
      if (!clipText.trim()) {
        showToast('CLIPBOARD EMPTY', 'Copy a Solana mint or solana: URI first.', 'info')
        return
      }
      const res = applyScanPayload(clipText)
      if (!res.ok) {
        showToast('INVALID PAYLOAD', res.label, 'caution')
      } else {
        showToast('TARGET LOCKED', res.label, 'clean')
      }
    } catch {
      showToast('CLIPBOARD UNAVAILABLE', 'Paste manually inside Lens Targets.', 'info')
      setTargetsOpen(true)
    }
  }

  const handleCopyMint = () => {
    triggerKeycapClick()
    safeCopyText(activeMint)
    showToast('MINT COPIED', truncateMint(activeMint, 6, 6), 'info')
  }

  const handleToggleArm = () => {
    triggerKeycapClick()
    if (armed) {
      disarmToken(activeMint)
      showToast('SENTINEL DISARMED', `${audit?.token.symbol ?? truncateMint(activeMint)} removed from watchdog`, 'info')
      return
    }
    armToken({
      mint: activeMint,
      symbol: audit?.token.symbol ?? 'TOKEN',
      pairName: audit?.topPool?.name ?? `${audit?.token.symbol ?? 'TOKEN'}/SOL`,
      lastPriceUsd: audit?.token.priceUsd ?? 0,
      lastLiquidityUsd: audit?.topPool?.reserveUsd ?? 0,
      lastScore: audit?.radiation.score ?? 50,
      lastLevel: audit?.radiation.level ?? 'CAUTION',
    })
    showToast('SENTINEL ARMED', `Monitoring ${audit?.token.symbol ?? 'token'} thresholds`, 'clean')
  }

  const handleShareFieldCard = async () => {
    triggerKeycapClick()
    const sym = audit?.token.symbol ?? truncateMint(activeMint)
    const score = audit?.radiation.score ?? 0
    const level = audit?.radiation.level ?? 'UNKNOWN'
    const liq = formatCompactUsd(audit?.topPool?.reserveUsd)
    const mintAuth = audit?.rpcAudit.mintAuthorityActive === false ? 'Revoked' : 'Active/Unknown'
    const freezeAuth = audit?.rpcAudit.freezeAuthorityActive === false ? 'Revoked' : 'Active/Unknown'
    const msg = [
      `GEIGER FIELD AUDIT · ${sym}`,
      `Radiation Score: ${score}/100 (${level})`,
      `Liquidity: ${liq} | Pool Age: ${formatAgeHours(audit?.topPool?.ageHours)}`,
      `Authorities: Mint ${mintAuth} · Freeze ${freezeAuth}`,
      `Mint: ${activeMint}`,
      `Data powered by CoinGecko API (https://www.coingecko.com)`,
    ].join('\n')

    try {
      await Share.share({ message: msg, title: `GEIGER Audit: ${sym}` })
    } catch {
      safeCopyText(msg)
      showToast('FIELD CARD COPIED', 'Copied formatted audit card to clipboard.', 'info')
    }
  }

  // Real MWA Hold-to-Stamp Audit Attestation OR Audited Solana Pay
  const executeMwaStamp = useCallback(async () => {
    if (signing) return
    setSigning(true)
    try {
      if (Platform.OS === 'web') {
        showToast(
          'MWA REQUIRES ANDROID',
          'Open the GEIGER APK on Solana Seeker or Android Emulator + Fake Wallet to sign via MWA.',
          'caution',
        )
        return
      }

      const matchedAudit = audit?.token.mint === activeMint ? audit : null
      if (!matchedAudit) {
        showToast(
          'AUDIT REQUIRED',
          activePayRequest
            ? 'Wait for live token radiation audit to finish before signing Solana Pay.'
            : 'Wait for live token telemetry before stamping on-chain.',
          'caution',
        )
        return
      }

      let signerPubkey = account?.publicKey
      if (!signerPubkey) {
        const connected = await connect()
        signerPubkey = connected.publicKey
      }

      const score = matchedAudit.radiation.score
      const level = matchedAudit.radiation.level
      const symbol = matchedAudit.token.symbol || truncateMint(activeMint, 3, 3)

      if (activePayRequest) {
        const { transaction, memoPayload, latestBlockhash, minContextSlot } = await buildSolanaPayTransaction({
          payer: signerPubkey,
          connection,
          payload: activePayRequest,
          riskScore: score,
        })
        const signature = await signAndSendTransaction(transaction, minContextSlot)
        // Persist receipt immediately once broadcast so RPC confirm timeouts never drop the signature
        addReceipt({
          kind: 'pay',
          symbol,
          mint: activeMint,
          score,
          level,
          signature,
          cluster: clusterSlug,
          timestamp: new Date().toISOString(),
          memoPayload,
          amountSol: activePayRequest.amount,
          recipient: activePayRequest.recipient,
        })
        setActivePayRequest(null)
        try {
          await connection.confirmTransaction({ signature, ...latestBlockhash }, 'confirmed')
          showToast('AUDITED PAY CONFIRMED', `Tx ${truncateMint(signature, 6, 6)} logged in Vault`, 'clean')
        } catch {
          showToast(
            'AUDITED PAY BROADCAST',
            `Tx ${truncateMint(signature, 6, 6)} saved in Vault (confirming)`,
            'caution',
          )
        }
      } else {
        const { transaction, memoPayload, latestBlockhash, minContextSlot } = await buildAuditMemoTransaction({
          payer: signerPubkey,
          connection,
          mint: activeMint,
          score,
          liquidityUsd: matchedAudit?.topPool?.reserveUsd ?? 0,
        })
        const signature = await signAndSendTransaction(transaction, minContextSlot)
        addReceipt({
          kind: 'memo',
          symbol,
          mint: activeMint,
          score,
          level,
          signature,
          cluster: clusterSlug,
          timestamp: new Date().toISOString(),
          memoPayload,
        })
        try {
          await connection.confirmTransaction({ signature, ...latestBlockhash }, 'confirmed')
          showToast('ON-CHAIN AUDIT STAMPED', `SPL Memo ${truncateMint(signature, 6, 6)} logged in Vault`, 'clean')
        } catch {
          showToast(
            'AUDIT STAMP BROADCAST',
            `SPL Memo ${truncateMint(signature, 6, 6)} saved in Vault (confirming)`,
            'caution',
          )
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'MWA signing canceled or failed'
      showToast('MWA SIGNING HALTED', msg, 'hazard')
    } finally {
      setSigning(false)
      setHoldProgress(0)
    }
  }, [
    signing,
    account,
    connect,
    audit,
    activeMint,
    activePayRequest,
    connection,
    signAndSendTransaction,
    addReceipt,
    clusterSlug,
    setActivePayRequest,
    showToast,
  ])

  const clearHoldTimer = useCallback(() => {
    if (holdIntervalRef.current) {
      clearInterval(holdIntervalRef.current)
      holdIntervalRef.current = null
    }
  }, [])

  useEffect(() => clearHoldTimer, [clearHoldTimer])

  const handleHoldIn = () => {
    if (signing) return
    clearHoldTimer()
    holdCompletedRef.current = false
    holdStartedRef.current = Date.now()
    let lastTick = 0
    triggerHoldTick(1)

    holdIntervalRef.current = setInterval(() => {
      const elapsed = Date.now() - holdStartedRef.current
      const pct = Math.min(1, elapsed / 850)
      setHoldProgress(pct)

      const tickStep = Math.floor(pct * 3) + 1
      if (tickStep > lastTick && pct < 1) {
        lastTick = tickStep
        triggerHoldTick(tickStep)
      }

      if (pct >= 1) {
        clearHoldTimer()
        holdCompletedRef.current = true
        triggerStampConfirm()
        executeMwaStamp()
      }
    }, 35)
  }

  const handleHoldOut = () => {
    clearHoldTimer()
    if (!holdCompletedRef.current && !signing) {
      setHoldProgress(0)
      showToast('HOLD TO STAMP', 'Press and hold 0.8s to authorize MWA transaction.', 'info')
    }
  }

  const sparklineValues = useMemo(() => candles.map((c) => c.close), [candles])

  const buys1h = audit?.topPool?.buys1h ?? 0
  const sells1h = audit?.topPool?.sells1h ?? 0
  const total1h = buys1h + sells1h
  const buyPct =
    total1h > 0
      ? Math.round((buys1h / total1h) * 100)
      : audit?.topPool?.sellPressurePct !== undefined
        ? Math.max(0, Math.min(100, 100 - audit.topPool.sellPressurePct))
        : 50
  const sellPct = 100 - buyPct

  const score = audit?.radiation.score ?? 0
  const level = audit?.radiation.level ?? 'CLEAN'
  const levelColor = getRiskColor(level)
  const delta24h = audit?.token.priceChange24h ?? 0
  const pairTitle = audit?.topPool?.name || `${audit?.token.symbol ?? 'SOLANA'} / SOL`

  const mintSafe = audit?.rpcAudit.mintAuthorityActive === false
  const freezeSafe = audit?.rpcAudit.freezeAuthorityActive === false
  const token2022Unknown = !audit || audit.rpcAudit.tokenProgram === 'unknown'
  const token2022Safe =
    !token2022Unknown && !audit.rpcAudit.permanentDelegateActive && (audit.rpcAudit.transferFeeBps ?? 0) === 0

  const payUnitUsd = activePayRequest
    ? activePayRequest.splToken
      ? (audit?.token.priceUsd ?? 0)
      : fx?.prices.SOL.usd || audit?.token.priceUsd || 0
    : 0
  const payFiatEstimate =
    activePayRequest && payUnitUsd > 0 ? formatFiatValue(activePayRequest.amount * payUnitUsd, fiat, fiatRate) : null

  // Live Jupiter Quote refresh when In-App Swap modal is open
  useEffect(() => {
    if (!swapModalOpen || activeMint === KNOWN_MINTS.SOL) return
    let active = true
    ;(async () => {
      await Promise.resolve()
      if (!active) return
      setQuoteLoading(true)
      const lamportsStr = String(Math.max(1, Math.round(swapSolAmount * 1_000_000_000)))
      try {
        const q = await fetchSwapQuote(proxyUrl, KNOWN_MINTS.SOL, activeMint, lamportsStr, swapSlippageBps)
        if (active) setModalQuote(q)
      } catch {
        if (active) setModalQuote(null)
      } finally {
        if (active) setQuoteLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [swapModalOpen, activeMint, swapSolAmount, swapSlippageBps, proxyUrl])

  const executeJupiterSwapMwa = useCallback(async () => {
    if (swapping) return
    triggerKeycapClick()
    if (Platform.OS === 'web') {
      showToast(
        'MWA REQUIRES ANDROID',
        'Open GEIGER APK on Solana Seeker or Android Emulator to sign swaps.',
        'caution',
      )
      return
    }
    if (clusterSlug !== 'mainnet-beta') {
      showToast('MAINNET REQUIRED', 'Jupiter swaps execute on Mainnet-Beta. Tap SWITCH TO MAINNET below.', 'caution')
      return
    }
    if (!modalQuote?.quoteResponse) {
      showToast('QUOTE UNAVAILABLE', 'Wait for live Jupiter route quote before signing.', 'caution')
      return
    }
    setSwapping(true)
    try {
      let signerPubkey = account?.publicKey
      if (!signerPubkey) {
        const connected = await connect()
        signerPubkey = connected.publicKey
      }
      const swapTxData = await fetchJupiterSwapTx(proxyUrl, signerPubkey.toBase58(), modalQuote.quoteResponse)
      const vtx = VersionedTransaction.deserialize(new Uint8Array(Buffer.from(swapTxData.swapTransaction, 'base64')))
      const minContextSlot = await connection.getSlot().catch(() => 0)
      const signature = await signAndSendTransaction(vtx, minContextSlot)
      triggerStampConfirm()
      playGeigerAudio('CLEAN', audioEnabled)
      const sym = audit?.token.symbol || truncateMint(activeMint, 3, 3)
      addReceipt({
        kind: 'pay',
        symbol: `SWAP ${sym}`,
        mint: activeMint,
        score: audit?.radiation.score ?? 0,
        level: audit?.radiation.level ?? 'CAUTION',
        signature,
        cluster: 'mainnet-beta',
        timestamp: new Date().toISOString(),
        memoPayload: `GEIGER|JUP-SWAP:${swapSolAmount}SOL->${sym}|RISK:${Math.round(audit?.radiation.score ?? 0)}`,
        amountSol: swapSolAmount,
      })
      setSwapModalOpen(false)
      showToast('JUPITER SWAP BROADCAST', `Tx ${truncateMint(signature, 6, 6)} logged in Vault`, 'clean')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Jupiter MWA swap canceled'
      showToast('SWAP HALTED', msg, 'hazard')
    } finally {
      setSwapping(false)
    }
  }, [
    swapping,
    clusterSlug,
    modalQuote,
    account,
    connect,
    proxyUrl,
    connection,
    signAndSendTransaction,
    audioEnabled,
    audit,
    activeMint,
    addReceipt,
    swapSolAmount,
    showToast,
  ])

  const handleOpenInAppSwap = () => {
    triggerKeycapClick()
    if (level === 'HAZARD' && !hazardSwapArmed) {
      setHazardSwapArmed(true)
      triggerRadiationHaptic('HAZARD')
      playGeigerAudio('HAZARD', audioEnabled)
      showToast(
        'RADIATION SHIELD WARNING',
        `Score ${score}/100 HAZARD. Tap OVERRIDE SWAP again only if you accept rug/liquidity risk.`,
        'hazard',
      )
      return
    }
    setHazardSwapArmed(false)
    setModalQuote(swapQuote)
    setSwapModalOpen(true)
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Top Hardware Header */}
      <View style={styles.topBarOuter}>
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <GeigerSignalMark size={18} />
            <Text style={[TABULAR_NUMS, styles.wordmark]} numberOfLines={1}>
              GEIGER 01
            </Text>
          </View>
          <View style={styles.topPills}>
            <Pressable
              onPress={() => {
                triggerKeycapClick()
                router.navigate('/(tabs)/vault')
              }}
              style={styles.statusPill}
            >
              <LedDot color={sgtVerified ? GEIGER.ledClean : account ? GEIGER.ledCaution : GEIGER.inkMuted} size={6} />
              <Text style={[TABULAR_NUMS, styles.pillText]} numberOfLines={1}>
                {sgtVerified ? 'SGT OK' : account ? 'MWA' : 'VAULT'}
              </Text>
            </Pressable>
            <Pressable onPress={handleToggleCluster} style={styles.clusterPill}>
              <Text style={[TABULAR_NUMS, styles.pillText]} numberOfLines={1}>
                {selectedCluster.name.toUpperCase()}
              </Text>
            </Pressable>
            <Pressable onPress={handleCycleFiat} style={styles.fiatPill}>
              <Text style={[TABULAR_NUMS, styles.pillText]} numberOfLines={1}>
                {fiat}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Recessed Carbon OLED Reticle HUD */}
        <View style={styles.oledPanel}>
          {/* Live Camera overlay when enabled on native */}
          {cameraOpen && Platform.OS !== 'web' ? (
            <View style={styles.cameraOverlay}>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={handleBarcodeScanned}
              />
              <View style={styles.cameraScrim}>
                <View style={styles.cameraTopRow}>
                  <View style={styles.cameraTag}>
                    <LedDot color={GEIGER.accentOrange} size={6} />
                    <Text style={[TABULAR_NUMS, styles.cameraTagText]}>LIVE QR RETICLE</Text>
                  </View>
                  <Pressable onPress={() => setCameraOpen(false)} style={styles.oledBtn}>
                    <Text style={[TABULAR_NUMS, styles.oledBtnText]}>CLOSE LENS</Text>
                  </Pressable>
                </View>
                <View style={styles.reticleBox} />
                <Text style={[TABULAR_NUMS, styles.cameraHint]}>POINT AT SOLANA MINT OR SOLANA PAY QR</Text>
              </View>
            </View>
          ) : null}

          {/* Corner reticle ticks */}
          <View style={[styles.tick, styles.tickTL]} />
          <View style={[styles.tick, styles.tickTR]} />
          <View style={[styles.tick, styles.tickBL]} />
          <View style={[styles.tick, styles.tickBR]} />

          {/* Top OLED controls */}
          <View style={styles.oledTopRow}>
            <Pressable
              onPress={() => {
                triggerKeycapClick()
                setTargetsOpen(true)
              }}
              style={({ pressed }) => [styles.oledBtn, styles.oledTargetBtn, pressed && styles.oledBtnPressed]}
            >
              <Svg width={12} height={12} viewBox="0 0 24 24" fill="none">
                <Circle cx={12} cy={12} r={6} stroke={GEIGER.accentOrange} strokeWidth={2} />
                <Path
                  d="M12 2v4M12 18v4M2 12h4M18 12h4"
                  stroke={GEIGER.accentOrange}
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              </Svg>
              <Text style={[TABULAR_NUMS, styles.oledBtnText]} numberOfLines={1}>
                LENS TARGETS
              </Text>
            </Pressable>
            <View style={styles.oledRightBtns}>
              <Pressable
                onPress={handleToggleCamera}
                style={({ pressed }) => [styles.oledBtn, pressed && styles.oledBtnPressed]}
              >
                <Text style={[TABULAR_NUMS, styles.oledBtnText]} numberOfLines={1}>
                  CAM
                </Text>
              </Pressable>
              <Pressable
                onPress={handlePasteClipboard}
                style={({ pressed }) => [styles.oledBtn, pressed && styles.oledBtnPressed]}
              >
                <Text style={[TABULAR_NUMS, styles.oledBtnText]} numberOfLines={1}>
                  PASTE
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Solana Pay Interceptor Strip */}
          {activePayRequest ? (
            <View style={styles.payStrip}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[TABULAR_NUMS, styles.payStripLabel]} numberOfLines={1}>
                  SOLANA PAY INTERCEPTED{payFiatEstimate ? ` · ≈ ${payFiatEstimate} ${fiat}` : ''}
                </Text>
                <Text style={[TABULAR_NUMS, styles.payStripValue]} numberOfLines={1}>
                  {activePayRequest.amount} {activePayRequest.splToken ? audit?.token.symbol || 'SPL' : 'SOL'} →{' '}
                  {truncateMint(activePayRequest.recipient, 4, 4)}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  triggerKeycapClick()
                  setActivePayRequest(null)
                }}
                style={styles.payClearBtn}
              >
                <Text style={[TABULAR_NUMS, styles.payClearText]}>CLEAR</Text>
              </Pressable>
            </View>
          ) : null}

          {/* Telemetry Status & Token Pair */}
          <View style={styles.oledMetaRow}>
            <View style={styles.lockedRow}>
              <LedDot color={errorMsg ? GEIGER.ledHazard : loading ? GEIGER.ledCaution : levelColor} size={7} />
              <Text style={[TABULAR_NUMS, styles.lockedText]} numberOfLines={1} ellipsizeMode="tail">
                {loading
                  ? 'SCANNING · COINGECKO + RPC'
                  : errorMsg
                    ? 'PROXY OFFLINE'
                    : `LOCKED · ${audit?.topPool?.dex?.toUpperCase() || 'SOLANA'}`}
              </Text>
            </View>
            {audit ? (
              <Pressable onPress={() => triggerRadiationHaptic(level)} style={{ flexShrink: 0 }}>
                <Text style={[TABULAR_NUMS, styles.replayPulse]}>PULSE ↻</Text>
              </Pressable>
            ) : null}
          </View>

          <Text style={styles.pairTitle} numberOfLines={1}>
            {pairTitle}
          </Text>

          {/* Hero Radiation Score + Sparkline */}
          <View style={styles.heroRow}>
            <View style={styles.scoreBlock}>
              {loading && !audit ? (
                <ActivityIndicator color={GEIGER.accentOrange} style={{ marginVertical: 14 }} />
              ) : (
                <View style={styles.scoreNumRow}>
                  <Text style={[TABULAR_NUMS, styles.heroScore]}>{String(Math.round(score)).padStart(2, '0')}</Text>
                  <Text style={[TABULAR_NUMS, styles.scoreScale]}>/100</Text>
                </View>
              )}
              <View style={[styles.oledRiskPill, { borderColor: levelColor }]}>
                <LedDot color={levelColor} size={6} />
                <Text style={[TABULAR_NUMS, styles.oledRiskText, { color: levelColor }]} numberOfLines={1}>
                  {level}
                </Text>
              </View>
            </View>

            <View style={styles.sparkBlock}>
              <Text
                style={[TABULAR_NUMS, styles.deltaText, { color: delta24h >= 0 ? GEIGER.ledClean : GEIGER.ledHazard }]}
                numberOfLines={1}
              >
                {formatDeltaPct(delta24h)} 24H
              </Text>
              <Sparkline
                values={sparklineValues}
                width={108}
                height={38}
                strokeColor={delta24h >= 0 ? GEIGER.ledClean : GEIGER.ledHazard}
              />
            </View>
          </View>

          {/* OLED Bottom Price & Mint Bar */}
          <View style={styles.oledFooter}>
            <Text style={[TABULAR_NUMS, styles.oledFooterPrice]} numberOfLines={1}>
              PRICE {formatPrice(audit?.token.priceUsd, fiat, fiatRate)}
            </Text>
            <Pressable onPress={handleCopyMint} style={{ flexShrink: 0 }}>
              <Text style={[TABULAR_NUMS, styles.oledFooterText]} numberOfLines={1}>
                MINT {truncateMint(activeMint, 4, 4)}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Resilient Offline / Error Strip */}
        {errorMsg ? (
          <View style={styles.errorCard}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[TABULAR_NUMS, styles.errorTitle]}>PROXY CONNECTION REQUIRED</Text>
              <Text style={styles.errorBody}>{errorMsg}</Text>
            </View>
            <Pressable onPress={() => runAudit(activeMint, false)} style={styles.retryBtn}>
              <Text style={[TABULAR_NUMS, styles.retryText]}>RETRY</Text>
            </Pressable>
          </View>
        ) : null}

        {/* 2×2 Tactile Telemetry Keycap Matrix */}
        <View style={styles.matrixGrid}>
          <View style={styles.matrixRow}>
            <View style={styles.keycapCard}>
              <Text style={[TABULAR_NUMS, styles.microLabel]} numberOfLines={1}>
                LIQUIDITY
              </Text>
              <Text
                style={[TABULAR_NUMS, styles.metricValue]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {formatCompactUsd(audit?.topPool?.reserveUsd)}
              </Text>
            </View>
            <View style={styles.keycapCard}>
              <Text style={[TABULAR_NUMS, styles.microLabel]} numberOfLines={1}>
                POOL AGE
              </Text>
              <Text
                style={[TABULAR_NUMS, styles.metricValue]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {formatAgeHours(audit?.topPool?.ageHours)}
              </Text>
            </View>
          </View>

          <View style={styles.matrixRow}>
            <View style={styles.keycapCard}>
              <Text style={[TABULAR_NUMS, styles.microLabel]} numberOfLines={1}>
                1H BUY/SELL
              </Text>
              <Text
                style={[TABULAR_NUMS, styles.metricValue]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {buyPct}% / {sellPct}%
              </Text>
              <View style={styles.bsTrack}>
                <View style={[styles.bsBuy, { flex: Math.max(4, buyPct) }]} />
                <View style={[styles.bsSell, { flex: Math.max(4, sellPct) }]} />
              </View>
            </View>
            <View style={styles.keycapCard}>
              <Text style={[TABULAR_NUMS, styles.microLabel]} numberOfLines={1}>
                TOP-10 HOLDERS
              </Text>
              <Text
                style={[TABULAR_NUMS, styles.metricValue]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {audit?.rpcAudit.top10HolderPct != null ? `${audit.rpcAudit.top10HolderPct.toFixed(1)}%` : 'N/A'}
              </Text>
            </View>
          </View>
        </View>

        {/* Authority Strip */}
        <View style={styles.authorityStrip}>
          <AuthorityCell
            label="MINT"
            status={audit?.rpcAudit.mintAuthorityActive === null ? 'UNKNOWN' : mintSafe ? 'REVOKED' : 'ACTIVE'}
            ok={mintSafe}
            unknown={audit?.rpcAudit.mintAuthorityActive === null}
          />
          <AuthorityCell
            label="FREEZE"
            status={audit?.rpcAudit.freezeAuthorityActive === null ? 'UNKNOWN' : freezeSafe ? 'REVOKED' : 'ACTIVE'}
            ok={freezeSafe}
            unknown={audit?.rpcAudit.freezeAuthorityActive === null}
          />
          <AuthorityCell
            label="TOKEN-2022"
            status={token2022Unknown ? 'UNKNOWN' : token2022Safe ? 'SAFE' : 'FLAGGED'}
            ok={token2022Safe}
            unknown={token2022Unknown}
          />
        </View>

        {/* Risk Breakdown & Recent Pool Trades Card */}
        <View style={styles.forensicCard}>
          <View style={styles.forensicTabs}>
            <Pressable
              onPress={() => {
                triggerKeycapClick()
                setDetailTab('factors')
              }}
              style={[styles.forensicTab, detailTab === 'factors' && styles.forensicTabActive]}
            >
              <Text
                style={[TABULAR_NUMS, styles.forensicTabText, detailTab === 'factors' && styles.forensicTabTextActive]}
                numberOfLines={1}
              >
                RISK FACTORS ({audit?.radiation.factors.length ?? 0})
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                triggerKeycapClick()
                setDetailTab('trades')
              }}
              style={[styles.forensicTab, detailTab === 'trades' && styles.forensicTabActive]}
            >
              <Text
                style={[TABULAR_NUMS, styles.forensicTabText, detailTab === 'trades' && styles.forensicTabTextActive]}
                numberOfLines={1}
              >
                POOL TRADES ({trades.length})
              </Text>
            </Pressable>
          </View>

          {detailTab === 'factors' ? (
            <View style={styles.forensicList}>
              {(audit?.radiation.factors ?? []).slice(0, 5).map((factor) => (
                <View key={factor.id} style={styles.factorRow}>
                  <LedDot color={getRiskColor(factor.severity)} size={6} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.factorTitle}>{factor.label}</Text>
                    <Text style={styles.factorDetail}>{factor.detail}</Text>
                  </View>
                  <Text style={[TABULAR_NUMS, styles.factorPts]}>+{factor.points}</Text>
                </View>
              ))}
              {!audit?.radiation.factors?.length ? (
                <Text style={[TABULAR_NUMS, styles.emptySub]}>AWAITING LIVE TELEMETRY...</Text>
              ) : null}
            </View>
          ) : (
            <View style={styles.forensicList}>
              {trades.slice(0, 5).map((t, i) => (
                <View key={`${t.txHash}-${i}`} style={styles.tradeRow}>
                  <LedDot color={t.kind === 'buy' ? GEIGER.ledClean : GEIGER.ledHazard} size={6} />
                  <Text
                    style={[
                      TABULAR_NUMS,
                      styles.tradeKind,
                      { color: t.kind === 'buy' ? GEIGER.ledClean : GEIGER.ledHazard },
                    ]}
                    numberOfLines={1}
                  >
                    {t.kind.toUpperCase()}
                  </Text>
                  <Text style={[TABULAR_NUMS, styles.tradeVol]} numberOfLines={1}>
                    {formatCompactUsd(t.volumeUsd)}
                  </Text>
                  <Text style={[TABULAR_NUMS, styles.tradePrice]} numberOfLines={1}>
                    {formatPrice(t.priceUsd, fiat, fiatRate)}
                  </Text>
                  <Text style={[TABULAR_NUMS, styles.tradeHash]} numberOfLines={1}>
                    {truncateMint(t.txHash, 3, 3)}
                  </Text>
                </View>
              ))}
              {!trades.length ? (
                <Text style={[TABULAR_NUMS, styles.emptySub]}>NO RECENT POOL TRADES REPORTED</Text>
              ) : null}
            </View>
          )}
        </View>

        {/* Jupiter Safe Swap Card (In-App MWA VersionedTransaction) */}
        {audit && activeMint !== KNOWN_MINTS.SOL ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              backgroundColor: GEIGER.bgKeycap,
              borderWidth: 1,
              borderColor: level === 'HAZARD' ? GEIGER.ledHazard : GEIGER.borderChassis,
              borderRadius: 12,
              paddingHorizontal: 12,
              paddingVertical: 10,
              marginBottom: 10,
            }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                style={[TABULAR_NUMS, { fontSize: 10, fontWeight: '700', color: GEIGER.inkMuted }]}
                numberOfLines={1}
              >
                JUPITER SAFE ROUTE · 0.1 SOL → {audit.token.symbol}
              </Text>
              <Text
                style={[TABULAR_NUMS, { fontSize: 11, fontWeight: '700', color: GEIGER.inkPrimary, marginTop: 2 }]}
                numberOfLines={1}
              >
                {swapQuote?.priceImpactPct != null
                  ? `IMPACT ${Math.abs(swapQuote.priceImpactPct).toFixed(2)}% · ${swapQuote.routeCount} HOP${swapQuote.routeCount === 1 ? '' : 'S'}`
                  : level === 'HAZARD'
                    ? 'HIGH RADIATION SHIELD ARMED'
                    : 'LIVE JUPITER ROUTE READY'}
              </Text>
            </View>
            <Pressable
              onPress={handleOpenInAppSwap}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 8,
                backgroundColor:
                  level === 'HAZARD' ? (hazardSwapArmed ? GEIGER.ledHazard : GEIGER.bgOled) : GEIGER.inkPrimary,
              }}
            >
              <Text
                style={[
                  TABULAR_NUMS,
                  {
                    fontSize: 10,
                    fontWeight: '700',
                    color: level === 'HAZARD' && !hazardSwapArmed ? GEIGER.ledHazard : '#FFFFFF',
                  },
                ]}
              >
                {level === 'HAZARD' ? (hazardSwapArmed ? 'OVERRIDE SWAP' : 'SHIELDED ⚠') : 'SWAP (MWA)'}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Bottom Hardware Action Row (1 Safety Orange Hero Trigger) */}
        <View style={styles.actionRow}>
          <Pressable
            onPress={handleToggleArm}
            accessibilityLabel={armed ? 'Disarm Sentinel' : 'Arm Sentinel'}
            style={({ pressed }) => [
              styles.squareKeycap,
              armed && styles.squareKeycapArmed,
              pressed && styles.squareKeycapPressed,
            ]}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
              <Path
                d="M12 3.5L5.5 6.2v5.4c0 4.2 2.8 7.8 6.5 8.9 3.7-1.1 6.5-4.7 6.5-8.9V6.2L12 3.5Z"
                stroke={armed ? GEIGER.ledClean : GEIGER.inkPrimary}
                strokeWidth={1.8}
                strokeLinejoin="round"
              />
            </Svg>
          </Pressable>

          <Pressable
            onPressIn={handleHoldIn}
            onPressOut={handleHoldOut}
            disabled={signing || loading || (!activePayRequest && audit?.token.mint !== activeMint)}
            style={[
              styles.heroOrangeBtn,
              (loading || (!activePayRequest && audit?.token.mint !== activeMint)) && { opacity: 0.6 },
            ]}
          >
            <View style={[styles.holdFill, { width: `${Math.round(holdProgress * 100)}%` }]} />
            <View style={styles.heroOrangeInner}>
              {signing ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                  <Circle cx={12} cy={12} r={8.5} stroke="#FFFFFF" strokeWidth={1.7} strokeDasharray="3 2" />
                  <Circle cx={12} cy={12} r={3.5} fill="#FFFFFF" />
                </Svg>
              )}
              <Text
                style={[TABULAR_NUMS, styles.heroOrangeText]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                {signing ? 'SIGNING MWA...' : activePayRequest ? 'HOLD · AUDITED PAY' : 'HOLD · STAMP AUDIT'}
              </Text>
            </View>
          </Pressable>

          <Pressable
            onPress={handleShareFieldCard}
            accessibilityLabel="Share Field Card"
            style={({ pressed }) => [styles.squareKeycap, pressed && styles.squareKeycapPressed]}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
              <Path
                d="M12 4v11m0-11L8 8m4-4l4 4M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5"
                stroke={GEIGER.inkPrimary}
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </Pressable>
        </View>

        <CoinGeckoFooter url={audit?.attribution?.url} />
      </ScrollView>

      {/* LENS TARGETS MODAL DRAWER */}
      <Modal visible={targetsOpen} transparent animationType="slide" onRequestClose={() => setTargetsOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={[TABULAR_NUMS, styles.modalTitle]}>LENS TARGETS · SOLANA</Text>
              <Pressable onPress={() => setTargetsOpen(false)} style={styles.modalCloseBtn}>
                <Text style={[TABULAR_NUMS, styles.modalCloseText]}>CLOSE</Text>
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.modalBody} showsVerticalScrollIndicator={false}>
              {/* Manual Mint or Solana Pay URI input */}
              <View style={styles.manualRow}>
                <TextInput
                  value={manualInput}
                  onChangeText={setManualInput}
                  placeholder="Paste mint address or solana: URI..."
                  placeholderTextColor={GEIGER.inkMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[TABULAR_NUMS, styles.manualInput]}
                />
                <Pressable
                  onPress={() => {
                    const res = applyScanPayload(manualInput)
                    if (res.ok) {
                      setManualInput('')
                      setTargetsOpen(false)
                      triggerKeycapClick()
                    } else {
                      showToast('INVALID INPUT', res.label, 'caution')
                    }
                  }}
                  style={styles.manualGoBtn}
                >
                  <Text style={[TABULAR_NUMS, styles.manualGoText]}>LOCK</Text>
                </Pressable>
              </View>

              {/* Live CoinGecko High-Risk New Pool */}
              {highRiskTarget ? (
                <Pressable
                  onPress={() => {
                    triggerKeycapClick()
                    setActiveMint(highRiskTarget.mint)
                    setTargetsOpen(false)
                  }}
                  style={styles.targetRow}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[TABULAR_NUMS, styles.targetName]} numberOfLines={1}>
                      HIGH-RISK POOL: {highRiskTarget.symbol}
                    </Text>
                    <Text style={[TABULAR_NUMS, styles.targetSub]} numberOfLines={1}>
                      LIQ {formatCompactUsd(highRiskTarget.reserveUsd)} · AGE {formatAgeHours(highRiskTarget.ageHours)}
                    </Text>
                  </View>
                  <RiskBadge level={highRiskTarget.level} score={highRiskTarget.score} />
                </Pressable>
              ) : null}

              {/* Curated Field Presets */}
              {[
                { label: 'BONK / SOL', sub: 'LOW-RISK REFERENCE · MEME', mint: KNOWN_MINTS.BONK },
                { label: 'JUP / SOL', sub: 'LOW-RISK REFERENCE · JUPITER', mint: KNOWN_MINTS.JUP },
                { label: 'SKR / SOL', sub: 'SOLANA MOBILE ECOSYSTEM', mint: KNOWN_MINTS.SKR },
              ].map((item) => (
                <Pressable
                  key={item.mint}
                  onPress={() => {
                    triggerKeycapClick()
                    setActiveMint(item.mint)
                    setTargetsOpen(false)
                  }}
                  style={styles.targetRow}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[TABULAR_NUMS, styles.targetName]} numberOfLines={1}>
                      {item.label}
                    </Text>
                    <Text style={[TABULAR_NUMS, styles.targetSub]} numberOfLines={1}>
                      {item.sub}
                    </Text>
                  </View>
                  <Text style={[TABULAR_NUMS, styles.targetMint]}>{truncateMint(item.mint, 4, 4)}</Text>
                </Pressable>
              ))}

              {/* Sample Devnet Solana Pay QR */}
              <Pressable
                onPress={() => {
                  triggerKeycapClick()
                  applyScanPayload(DEMO_SOLANA_PAY_URI)
                  setTargetsOpen(false)
                }}
                style={[styles.targetRow, { borderColor: GEIGER.accentOrange }]}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[TABULAR_NUMS, styles.targetName, { color: GEIGER.accentOrange }]} numberOfLines={1}>
                    DEVNET SOLANA PAY QR (0.01 SOL)
                  </Text>
                  <Text style={[TABULAR_NUMS, styles.targetSub]} numberOfLines={1}>
                    DEVNET TRANSFER + ON-CHAIN MEMO
                  </Text>
                </View>
                <Text style={[TABULAR_NUMS, styles.targetMint]}>PAY ›</Text>
              </Pressable>

              <CoinGeckoFooter url={audit?.attribution?.url} />
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* In-App Jupiter MWA Swap Modal */}
      <Modal visible={swapModalOpen} transparent animationType="slide" onRequestClose={() => setSwapModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={[TABULAR_NUMS, styles.modalTitle]}>
                JUPITER MWA SWAP · SOL → {audit?.token.symbol || 'TOKEN'}
              </Text>
              <Pressable onPress={() => setSwapModalOpen(false)} style={styles.modalCloseBtn}>
                <Text style={[TABULAR_NUMS, styles.modalCloseText]}>CLOSE</Text>
              </Pressable>
            </View>

            <View
              style={{
                backgroundColor: GEIGER.bgOled,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: level === 'HAZARD' ? GEIGER.ledHazard : GEIGER.borderOled,
                padding: 14,
                marginBottom: 12,
                gap: 6,
              }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={[TABULAR_NUMS, { fontSize: 10, fontWeight: '700', color: GEIGER.inkOledSecondary }]}>
                  RADIATION PRE-CHECK
                </Text>
                <RiskBadge level={level} score={score} />
              </View>
              <Text style={[TABULAR_NUMS, { fontSize: 12, fontWeight: '700', color: GEIGER.inkOledPrimary }]}>
                {quoteLoading
                  ? 'FETCHING LIVE JUPITER ROUTE...'
                  : modalQuote?.outAmount
                    ? `${swapSolAmount} SOL → ~${formatFiatValue(swapSolAmount * (fx?.prices.SOL.usd ?? 0), fiat, fiatRate)} ${fiat} OF ${audit?.token.symbol || 'TOKEN'}`
                    : 'ROUTE UNAVAILABLE FOR THIS AMOUNT'}
              </Text>
              <Text style={[TABULAR_NUMS, { fontSize: 10, color: GEIGER.inkOledSecondary }]}>
                {modalQuote?.priceImpactPct != null
                  ? `PRICE IMPACT ${Math.abs(modalQuote.priceImpactPct).toFixed(2)}% · ${modalQuote.routeCount} HOP${modalQuote.routeCount === 1 ? '' : 'S'} · SLIPPAGE ${(swapSlippageBps / 100).toFixed(1)}%`
                  : 'Jupiter v1 Quote API · Unsigned VersionedTransaction'}
              </Text>
            </View>

            <Text
              style={[TABULAR_NUMS, { fontSize: 10, fontWeight: '700', color: GEIGER.inkSecondary, marginBottom: 6 }]}
            >
              INPUT AMOUNT (SOL)
            </Text>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
              {[0.05, 0.1, 0.25, 0.5].map((amt) => (
                <Pressable
                  key={amt}
                  onPress={() => {
                    triggerKeycapClick()
                    setSwapSolAmount(amt)
                  }}
                  style={{
                    flex: 1,
                    paddingVertical: 8,
                    borderRadius: 8,
                    alignItems: 'center',
                    borderWidth: 1,
                    borderColor: swapSolAmount === amt ? GEIGER.bgOled : GEIGER.borderChassis,
                    backgroundColor: swapSolAmount === amt ? GEIGER.bgOled : GEIGER.bgChassis,
                  }}
                >
                  <Text
                    style={[
                      TABULAR_NUMS,
                      {
                        fontSize: 11,
                        fontWeight: '700',
                        color: swapSolAmount === amt ? GEIGER.inkOledPrimary : GEIGER.inkPrimary,
                      },
                    ]}
                  >
                    {amt} SOL
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text
              style={[TABULAR_NUMS, { fontSize: 10, fontWeight: '700', color: GEIGER.inkSecondary, marginBottom: 6 }]}
            >
              MAX SLIPPAGE
            </Text>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 14 }}>
              {[50, 100, 200].map((bps) => (
                <Pressable
                  key={bps}
                  onPress={() => {
                    triggerKeycapClick()
                    setSwapSlippageBps(bps)
                  }}
                  style={{
                    flex: 1,
                    paddingVertical: 7,
                    borderRadius: 8,
                    alignItems: 'center',
                    borderWidth: 1,
                    borderColor: swapSlippageBps === bps ? GEIGER.bgOled : GEIGER.borderChassis,
                    backgroundColor: swapSlippageBps === bps ? GEIGER.bgOled : GEIGER.bgChassis,
                  }}
                >
                  <Text
                    style={[
                      TABULAR_NUMS,
                      {
                        fontSize: 10,
                        fontWeight: '700',
                        color: swapSlippageBps === bps ? GEIGER.inkOledPrimary : GEIGER.inkPrimary,
                      },
                    ]}
                  >
                    {(bps / 100).toFixed(1)}%
                  </Text>
                </Pressable>
              ))}
            </View>

            {clusterSlug === 'mainnet-beta' ? (
              <Pressable
                onPress={executeJupiterSwapMwa}
                disabled={swapping || quoteLoading || !modalQuote?.quoteResponse}
                style={{
                  backgroundColor: GEIGER.accentOrange,
                  borderRadius: 12,
                  paddingVertical: 14,
                  alignItems: 'center',
                  opacity: swapping || quoteLoading || !modalQuote?.quoteResponse ? 0.6 : 1,
                  marginBottom: 8,
                }}
              >
                {swapping ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text
                    style={[TABULAR_NUMS, { color: '#FFFFFF', fontSize: 12, fontWeight: '800', letterSpacing: 0.8 }]}
                  >
                    SIGN &amp; SWAP {swapSolAmount} SOL VIA MWA
                  </Text>
                )}
              </Pressable>
            ) : (
              <View style={{ gap: 8, marginBottom: 8 }}>
                <Text style={{ fontSize: 11, color: GEIGER.inkSecondary, textAlign: 'center' }}>
                  Live Jupiter quote loaded. On-chain swap signing requires Mainnet-Beta cluster.
                </Text>
                <Pressable
                  onPress={() => {
                    triggerKeycapClick()
                    const mainnetCluster = clusters.find((c) => c.network === ClusterNetwork.Mainnet)
                    if (mainnetCluster) {
                      setSelectedCluster(mainnetCluster)
                      showToast('SWITCHED TO MAINNET', 'Ready to sign Jupiter swap via MWA.', 'clean')
                    }
                  }}
                  style={{
                    backgroundColor: GEIGER.accentOrange,
                    borderRadius: 12,
                    paddingVertical: 13,
                    alignItems: 'center',
                  }}
                >
                  <Text
                    style={[TABULAR_NUMS, { color: '#FFFFFF', fontSize: 11, fontWeight: '800', letterSpacing: 0.8 }]}
                  >
                    SWITCH TO MAINNET TO SIGN VIA MWA
                  </Text>
                </Pressable>
              </View>
            )}

            <Pressable
              onPress={() => {
                triggerKeycapClick()
                const url = modalQuote?.swapUrl || `https://jup.ag/swap/${KNOWN_MINTS.SOL}-${activeMint}`
                Linking.openURL(url).catch(() => undefined)
              }}
              style={{ alignItems: 'center', paddingVertical: 6 }}
            >
              <Text style={[TABULAR_NUMS, { fontSize: 10, color: GEIGER.inkMuted, textDecorationLine: 'underline' }]}>
                OPEN FALLBACK ON JUP.AG ↗
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  )
}

function AuthorityCell({
  label,
  status,
  ok,
  unknown,
}: {
  label: string
  status: string
  ok: boolean
  unknown: boolean
}) {
  const color = unknown ? GEIGER.inkMuted : ok ? GEIGER.ledClean : GEIGER.ledHazard
  return (
    <View style={styles.authCell}>
      <View style={[styles.authIconRing, { borderColor: color }]}>
        <Text style={[TABULAR_NUMS, { color, fontSize: 9, fontWeight: '700' }]}>{unknown ? '?' : ok ? '✓' : '!'}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[TABULAR_NUMS, styles.authLabel]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {label}
        </Text>
        <Text
          style={[TABULAR_NUMS, styles.authStatus, { color: unknown ? GEIGER.inkMuted : GEIGER.inkPrimary }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {status}
        </Text>
      </View>
    </View>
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
    gap: 7,
    flexShrink: 1,
    minWidth: 0,
  },
  wordmark: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1.4,
    color: GEIGER.inkPrimary,
  },
  topPills: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 5,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  clusterPill: {
    backgroundColor: GEIGER.bgTrack,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  fiatPill: {
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  pillText: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.5,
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
  oledPanel: {
    backgroundColor: GEIGER.bgOled,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: GEIGER.borderOled,
    padding: 18,
    position: 'relative',
    overflow: 'hidden',
  },
  cameraOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 20,
    backgroundColor: '#000',
  },
  cameraScrim: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    backgroundColor: 'rgba(18, 19, 22, 0.35)',
  },
  cameraTopRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cameraTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(18, 19, 22, 0.85)',
    borderWidth: 1,
    borderColor: GEIGER.borderOled,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  cameraTagText: {
    color: GEIGER.inkOledPrimary,
    fontSize: 10,
    letterSpacing: 1,
  },
  reticleBox: {
    width: 146,
    height: 146,
    borderWidth: 2,
    borderColor: GEIGER.accentOrange,
    borderRadius: 12,
  },
  cameraHint: {
    color: GEIGER.inkOledPrimary,
    fontSize: 10,
    letterSpacing: 1,
    backgroundColor: 'rgba(18, 19, 22, 0.8)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  tick: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderColor: '#3A3E4A',
  },
  tickTL: { top: 9, left: 9, borderTopWidth: 1.5, borderLeftWidth: 1.5 },
  tickTR: { top: 9, right: 9, borderTopWidth: 1.5, borderRightWidth: 1.5 },
  tickBL: { bottom: 9, left: 9, borderBottomWidth: 1.5, borderLeftWidth: 1.5 },
  tickBR: { bottom: 9, right: 9, borderBottomWidth: 1.5, borderRightWidth: 1.5 },
  oledTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  oledTargetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  oledRightBtns: {
    flexDirection: 'row',
    flexShrink: 0,
    gap: 6,
  },
  oledBtn: {
    backgroundColor: GEIGER.bgOledElevated,
    borderWidth: 1,
    borderColor: GEIGER.borderOled,
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  oledBtnPressed: {
    backgroundColor: '#252830',
  },
  oledBtnText: {
    color: GEIGER.inkOledPrimary,
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  payStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 77, 0, 0.14)',
    borderWidth: 1,
    borderColor: GEIGER.accentOrange,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 12,
  },
  payStripLabel: {
    color: GEIGER.accentOrange,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
  },
  payStripValue: {
    color: GEIGER.inkOledPrimary,
    fontSize: 12,
    marginTop: 2,
  },
  payClearBtn: {
    borderWidth: 1,
    borderColor: GEIGER.borderOled,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: GEIGER.bgOled,
  },
  payClearText: {
    color: GEIGER.inkOledSecondary,
    fontSize: 9,
    letterSpacing: 0.8,
  },
  oledMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  lockedRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  lockedText: {
    flex: 1,
    color: GEIGER.inkOledSecondary,
    fontSize: 10,
    letterSpacing: 0.9,
  },
  replayPulse: {
    color: GEIGER.inkOledSecondary,
    fontSize: 10,
    letterSpacing: 0.8,
  },
  pairTitle: {
    color: GEIGER.inkOledPrimary,
    fontSize: 21,
    fontWeight: '600',
    letterSpacing: -0.3,
    marginTop: 4,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 8,
    marginBottom: 14,
  },
  scoreBlock: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-start',
    gap: 6,
  },
  scoreNumRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  heroScore: {
    color: GEIGER.inkOledPrimary,
    fontSize: 48,
    fontWeight: '400',
    lineHeight: 50,
  },
  scoreScale: {
    color: GEIGER.inkOledSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  oledRiskPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: 'rgba(27, 29, 34, 0.9)',
  },
  oledRiskText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  sparkBlock: {
    alignItems: 'flex-end',
    flexShrink: 0,
    gap: 4,
  },
  deltaText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  oledFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: GEIGER.borderOled,
    paddingTop: 10,
  },
  oledFooterPrice: {
    flexShrink: 1,
    color: GEIGER.inkOledSecondary,
    fontSize: 11,
    letterSpacing: 0.6,
  },
  oledFooterText: {
    color: GEIGER.inkOledSecondary,
    fontSize: 11,
    letterSpacing: 0.6,
  },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
  retryBtn: {
    backgroundColor: GEIGER.bgOled,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  retryText: {
    color: GEIGER.inkOledPrimary,
    fontSize: 10,
    letterSpacing: 0.8,
  },
  matrixGrid: {
    gap: 10,
  },
  matrixRow: {
    flexDirection: 'row',
    gap: 10,
  },
  keycapCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 12,
    padding: 14,
  },
  microLabel: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 1,
    color: GEIGER.inkSecondary,
  },
  metricValue: {
    fontSize: 16,
    fontWeight: '600',
    color: GEIGER.inkPrimary,
    marginTop: 6,
  },
  bsTrack: {
    flexDirection: 'row',
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    backgroundColor: GEIGER.bgTrack,
    marginTop: 8,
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
  authorityStrip: {
    flexDirection: 'row',
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 11,
    gap: 6,
  },
  authCell: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  authIconRing: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  authLabel: {
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 0.3,
    color: GEIGER.inkSecondary,
  },
  authStatus: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  forensicCard: {
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 12,
    overflow: 'hidden',
  },
  forensicTabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: GEIGER.borderChassis,
    backgroundColor: GEIGER.bgTrack,
  },
  forensicTab: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  forensicTabActive: {
    backgroundColor: GEIGER.bgOled,
  },
  forensicTabText: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.5,
    color: GEIGER.inkSecondary,
  },
  forensicTabTextActive: {
    color: GEIGER.inkOledPrimary,
  },
  forensicList: {
    padding: 12,
    gap: 8,
  },
  factorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  factorTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: GEIGER.inkPrimary,
  },
  factorDetail: {
    fontSize: 11,
    color: GEIGER.inkSecondary,
  },
  factorPts: {
    fontSize: 11,
    fontWeight: '700',
    color: GEIGER.inkPrimary,
  },
  tradeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tradeKind: {
    fontSize: 10,
    fontWeight: '700',
    width: 34,
  },
  tradeVol: {
    fontSize: 12,
    fontWeight: '600',
    color: GEIGER.inkPrimary,
    flex: 1,
  },
  tradePrice: {
    fontSize: 11,
    color: GEIGER.inkSecondary,
  },
  tradeHash: {
    fontSize: 10,
    color: GEIGER.inkMuted,
  },
  emptySub: {
    fontSize: 10,
    color: GEIGER.inkMuted,
    textAlign: 'center',
    paddingVertical: 6,
    letterSpacing: 0.8,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  squareKeycap: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    alignItems: 'center',
    justifyContent: 'center',
  },
  squareKeycapArmed: {
    backgroundColor: GEIGER.bgOled,
    borderColor: GEIGER.bgOled,
  },
  squareKeycapPressed: {
    backgroundColor: GEIGER.bgKeycapPressed,
  },
  heroOrangeBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: GEIGER.accentOrange,
    overflow: 'hidden',
    justifyContent: 'center',
    position: 'relative',
  },
  holdFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(18, 19, 22, 0.35)',
  },
  heroOrangeInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 10,
  },
  heroOrangeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    flexShrink: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 19, 22, 0.55)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  modalSheet: {
    width: '100%',
    maxWidth: INSTRUMENT_MAX_WIDTH,
    alignSelf: 'center',
    maxHeight: '85%',
    backgroundColor: GEIGER.bgChassis,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: 1,
    borderColor: GEIGER.borderChassis,
    padding: 16,
    gap: 10,
  },
  modalBody: {
    gap: 10,
    paddingBottom: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  modalTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.4,
    color: GEIGER.inkPrimary,
  },
  modalCloseBtn: {
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  modalCloseText: {
    fontSize: 10,
    fontWeight: '600',
    color: GEIGER.inkPrimary,
  },
  manualRow: {
    flexDirection: 'row',
    gap: 8,
  },
  manualInput: {
    flex: 1,
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 11,
    color: GEIGER.inkPrimary,
  },
  manualGoBtn: {
    backgroundColor: GEIGER.bgOled,
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  manualGoText: {
    color: GEIGER.inkOledPrimary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  targetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 12,
    padding: 12,
  },
  targetName: {
    fontSize: 12,
    fontWeight: '700',
    color: GEIGER.inkPrimary,
  },
  targetSub: {
    fontSize: 10,
    color: GEIGER.inkSecondary,
    marginTop: 2,
  },
  targetMint: {
    fontSize: 11,
    color: GEIGER.inkSecondary,
  },
})
