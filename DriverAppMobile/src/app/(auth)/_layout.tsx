import { Stack } from 'expo-router';

import { fonts, palette } from '@/theme/tokens';

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: palette.paper },
        headerTitleStyle: { fontFamily: fonts.displaySemi, fontSize: 16 },
        headerTintColor: palette.ink,
        headerBackButtonDisplayMode: 'minimal',
        headerTitle: '',
        contentStyle: { backgroundColor: palette.paper },
      }}>
      <Stack.Screen name="boas-vindas" options={{ headerShown: false }} />
      <Stack.Screen name="permissao-localizacao" options={{ headerShown: false }} />
    </Stack>
  );
}
