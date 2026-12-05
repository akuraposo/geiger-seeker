import React from 'react'
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import { GEIGER, TABULAR_NUMS } from '@/constants/geiger-theme'
import { DEFAULT_ATTRIBUTION } from '@/src/geiger-api'

interface CoinGeckoFooterProps {
  prefix?: string
  url?: string
}

export function CoinGeckoFooter({ prefix, url = DEFAULT_ATTRIBUTION.url }: CoinGeckoFooterProps) {
  const label = prefix ? `${prefix} · Powered by CoinGecko ↗` : 'Powered by CoinGecko ↗'

  return (
    <View style={styles.container}>
      <Pressable
        onPress={() => Linking.openURL(url).catch(() => undefined)}
        style={({ pressed }) => [styles.pill, pressed && styles.pillPressed]}
        accessibilityRole="link"
        accessibilityLabel="Powered by CoinGecko"
      >
        <View style={styles.dot} />
        <Text style={[TABULAR_NUMS, styles.label]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
          {label}
        </Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    width: '100%',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    maxWidth: '100%',
    backgroundColor: GEIGER.bgTrack,
    borderWidth: 1,
    borderColor: GEIGER.borderChassis,
    borderRadius: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  pillPressed: {
    backgroundColor: GEIGER.bgKeycapPressed,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    flexShrink: 0,
    backgroundColor: '#8DC63F',
  },
  label: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.4,
    color: GEIGER.inkPrimary,
    flexShrink: 1,
  },
})
