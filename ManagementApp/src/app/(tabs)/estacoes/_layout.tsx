import { Stack } from 'expo-router';

import { fonts, palette } from '@/theme/tokens';

/**
 * A lista fica sempre por baixo do detalhe, mesmo quando a estação é aberta pelo Início ou por um
 * alerta: o voltar leva à lista, e a aba não fica presa no detalhe da última estação aberta.
 */
export const unstable_settings = { anchor: 'index' };

/** Aba Estações: lista → detalhe da estação, sem esconder o menu inferior. */
export default function EstacoesLayout() {
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: palette.ink },
        headerTitleStyle: { fontFamily: fonts.displaySemi, fontSize: 16, color: palette.paper },
        headerTintColor: palette.paper,
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: palette.ink },
      }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="[id]" options={{ title: 'Estação' }} />
    </Stack>
  );
}
