import Clipboard from '@react-native-clipboard/clipboard'
import { LAMPORTS_PER_SOL } from '@solana/web3.js'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useRouter } from 'expo-router'
import React, { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Linking,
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
import Svg, { Path } from 'react-native-svg'
import { ClusterNetwork } from '@/components/cluster/cluster-network'
import { useCluster } from '@/components/cluster/cluster-provider'
import { CoinGeckoFooter } from '@/components/geiger/CoinGeckoFooter'
import { GeigerSignalMark, INSTRUMENT_MAX_WIDTH, LedDot, RiskBadge } from '@/components/geiger/HardwarePrimitives'
import { FIAT_ORDER, formatFiatValue, GEIGER, getRiskColor, TABULAR_NUMS, truncateMint } from '@/constants/geiger-theme'
import {
  fetchSeekerWallet,
  fetchWalletHoldings,
  getDefaultProxyUrl,
  SeekerWalletResponse,
  WalletHoldingsResponse,
} from '@/src/geiger-api'
import { GeigerReceipt, useGeigerStore } from '@/src/geiger-store'
import { triggerKeycapClick, triggerStampConfirm } from '@/src/haptics'
import { requestDevnetAirdrop } from '@/src/solana-actions'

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

export default function VaultScreen() {
  const router = useRouter()
  const { account, connect, disconnect, connection } = useMobileWallet()
  const { selectedCluster, clusters, setSelectedCluster } = useCluster()
  const {
    fiat,
    setFiat,
    fiatRate,
    fx,
    proxyUrl,
    setProxyUrl,
    proxyStatus,
    pingProxy,
    receipts,
    setActiveMint,
    sgtPreviewMode,
    setSgtPreviewMode,
    setSgtVerifiedOnChain,
    showToast,
  } = useGeigerStore()

  const [walletState, setWalletState] = useState<{
    key: string
    info: SeekerWalletResponse | null
    sol: number | null
  } | null>(null)
  const [holdingsRes, setHoldingsRes] = useState<WalletHoldingsResponse | null>(null)
  const [scanningHoldings, setScanningHoldings] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [airdropping, setAirdropping] = useState(false)
  const [proxyDraft, setProxyDraft] = useState<string | null>(null)
  const [pinging, setPinging] = useState(false)

  const isDevnet = selectedCluster.network === ClusterNetwork.Devnet
  const clusterSlug: 'devnet' | 'mainnet-beta' = isDevnet ? 'devnet' : 'mainnet-beta'
  const proxyInput = proxyDraft ?? proxyUrl
  const accountKey = account?.publicKey ? `${account.publicKey.toBase58()}:${clusterSlug}` : null
  const walletInfo = accountKey && walletState?.key === accountKey ? walletState.info : null
  const rpcSolBalance = accountKey && walletState?.key === accountKey ? walletState.sol : null

  const loadWalletTelemetry = useCallback(async () => {
    const pubkey = account?.publicKey
    if (!pubkey) return
    const pubkeyStr = pubkey.toBase58()
    const stateKey = `${pubkeyStr}:${clusterSlug}`
    const [proxyRes, rpcRes] = await Promise.allSettled([
      fetchSeekerWallet(proxyUrl, pubkeyStr, clusterSlug),
      connection.getBalance(pubkey),
    ])
    const info = proxyRes.status === 'fulfilled' ? proxyRes.value : null
    if (info) setSgtVerifiedOnChain(info.sgtVerified)
    setWalletState({
      key: stateKey,
      info,
      sol: rpcRes.status === 'fulfilled' ? rpcRes.value / LAMPORTS_PER_SOL : null,
    })
  }, [account, proxyUrl, clusterSlug, connection, setSgtVerifiedOnChain])

  const handleScanPortfolio = useCallback(async () => {
    const pubkey = account?.publicKey
    if (!pubkey || scanningHoldings) return
    triggerKeycapClick()
    setScanningHoldings(true)
    try {
      const res = await fetchWalletHoldings(proxyUrl, pubkey.toBase58(), clusterSlug)
      setHoldingsRes(res)
      showToast(
        'PORTFOLIO SCANNED',
        `${res.summary.total} tokens · ${res.summary.clean} CLEAN · ${res.summary.hazard} HAZARD`,
        res.summary.hazard > 0 ? 'hazard' : 'clean',
      )
    } catch (err) {
      showToast('PORTFOLIO SCAN FAILED', err instanceof Error ? err.message : 'Proxy unavailable', 'caution')
    } finally {
      setScanningHoldings(false)
    }
  }, [account, clusterSlug, proxyUrl, scanningHoldings, showToast])

  useEffect(() => {
    const pubkey = account?.publicKey
    if (!pubkey) return
    let active = true
    const pubkeyStr = pubkey.toBase58()
    const stateKey = `${pubkeyStr}:${clusterSlug}`
    Promise.allSettled([fetchSeekerWallet(proxyUrl, pubkeyStr, clusterSlug), connection.getBalance(pubkey)]).then(
      ([proxyRes, rpcRes]) => {
        if (!active) return
        setWalletState({
          key: stateKey,
          info: proxyRes.status === 'fulfilled' ? proxyRes.value : null,
          sol: rpcRes.status === 'fulfilled' ? rpcRes.value / LAMPORTS_PER_SOL : null,
        })
      },
    )
    return () => {
      active = false
    }
  }, [account, proxyUrl, clusterSlug, connection])

  const handleSelectCluster = (network: ClusterNetwork) => {
    triggerKeycapClick()
    const found = clusters.find((c) => c.network === network)
    if (found) setSelectedCluster(found)
  }

  const handleConnectMwa = async () => {
    if (connecting) return
    triggerKeycapClick()
    if (Platform.OS === 'web') {
      showToast(
        'MWA REQUIRES ANDROID',
        'Run the GEIGER APK on Solana Seeker or Android Emulator + Fake Wallet to connect MWA.',
        'caution',
      )
      return
    }
    setConnecting(true)
    try {
      const connected = await connect()
      triggerStampConfirm()
      showToast('MWA AUTHORIZED', `Connected ${truncateMint(connected.publicKey.toBase58(), 5, 5)}`, 'clean')
    } catch (err) {
      showToast('MWA CONNECT HALTED', err instanceof Error ? err.message : 'Authorization canceled', 'hazard')
    } finally {
      setConnecting(false)
    }
  }

  const handleDisconnect = async () => {
    triggerKeycapClick()
    try {
      await disconnect()
      setWalletState(null)
      showToast('MWA DISCONNECTED', 'Wallet session cleared.', 'info')
    } catch {
      showToast('DISCONNECT FAILED', 'Unable to clear MWA session.', 'caution')
    }
  }

  const handleAirdrop = async () => {
    if (airdropping) return
    triggerKeycapClick()
    if (!isDevnet) {
      showToast('DEVNET ONLY', 'Switch to DEVNET in the top header to request a test SOL airdrop.', 'info')
      return
    }
    if (!account?.publicKey) {
      showToast('CONNECT WALLET FIRST', 'Authorize MWA to receive +1 SOL Devnet airdrop.', 'caution')
      return
    }
    setAirdropping(true)
    try {
      const sig = await requestDevnetAirdrop(connection, account.publicKey, 1)
      triggerStampConfirm()
      showToast('AIRDROP CONFIRMED (+1 SOL)', `Tx ${truncateMint(sig, 5, 5)}`, 'clean')
      await loadWalletTelemetry()
    } catch (err) {
      showToast('AIRDROP RATE-LIMITED', err instanceof Error ? err.message : 'Devnet faucet throttled', 'caution')
    } finally {
      setAirdropping(false)
    }
  }

  const handleSaveProxy = async () => {
    triggerKeycapClick()
    const target = proxyInput.trim()
    if (!/^https?:\/\/.+/i.test(target)) {
      showToast('INVALID PROXY URL', 'Enter a valid http:// or https:// proxy origin.', 'hazard')
      return
    }
    setPinging(true)
    try {
      await setProxyUrl(target)
      setProxyDraft(null)
      const ok = await pingProxy(target)
      showToast(
        ok ? 'PROXY CONNECTED' : 'PROXY UNREACHABLE',
        ok ? `Verified live CoinGecko proxy at ${target}` : `Could not reach ${target}/health`,
        ok ? 'clean' : 'hazard',
      )
    } finally {
      setPinging(false)
    }
  }

  const handleResetProxy = async () => {
    triggerKeycapClick()
    setPinging(true)
    try {
      const fallback = getDefaultProxyUrl()
      await setProxyUrl(fallback)
      setProxyDraft(null)
      const ok = await pingProxy(fallback)
      showToast(
        ok ? 'DEFAULT PROXY RESTORED' : 'DEFAULT PROXY OFFLINE',
        ok ? `Connected to ${fallback}` : `Could not reach ${fallback}/health`,
        ok ? 'clean' : 'caution',
      )
    } finally {
      setPinging(false)
    }
  }

  const handleOpenExplorer = (receipt: GeigerReceipt) => {
    triggerKeycapClick()
    const suffix = receipt.cluster === 'devnet' ? '?cluster=devnet' : ''
    const url = `https://explorer.solana.com/tx/${receipt.signature}${suffix}`
    Linking.openURL(url).catch(() => undefined)
  }

  const handleShareReceipt = async (receipt: GeigerReceipt) => {
    triggerKeycapClick()
    const suffix = receipt.cluster === 'devnet' ? '?cluster=devnet' : ''
    const explorerUrl = `https://explorer.solana.com/tx/${receipt.signature}${suffix}`
    const text = [
      `GEIGER ON-CHAIN ${receipt.kind === 'pay' ? 'PAY RECEIPT' : 'AUDIT STAMP'} · ${receipt.symbol}`,
      `Radiation Score: ${receipt.score}/100 (${receipt.level})`,
      `Payload: ${receipt.memoPayload}`,
      `Tx: ${explorerUrl}`,
      `Data powered by CoinGecko API`,
    ].join('\n')
    try {
      await Share.share({ message: text, title: `GEIGER Receipt ${receipt.symbol}` })
    } catch {
      safeCopyText(text)
      showToast('RECEIPT COPIED', 'Copied on-chain receipt to clipboard.', 'info')
    }
  }

  const solBalance = rpcSolBalance ?? walletInfo?.solBalance ?? 0
  const solUsdPrice = fx?.prices.SOL.usd ?? 0
  const solFiatDisplay = formatFiatValue(solBalance * solUsdPrice, fiat, fiatRate)
  const skrBalance = walletInfo?.skrBalance ?? 0
  const skrUsdPrice = fx?.prices.SKR.usd ?? 0
  const skrFiatDisplay = formatFiatValue(skrBalance * skrUsdPrice, fiat, fiatRate)

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Top Bar */}
      <View style={styles.topBarOuter}>
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <GeigerSignalMark size={18} />
            <Text style={[TABULAR_NUMS, styles.wordmark]} numberOfLines={1}>
              GEIGER · VAULT
            </Text>
          </View>
          <View style={styles.clusterSwitch}>
            <Pressable
              onPress={() => handleSelectCluster(ClusterNetwork.Devnet)}
              style={[styles.clusterOpt, isDevnet && styles.clusterOptActive]}
            >
              <Text style={[TABULAR_NUMS, styles.clusterOptText, isDevnet && styles.clusterOptTextActive]}>DEVNET</Text>
            </Pressable>
            <Pressable
              onPress={() => handleSelectCluster(ClusterNetwork.Mainnet)}
              style={[styles.clusterOpt, !isDevnet && styles.clusterOptActive]}
            >
              <Text style={[TABULAR_NUMS, styles.clusterOptText, !isDevnet && styles.clusterOptTextActive]}>
                MAINNET
              </Text>
            </Pressable>
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Recessed Carbon OLED Wallet + Seeker SGT/SKR Card */}
        <View style={styles.walletCard}>
          <View style={styles.walletTopRow}>
            <View style={styles.mwaStatusRow}>
              <LedDot color={account ? GEIGER.ledClean : GEIGER.inkMuted} size={7} />
              <Text style={[TABULAR_NUMS, styles.mwaStatusText]} numberOfLines={1}>
                {account ? 'MWA · CONNECTED' : 'MWA · STANDBY'}
              </Text>
            </View>
            {account?.publicKey ? (
              <Pressable
                onPress={() => {
                  triggerKeycapClick()
                  safeCopyText(account.publicKey.toBase58())
                  showToast('ADDRESS COPIED', truncateMint(account.publicKey.toBase58(), 6, 6), 'info')
                }}
                style={styles.addrPill}
              >
                <Text style={[TABULAR_NUMS, styles.addrPillText]} numberOfLines={1}>
                  {truncateMint(account.publicKey.toBase58(), 4, 4)} ⧉
                </Text>
              </Pressable>
            ) : (
              <Text style={[TABULAR_NUMS, styles.notConnectedTag]} numberOfLines={1}>
                NO SESSION
              </Text>
            )}
          </View>

          <Text style={[TABULAR_NUMS, styles.solHero]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {solBalance.toFixed(4)} SOL
          </Text>
          <Text style={[TABULAR_NUMS, styles.fiatSub]} numberOfLines={1}>
            ≈ {solFiatDisplay} {fiat} · CoinGecko FX
          </Text>

          {/* Seeker Genesis Token (SGT) Verification Box */}
          <View
            style={[
              styles.sgtBox,
              walletInfo?.sgtVerified || (__DEV__ && sgtPreviewMode) ? styles.sgtBoxVerified : styles.sgtBoxPreview,
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Text
                style={[
                  TABULAR_NUMS,
                  styles.sgtTitle,
                  {
                    color: walletInfo?.sgtVerified || (__DEV__ && sgtPreviewMode) ? GEIGER.ledClean : GEIGER.ledCaution,
                    flex: 1,
                  },
                ]}
                numberOfLines={1}
              >
                {walletInfo?.sgtVerified
                  ? '✓ SEEKER GENESIS TOKEN (SGT) · VERIFIED'
                  : __DEV__ && sgtPreviewMode
                    ? '✓ SGT GENESIS PREVIEW · DEV'
                    : account
                      ? '○ NON-SGT WALLET SESSION'
                      : '○ SGT NOT VERIFIED'}
              </Text>
              {__DEV__ && !walletInfo?.sgtVerified ? (
                <Pressable
                  onPress={() => {
                    triggerKeycapClick()
                    setSgtPreviewMode(!sgtPreviewMode)
                    showToast(
                      !sgtPreviewMode ? 'SGT PREVIEW ENABLED' : 'SGT PREVIEW DISABLED',
                      !sgtPreviewMode ? 'Dev-only preview active.' : 'Reverted to on-chain SGT status.',
                      !sgtPreviewMode ? 'clean' : 'info',
                    )
                  }}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: sgtPreviewMode ? GEIGER.ledClean : GEIGER.borderOled,
                    backgroundColor: GEIGER.bgOledElevated,
                  }}
                >
                  <Text
                    style={[
                      TABULAR_NUMS,
                      {
                        fontSize: 9,
                        fontWeight: '700',
                        color: sgtPreviewMode ? GEIGER.ledClean : GEIGER.inkOledSecondary,
                      },
                    ]}
                  >
                    {sgtPreviewMode ? 'DEV ON' : 'DEV SGT'}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <Text style={styles.sgtDetail}>
              {walletInfo?.sgtVerified
                ? walletInfo.sgtDetail
                : sgtPreviewMode
                  ? 'Emulator SGT Preview active: Unlimited Sentinel watchlist slots unlocked.'
                  : walletInfo?.sgtDetail ||
                    (account
                      ? 'No Seeker Genesis Token detected on this address/cluster.'
                      : 'Connect Solana Seeker MWA wallet to verify SGT Token-2022 credential.')}
            </Text>
          </View>

          {/* $SKR Balance Strip */}
          <View style={styles.skrRow}>
            <Text style={[TABULAR_NUMS, styles.skrLabel]} numberOfLines={1}>
              $SKR BALANCE
            </Text>
            <Text style={[TABULAR_NUMS, styles.skrVal]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {skrBalance.toLocaleString('en-US', { maximumFractionDigits: 2 })} SKR{' '}
              <Text style={styles.skrFiat}>({skrFiatDisplay})</Text>
            </Text>
          </View>
        </View>

        {/* Action Row: Max 1 Safety Orange Trigger + Devnet Airdrop Keycap */}
        <View style={styles.actionRow}>
          <Pressable
            onPress={handleConnectMwa}
            disabled={connecting}
            style={({ pressed }) => [styles.connectBtn, pressed && styles.connectBtnPressed]}
          >
            {connecting ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={[TABULAR_NUMS, styles.connectBtnText]}>
                {account ? 'REAUTHORIZE\nMWA' : 'CONNECT\nMWA WALLET'}
              </Text>
            )}
          </Pressable>

          <Pressable
            onPress={handleAirdrop}
            disabled={airdropping}
            style={({ pressed }) => [
              styles.airdropBtn,
              !isDevnet && styles.airdropBtnDisabled,
              pressed && styles.airdropBtnPressed,
            ]}
          >
            {airdropping ? (
              <ActivityIndicator color={GEIGER.inkPrimary} size="small" />
            ) : (
              <Text style={[TABULAR_NUMS, styles.airdropBtnText]}>
                {isDevnet ? 'DEVNET AIRDROP\n(+1 SOL)' : 'AIRDROP\n(DEVNET ONLY)'}
              </Text>
            )}
          </Pressable>
        </View>

        {account ? (
          <Pressable onPress={handleDisconnect} style={styles.disconnectRow}>
            <Text style={[TABULAR_NUMS, styles.disconnectText]}>DISCONNECT MWA SESSION</Text>
          </Pressable>
        ) : null}

        {/* Wallet Portfolio Radiation Scanner */}
        <View style={styles.configCard}>
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}
          >
            <Text style={[TABULAR_NUMS, styles.microHeader, { marginBottom: 0 }]}>PORTFOLIO RADIATION SCANNER</Text>
            <Pressable
              onPress={handleScanPortfolio}
              disabled={!account || scanningHoldings}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 6,
                backgroundColor: account ? GEIGER.inkPrimary : GEIGER.bgTrack,
              }}
            >
              <Text
                style={[
                  TABULAR_NUMS,
                  { fontSize: 10, fontWeight: '700', color: account ? '#FFFFFF' : GEIGER.inkMuted },
                ]}
              >
                {scanningHoldings ? 'SCANNING...' : 'SCAN WALLET'}
              </Text>
            </Pressable>
          </View>
          {holdingsRes ? (
            <View style={{ gap: 8 }}>
              <Text style={[TABULAR_NUMS, { fontSize: 10, color: GEIGER.inkSecondary }]}>
                {holdingsRes.summary.total} TOKENS · {holdingsRes.summary.clean} CLEAN · {holdingsRes.summary.caution}{' '}
                CAUTION · {holdingsRes.summary.hazard} HAZARD
              </Text>
              {holdingsRes.holdings.length === 0 ? (
                <Text style={[TABULAR_NUMS, { fontSize: 11, color: GEIGER.inkMuted }]}>
                  No fungible SPL / Token-2022 balances found on {clusterSlug}.
                </Text>
              ) : (
                holdingsRes.holdings.slice(0, 6).map((h) => (
                  <Pressable
                    key={h.mint}
                    onPress={() => {
                      triggerKeycapClick()
                      setActiveMint(h.mint)
                      router.navigate('/(tabs)')
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingVertical: 8,
                      paddingHorizontal: 10,
                      borderRadius: 8,
                      backgroundColor: GEIGER.bgChassis,
                      borderWidth: 1,
                      borderColor: GEIGER.borderChassis,
                      gap: 8,
                    }}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text
                        style={[TABULAR_NUMS, { fontSize: 12, fontWeight: '700', color: GEIGER.inkPrimary }]}
                        numberOfLines={1}
                      >
                        {h.symbol} · {h.balance}
                      </Text>
                      <Text style={[TABULAR_NUMS, { fontSize: 10, color: GEIGER.inkMuted }]} numberOfLines={1}>
                        {h.indexed ? formatFiatValue(h.valueUsd, fiat, fiatRate) : 'UNINDEXED / DUST'} ·{' '}
                        {truncateMint(h.mint, 4, 4)}
                      </Text>
                    </View>
                    <RiskBadge level={h.level} score={h.score} />
                  </Pressable>
                ))
              )}
            </View>
          ) : (
            <Text style={[TABULAR_NUMS, { fontSize: 11, color: GEIGER.inkMuted }]}>
              {account
                ? 'Tap SCAN WALLET to audit all SPL & Token-2022 holdings via CoinGecko.'
                : 'Connect your MWA wallet to audit all held tokens for rug/dust radiation.'}
            </Text>
          )}
        </View>

        {/* Fiat Unit Switcher Row */}
        <View style={styles.configCard}>
          <Text style={[TABULAR_NUMS, styles.microHeader]}>DISPLAY FIAT CURRENCY</Text>
          <View style={styles.fiatRow}>
            {FIAT_ORDER.map((code) => (
              <Pressable
                key={code}
                onPress={() => {
                  triggerKeycapClick()
                  setFiat(code)
                }}
                style={[styles.fiatChip, fiat === code && styles.fiatChipActive]}
              >
                <Text style={[TABULAR_NUMS, styles.fiatChipText, fiat === code && styles.fiatChipTextActive]}>
                  {code}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Zero-Key Proxy URL Config Card */}
        <View style={styles.configCard}>
          <View style={styles.proxyHeaderRow}>
            <Text style={[TABULAR_NUMS, styles.microHeader]} numberOfLines={1}>
              ZERO-KEY PROXY ENDPOINT
            </Text>
            <View style={styles.proxyBadge}>
              <LedDot
                color={
                  proxyStatus.online === true
                    ? GEIGER.ledClean
                    : proxyStatus.online === false
                      ? GEIGER.ledHazard
                      : GEIGER.ledCaution
                }
                size={6}
              />
              <Text style={[TABULAR_NUMS, styles.proxyBadgeText]} numberOfLines={1}>
                {proxyStatus.online
                  ? `ONLINE · ${(proxyStatus.mode || 'PUBLIC').toUpperCase()}`
                  : proxyStatus.online === false
                    ? 'OFFLINE'
                    : 'CHECKING'}
              </Text>
            </View>
          </View>

          <View style={styles.proxyInputRow}>
            <TextInput
              value={proxyInput}
              onChangeText={setProxyDraft}
              placeholder="https://geiger-seeker-proxy.agoenkcoeg4.workers.dev"
              placeholderTextColor={GEIGER.inkMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={[TABULAR_NUMS, styles.proxyInput]}
            />
            <Pressable onPress={handleResetProxy} disabled={pinging} style={styles.proxyResetBtn}>
              <Text style={[TABULAR_NUMS, styles.proxyResetText]}>DEFAULT</Text>
            </Pressable>
            <Pressable onPress={handleSaveProxy} disabled={pinging} style={styles.proxySaveBtn}>
              {pinging ? (
                <ActivityIndicator color={GEIGER.inkOledPrimary} size="small" />
              ) : (
                <Text style={[TABULAR_NUMS, styles.proxySaveText]}>SAVE & PING</Text>
              )}
            </Pressable>
          </View>
        </View>

        {/* Thermal-Log On-Chain Audit & Pay Receipts */}
        <View style={styles.receiptsHeader}>
          <Text style={[TABULAR_NUMS, styles.microHeader]} numberOfLines={1}>
            ON-CHAIN AUDIT & PAY RECEIPTS
          </Text>
          <Text style={[TABULAR_NUMS, styles.logsCount]}>{receipts.length} LOGS</Text>
        </View>

        {receipts.length === 0 ? (
          <View style={styles.emptyReceipts}>
            <Text style={[TABULAR_NUMS, styles.emptyReceiptsTitle]}>NO ON-CHAIN RECEIPTS YET</Text>
            <Text style={styles.emptyReceiptsBody}>
              Hold the stamp trigger in Reticle to sign an SPL Memo audit or Solana Pay transaction via MWA. Confirmed
              signatures appear here.
            </Text>
            <Pressable
              onPress={() => {
                triggerKeycapClick()
                router.navigate('/(tabs)')
              }}
              style={styles.goReticleBtn}
            >
              <Text style={[TABULAR_NUMS, styles.goReticleText]}>STAMP FIRST AUDIT ›</Text>
            </Pressable>
          </View>
        ) : (
          receipts.map((receipt) => (
            <View key={receipt.id} style={styles.receiptCard}>
              <View style={styles.receiptTopRow}>
                <View style={styles.receiptTitleRow}>
                  <LedDot color={getRiskColor(receipt.level)} size={7} />
                  <Text style={[TABULAR_NUMS, styles.receiptTitle]}>
                    {receipt.kind === 'pay' ? 'PAY RECEIPT' : 'MEMO STAMP'} · {receipt.symbol} · SCORE{' '}
                    {String(Math.round(receipt.score)).padStart(2, '0')}/100
                  </Text>
                </View>
                <Text style={[TABULAR_NUMS, styles.receiptSig]}>{truncateMint(receipt.signature, 4, 4)}</Text>
              </View>

              <View style={styles.receiptDivider} />

              <View style={styles.receiptBottomRow}>
                <Text style={[TABULAR_NUMS, styles.receiptTime]} numberOfLines={1}>
                  {receipt.timestamp.replace('T', ' ').slice(0, 19)} UTC
                </Text>
                <View style={styles.receiptBtns}>
                  <Pressable onPress={() => handleOpenExplorer(receipt)} style={styles.explorerBtn}>
                    <Text style={[TABULAR_NUMS, styles.explorerBtnText]}>EXPLORER ↗</Text>
                  </Pressable>
                  <Pressable onPress={() => handleShareReceipt(receipt)} style={styles.shareBtn}>
                    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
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
              </View>
            </View>
          ))
        )}

        <CoinGeckoFooter prefix="FX & PRICES" />
      </ScrollView>
    </SafeAreaView>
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
  clusterSwitch: {
    flexDirection: 'row',
    flexShrink: 0,
    backgroundColor: GEIGER.bgTrack,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 6,
    padding: 2,
  },
  clusterOpt: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 4,
  },
  clusterOptActive: {
    backgroundColor: GEIGER.bgKeycap,
  },
  clusterOptText: {
    fontSize: 10,
    fontWeight: '600',
    color: GEIGER.inkSecondary,
  },
  clusterOptTextActive: {
    color: GEIGER.inkPrimary,
    fontWeight: '700',
  },
  scrollContent: {
    width: '100%',
    maxWidth: INSTRUMENT_MAX_WIDTH,
    alignSelf: 'center',
    padding: 16,
    paddingBottom: 36,
    gap: 10,
  },
  walletCard: {
    backgroundColor: GEIGER.bgOled,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: GEIGER.borderOled,
    padding: 18,
    gap: 10,
  },
  walletTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  mwaStatusRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  mwaStatusText: {
    flex: 1,
    color: GEIGER.inkOledSecondary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.9,
  },
  addrPill: {
    flexShrink: 0,
    backgroundColor: GEIGER.bgOledElevated,
    borderWidth: 1,
    borderColor: GEIGER.borderOled,
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  addrPillText: {
    color: GEIGER.inkOledPrimary,
    fontSize: 11,
  },
  notConnectedTag: {
    flexShrink: 0,
    color: GEIGER.inkMuted,
    fontSize: 10,
    letterSpacing: 0.9,
  },
  solHero: {
    color: GEIGER.inkOledPrimary,
    fontSize: 32,
    fontWeight: '500',
    marginTop: 2,
  },
  fiatSub: {
    color: GEIGER.inkOledSecondary,
    fontSize: 12,
    marginTop: -4,
  },
  sgtBox: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 9,
    marginTop: 4,
    backgroundColor: GEIGER.bgOledElevated,
  },
  sgtBoxVerified: {
    borderColor: 'rgba(0, 200, 83, 0.45)',
  },
  sgtBoxPreview: {
    borderColor: GEIGER.borderOled,
  },
  sgtTitle: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.9,
  },
  sgtDetail: {
    color: GEIGER.inkOledSecondary,
    fontSize: 11,
    marginTop: 3,
  },
  skrRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: GEIGER.borderOled,
    paddingTop: 10,
    marginTop: 2,
  },
  skrLabel: {
    flexShrink: 0,
    color: GEIGER.inkOledSecondary,
    fontSize: 10,
    letterSpacing: 1,
  },
  skrVal: {
    flex: 1,
    textAlign: 'right',
    color: GEIGER.inkOledPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  skrFiat: {
    color: GEIGER.inkOledSecondary,
    fontWeight: '400',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  connectBtn: {
    flex: 1,
    minHeight: 54,
    backgroundColor: GEIGER.accentOrange,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  connectBtnPressed: {
    backgroundColor: GEIGER.accentOrangePressed,
  },
  connectBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.9,
    textAlign: 'center',
  },
  airdropBtn: {
    flex: 1,
    minHeight: 54,
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  airdropBtnDisabled: {
    opacity: 0.65,
  },
  airdropBtnPressed: {
    backgroundColor: GEIGER.bgKeycapPressed,
  },
  airdropBtnText: {
    color: GEIGER.inkPrimary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    textAlign: 'center',
  },
  disconnectRow: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  disconnectText: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 1,
    color: GEIGER.inkSecondary,
    textDecorationLine: 'underline',
  },
  configCard: {
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  microHeader: {
    flexShrink: 1,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    color: GEIGER.inkSecondary,
  },
  fiatRow: {
    flexDirection: 'row',
    gap: 6,
  },
  fiatChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: 6,
    backgroundColor: GEIGER.bgChassis,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
  },
  fiatChipActive: {
    backgroundColor: GEIGER.bgOled,
    borderColor: GEIGER.bgOled,
  },
  fiatChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: GEIGER.inkSecondary,
  },
  fiatChipTextActive: {
    color: GEIGER.inkOledPrimary,
  },
  proxyHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  proxyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 5,
  },
  proxyBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: GEIGER.inkPrimary,
    letterSpacing: 0.6,
  },
  proxyInputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  proxyInput: {
    flex: 1,
    minWidth: 0,
    backgroundColor: GEIGER.bgChassis,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 11,
    color: GEIGER.inkPrimary,
  },
  proxyResetBtn: {
    backgroundColor: GEIGER.bgChassis,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 8,
    paddingHorizontal: 10,
    justifyContent: 'center',
  },
  proxyResetText: {
    color: GEIGER.inkPrimary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  proxySaveBtn: {
    backgroundColor: GEIGER.bgOled,
    borderRadius: 8,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  proxySaveText: {
    color: GEIGER.inkOledPrimary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  receiptsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 2,
    marginTop: 4,
  },
  logsCount: {
    fontSize: 10,
    fontWeight: '600',
    color: GEIGER.inkSecondary,
  },
  emptyReceipts: {
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 12,
    padding: 18,
    alignItems: 'center',
    gap: 8,
  },
  emptyReceiptsTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: GEIGER.inkPrimary,
    letterSpacing: 1,
  },
  emptyReceiptsBody: {
    fontSize: 12,
    color: GEIGER.inkSecondary,
    textAlign: 'center',
    lineHeight: 17,
  },
  goReticleBtn: {
    marginTop: 4,
    backgroundColor: GEIGER.bgOled,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  goReticleText: {
    color: GEIGER.inkOledPrimary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  receiptCard: {
    backgroundColor: GEIGER.bgKeycap,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 12,
    padding: 13,
    gap: 10,
  },
  receiptTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  receiptTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  receiptTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: GEIGER.inkPrimary,
    flexShrink: 1,
  },
  receiptSig: {
    fontSize: 10,
    color: GEIGER.inkMuted,
  },
  receiptDivider: {
    height: 1,
    backgroundColor: GEIGER.borderChassis,
  },
  receiptBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  receiptTime: {
    flex: 1,
    minWidth: 0,
    fontSize: 10,
    color: GEIGER.inkSecondary,
  },
  receiptBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  explorerBtn: {
    backgroundColor: GEIGER.bgChassis,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  explorerBtnText: {
    fontSize: 10,
    fontWeight: '700',
    color: GEIGER.inkPrimary,
  },
  shareBtn: {
    backgroundColor: GEIGER.bgChassis,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 6,
    padding: 6,
  },
})
