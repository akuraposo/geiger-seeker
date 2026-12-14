import * as Haptics from 'expo-haptics'
import { Platform, Vibration } from 'react-native'
import { RiskLevel } from '@/constants/geiger-theme'

const isNative = Platform.OS !== 'web'

export async function triggerKeycapClick(): Promise<void> {
  if (!isNative) return
  try {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
  } catch {
    // Ignore unsupported hardware haptics
  }
}

export async function triggerRadiationHaptic(level: RiskLevel): Promise<void> {
  if (!isNative) return
  try {
    if (level === 'CLEAN') {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
      return
    }
    if (level === 'CAUTION') {
      if (Platform.OS === 'android') {
        Vibration.vibrate([0, 60, 90, 60])
      } else {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
      }
      return
    }
    // HAZARD: signature staccato Geiger-counter crackle waveform
    if (Platform.OS === 'android') {
      Vibration.vibrate([0, 45, 55, 45, 40, 65, 35, 90])
    } else {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
    }
  } catch {
    // Ignore unsupported vibration hardware
  }
}

export async function triggerHoldTick(step: number): Promise<void> {
  if (!isNative) return
  try {
    if (step <= 1) {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    } else if (step === 2) {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    } else {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)
    }
  } catch {
    // Ignore unsupported hardware haptics
  }
}

export async function triggerStampConfirm(): Promise<void> {
  if (!isNative) return
  try {
    if (Platform.OS === 'android') {
      Vibration.vibrate([0, 35, 50, 85])
    } else {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    }
  } catch {
    // Ignore unsupported hardware haptics
  }
}

export async function triggerSweepPulse(): Promise<void> {
  if (!isNative) return
  try {
    if (Platform.OS === 'android') {
      Vibration.vibrate([0, 30, 40, 30])
    } else {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    }
  } catch {
    // Ignore unsupported hardware haptics
  }
}
