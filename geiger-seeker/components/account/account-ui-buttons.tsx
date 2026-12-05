import { AppButton } from '@/components/app-button'
import { useRouter } from 'expo-router'
import { View } from 'react-native'

export function AccountUiButtons() {
  const router = useRouter()
  return (
    <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
      <AppButton onPressIn={() => router.navigate('/(tabs)/vault')}>Airdrop</AppButton>
      <AppButton onPressIn={() => router.navigate('/(tabs)/vault')}>Send</AppButton>
      <AppButton onPressIn={() => router.navigate('/(tabs)/vault')}>Receive</AppButton>
    </View>
  )
}
