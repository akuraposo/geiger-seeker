import { PropsWithChildren } from 'react'
import { DefaultTheme, ThemeProvider } from 'expo-router'
import { GEIGER } from '@/constants/geiger-theme'

const GeigerTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: GEIGER.accentOrange,
    background: GEIGER.bgChassis,
    card: GEIGER.bgKeycap,
    text: GEIGER.inkPrimary,
    border: GEIGER.borderChassis,
    notification: GEIGER.accentOrange,
  },
}

export function useAppTheme() {
  return {
    colorScheme: 'light' as const,
    isDark: false,
    theme: GeigerTheme,
  }
}

export function AppTheme({ children }: PropsWithChildren) {
  return <ThemeProvider value={GeigerTheme}>{children}</ThemeProvider>
}
