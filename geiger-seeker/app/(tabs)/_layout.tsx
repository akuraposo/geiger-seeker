import { Tabs, useRouter } from 'expo-router'
import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Circle, Path, Rect } from 'react-native-svg'
import { INSTRUMENT_MAX_WIDTH } from '@/components/geiger/HardwarePrimitives'
import { GEIGER, TABULAR_NUMS } from '@/constants/geiger-theme'
import { triggerKeycapClick } from '@/src/haptics'

type TabBarCallbackProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0]

function TabIcon({ routeName, color }: { routeName: string; color: string }) {
  if (routeName === 'index') {
    // Reticle crosshair icon
    return (
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
        <Path
          d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"
          stroke={color}
          strokeWidth={1.8}
          strokeLinecap="round"
        />
        <Circle cx={12} cy={12} r={3.2} stroke={color} strokeWidth={1.8} />
      </Svg>
    )
  }
  if (routeName === 'radar') {
    // Radar sweep rings icon
    return (
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
        <Circle cx={12} cy={12} r={8.5} stroke={color} strokeWidth={1.8} />
        <Circle cx={12} cy={12} r={4.5} stroke={color} strokeWidth={1.6} />
        <Circle cx={12} cy={12} r={1.6} fill={color} />
        <Path d="M12 12L17.5 6.5" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
      </Svg>
    )
  }
  if (routeName === 'sentinel') {
    // Sentinel shield icon
    return (
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
        <Path
          d="M12 3.5L5.5 6.2v5.4c0 4.2 2.8 7.8 6.5 8.9 3.7-1.1 6.5-4.7 6.5-8.9V6.2L12 3.5Z"
          stroke={color}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
      </Svg>
    )
  }
  // Vault hardware archive box icon
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Rect x={4} y={5} width={16} height={4.5} rx={1} stroke={color} strokeWidth={1.8} />
      <Path d="M5.5 9.5v9a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5v-9" stroke={color} strokeWidth={1.8} />
      <Path d="M9.5 13.5h5" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  )
}

const TAB_LABELS: Record<string, string> = {
  index: 'RETICLE',
  radar: 'RADAR',
  sentinel: 'SENTINEL',
  vault: 'VAULT',
}

const TAB_HREFS = {
  index: '/(tabs)',
  radar: '/(tabs)/radar',
  sentinel: '/(tabs)/sentinel',
  vault: '/(tabs)/vault',
} as const

function HardwareTabBar({ state }: TabBarCallbackProps) {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const visibleRoutes = state.routes.filter((r) => r.name in TAB_LABELS)

  return (
    <View style={[styles.dockOuter, { paddingBottom: Math.max(insets.bottom, 6) }]}>
      <View style={styles.dockInner}>
        {visibleRoutes.map((route, idx) => {
          const isFocused = state.routes[state.index]?.key === route.key
          const label = TAB_LABELS[route.name] ?? route.name.toUpperCase()
          const iconColor = isFocused ? GEIGER.accentOrange : GEIGER.inkSecondary
          const textColor = isFocused ? GEIGER.inkPrimary : GEIGER.inkSecondary

          const onPress = () => {
            triggerKeycapClick()
            if (!isFocused && route.name in TAB_HREFS) {
              router.navigate(TAB_HREFS[route.name as keyof typeof TAB_HREFS])
            }
          }

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={label}
              style={({ pressed }) => [styles.keycap, idx > 0 && styles.keycapDivider, pressed && styles.keycapPressed]}
            >
              <View style={[styles.ledBar, { backgroundColor: isFocused ? GEIGER.accentOrange : 'transparent' }]} />
              <View style={styles.keycapInner}>
                <TabIcon routeName={route.name} color={iconColor} />
                <Text
                  style={[TABULAR_NUMS, styles.keyLabel, { color: textColor, fontWeight: isFocused ? '700' : '500' }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                >
                  {label}
                </Text>
              </View>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

export default function TabLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <HardwareTabBar {...props} />}>
      <Tabs.Screen name="index" options={{ title: 'RETICLE' }} />
      <Tabs.Screen name="radar" options={{ title: 'RADAR' }} />
      <Tabs.Screen name="sentinel" options={{ title: 'SENTINEL' }} />
      <Tabs.Screen name="vault" options={{ title: 'VAULT' }} />
    </Tabs>
  )
}

const styles = StyleSheet.create({
  dockOuter: {
    width: '100%',
    backgroundColor: GEIGER.bgKeycap,
    borderTopWidth: 1,
    borderTopColor: GEIGER.borderChassis,
    alignItems: 'center',
  },
  dockInner: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: INSTRUMENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  keycap: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  keycapDivider: {
    borderLeftWidth: 1,
    borderLeftColor: GEIGER.borderChassis,
  },
  keycapPressed: {
    backgroundColor: GEIGER.bgKeycapPressed,
  },
  ledBar: {
    width: '100%',
    height: 3.5,
  },
  keycapInner: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 10,
    paddingBottom: 6,
    paddingHorizontal: 4,
    gap: 5,
  },
  keyLabel: {
    fontSize: 10,
    letterSpacing: 0.8,
  },
})
