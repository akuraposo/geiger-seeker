import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'
import { GEIGER, getRiskColor, RiskLevel, TABULAR_NUMS } from '@/constants/geiger-theme'
import { useGeigerStore } from '@/src/geiger-store'

export const INSTRUMENT_MAX_WIDTH = 480

export function GeigerSignalMark({ size = 18 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={2.4} fill={GEIGER.accentOrange} />
      <Path
        d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8"
        stroke={GEIGER.accentOrange}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  )
}

export function LedDot({ color, size = 7 }: { color: string; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
      }}
    />
  )
}

export function RiskBadge({ level, score, dark = false }: { level: RiskLevel; score: number; dark?: boolean }) {
  const color = getRiskColor(level)
  return (
    <View
      style={[
        styles.riskBadge,
        dark
          ? {
              backgroundColor: 'rgba(18, 19, 22, 0.9)',
              borderColor: color,
            }
          : {
              backgroundColor: GEIGER.bgChassis,
              borderColor: GEIGER.borderChassis,
            },
      ]}
    >
      <LedDot color={color} size={7} />
      <Text style={[TABULAR_NUMS, styles.riskBadgeText, { color: dark ? color : GEIGER.inkPrimary }]} numberOfLines={1}>
        {level} {Math.round(score)}
      </Text>
    </View>
  )
}

export function GeigerToastBanner() {
  const { toast, dismissToast } = useGeigerStore()
  if (!toast) return null

  const ledColor =
    toast.level === 'hazard'
      ? GEIGER.ledHazard
      : toast.level === 'caution'
        ? GEIGER.ledCaution
        : toast.level === 'clean'
          ? GEIGER.ledClean
          : GEIGER.accentOrange

  return (
    <Pressable onPress={dismissToast} style={styles.toastWrap}>
      <View style={[styles.toastCard, { borderColor: ledColor }]}>
        <LedDot color={ledColor} size={8} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[TABULAR_NUMS, styles.toastTitle]} numberOfLines={1}>
            {toast.title}
          </Text>
          {toast.body ? (
            <Text style={styles.toastBody} numberOfLines={2}>
              {toast.body}
            </Text>
          ) : null}
        </View>
        <Text style={[TABULAR_NUMS, styles.toastDismiss]}>×</Text>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  riskBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 6,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  riskBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  toastWrap: {
    position: 'absolute',
    top: 48,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    alignItems: 'center',
    zIndex: 100,
  },
  toastCard: {
    width: '100%',
    maxWidth: INSTRUMENT_MAX_WIDTH - 32,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: GEIGER.bgOled,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  toastTitle: {
    color: GEIGER.inkOledPrimary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  toastBody: {
    color: GEIGER.inkOledSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  toastDismiss: {
    color: GEIGER.inkOledSecondary,
    fontSize: 18,
    paddingLeft: 6,
  },
})
