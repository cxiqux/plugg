import Ionicons from '@expo/vector-icons/Ionicons';
import { Roboto_400Regular, Roboto_500Medium, Roboto_700Bold } from '@expo-google-fonts/roboto';
import { Sora_600SemiBold, Sora_700Bold } from '@expo-google-fonts/sora';
import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SessionProvider, useSession } from '@/auth/session';
import { queryClient, useAppFocusManager } from '@/lib/api/query';
import { fonts, palette } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded] = useFonts({ ...Ionicons.font, Roboto_400Regular, Roboto_500Medium, Roboto_700Bold, Sora_600SemiBold, Sora_700Bold });
  return (
    <SafeAreaProvider style={{ backgroundColor: palette.ink }}>
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <RootStack fontsLoaded={loaded} />
        </SessionProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

/** Segura o splash até as fontes carregarem e a sessão salva ser restaurada. */
function RootStack({ fontsLoaded }: { fontsLoaded: boolean }) {
  const { status } = useSession();
  const ready = fontsLoaded && status !== 'loading';
  useAppFocusManager();

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <>
      <StatusBar style="light" />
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
        <Stack.Screen name="entrar" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="conector/[id]" options={{ title: 'Conector' }} />
        <Stack.Screen name="sessao/[id]" options={{ title: 'Sessão' }} />
        <Stack.Screen name="dia" options={{ title: 'Faturamento do dia' }} />
        <Stack.Screen name="moradores" options={{ title: 'Moradores' }} />
        <Stack.Screen name="comando" options={{ title: 'Comando', presentation: 'modal' }} />
        <Stack.Screen name="estorno" options={{ title: 'Estornar sessão', presentation: 'modal' }} />
        <Stack.Screen name="resolver-alerta" options={{ title: 'Resolver alerta', presentation: 'modal' }} />
        <Stack.Screen name="recusar-morador" options={{ title: 'Recusar pedido', presentation: 'modal' }} />
      </Stack>
    </>
  );
}
