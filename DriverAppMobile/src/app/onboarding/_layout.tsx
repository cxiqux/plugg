import { Stack } from 'expo-router';

import { fonts, palette } from '@/theme/tokens';

/** Etapas opcionais depois do primeiro acesso: endereço (com condomínio) e veículo. */
export default function OnboardingLayout() {
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: palette.paper },
        headerTitleStyle: { fontFamily: fonts.displaySemi, fontSize: 16, color: palette.ink },
        headerTintColor: palette.ink,
        headerBackVisible: false,
        gestureEnabled: false,
        contentStyle: { backgroundColor: palette.paper },
      }}>
      <Stack.Screen name="endereco" options={{ title: 'Seu endereço' }} />
      <Stack.Screen name="veiculo" options={{ title: 'Seu veículo' }} />
    </Stack>
  );
}
