import { PortalHost } from '@rn-primitives/portal'
import { useFonts } from 'expo-font'
import {
  addNotificationResponseReceivedListener,
  getLastNotificationResponseAsync,
  NotificationResponse,
  setNotificationHandler,
} from 'expo-notifications'
import { Stack, useRouter } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect } from 'react'
import { Platform, View } from 'react-native'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { AppSplashController } from '@/components/app-splash-controller'
import { GeigerToastBanner } from '@/components/geiger/HardwarePrimitives'
import { GEIGER } from '@/constants/geiger-theme'
import { useGeigerStore } from '@/src/geiger-store'

SplashScreen.preventAutoHideAsync().catch(() => undefined)

if (Platform.OS !== 'web') {
  setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  })
}

function NotificationDeepLinkBridge() {
  const router = useRouter()
  const { setActiveMint } = useGeigerStore()

  useEffect(() => {
    if (Platform.OS === 'web') return

    const handleResponse = (response: NotificationResponse | null) => {
      const mint = response?.notification?.request?.content?.data?.mint
      if (typeof mint === 'string' && mint.trim()) {
        setActiveMint(mint.trim())
        router.navigate('/(tabs)')
      }
    }

    getLastNotificationResponseAsync()
      .then(handleResponse)
      .catch(() => undefined)

    const sub = addNotificationResponseReceivedListener(handleResponse)
    return () => {
      sub.remove()
    }
  }, [router, setActiveMint])

  return null
}

export default function RootLayout() {
  const [loaded] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  })

  const onLayoutRootView = useCallback(async () => {
    if (loaded) {
      await SplashScreen.hideAsync().catch(() => undefined)
    }
  }, [loaded])

  if (!loaded) {
    return null
  }

  return (
    <View style={{ flex: 1, backgroundColor: GEIGER.bgChassis }} onLayout={onLayoutRootView}>
      <AppProviders>
        <AppSplashController />
        <NotificationDeepLinkBridge />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: GEIGER.bgChassis } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="+not-found" />
        </Stack>
        <GeigerToastBanner />
        <StatusBar style="dark" />
      </AppProviders>
      <PortalHost />
    </View>
  )
}
