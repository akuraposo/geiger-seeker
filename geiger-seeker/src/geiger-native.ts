import { NativeModules, Platform } from 'react-native'
import { RiskLevel } from '@/constants/geiger-theme'

interface GeigerHardwareNativeModule {
  playGeigerClick?: (level: string) => void
  updateWidget?: (
    mint: string,
    symbol: string,
    score: number,
    level: string,
    priceText: string,
    skrPriceText: string,
  ) => void
}

const nativeBridge = (NativeModules as { GeigerHardware?: GeigerHardwareNativeModule }).GeigerHardware

/**
 * Synthesizes tactile Geiger-counter clicks:
 * - Android: calls native Kotlin AudioTrack PCM impulse generator (zero extra APK deps).
 * - Web: synthesizes crisp short impulses via Web Audio API.
 */
export function playGeigerAudio(level: RiskLevel, enabled: boolean): void {
  if (!enabled) return
  try {
    if (Platform.OS === 'android' && typeof nativeBridge?.playGeigerClick === 'function') {
      nativeBridge.playGeigerClick(level)
      return
    }
    if (Platform.OS === 'web' && typeof globalThis !== 'undefined') {
      const AudioCtx =
        (globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext })
          .AudioContext || (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AudioCtx) return
      const ctx = new AudioCtx()
      const offsets = level === 'CLEAN' ? [0] : level === 'CAUTION' ? [0, 0.11] : [0, 0.055, 0.105, 0.16, 0.22]
      for (const offset of offsets) {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(level === 'HAZARD' ? 2400 : 1600, ctx.currentTime + offset)
        gain.gain.setValueAtTime(0.18, ctx.currentTime + offset)
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.018)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(ctx.currentTime + offset)
        osc.stop(ctx.currentTime + offset + 0.02)
      }
    }
  } catch {
    // Gracefully ignore audio errors on headless emulators
  }
}

export interface WidgetSnapshot {
  mint: string
  symbol: string
  score: number
  level: RiskLevel
  priceText: string
  skrPriceText: string
}

/**
 * Pushes the latest audited token + $SKR price into the native Android Home-Screen Widget.
 */
export function syncHomeScreenWidget(snapshot: WidgetSnapshot): void {
  if (Platform.OS !== 'android') return
  try {
    if (typeof nativeBridge?.updateWidget === 'function') {
      nativeBridge.updateWidget(
        snapshot.mint,
        snapshot.symbol,
        snapshot.score,
        snapshot.level,
        snapshot.priceText,
        snapshot.skrPriceText,
      )
    }
  } catch {
    // No-op if native widget module is unavailable
  }
}
