import Ionicons from '@expo/vector-icons/Ionicons';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { Sora_600SemiBold, Sora_700Bold } from '@expo-google-fonts/sora';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { QueryClientProvider } from '@tanstack/react-query';

import { SessionProvider, useSession } from '@/auth/session';
import { queryClient, useAppFocusManager } from '@/lib/api/query';
import { BrandProvider } from '@/theme/brand-context';
import { fonts, palette } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  // Ionicons antes da splash: os pinos do mapa no Android viram imagem e precisam do ícone já carregado.
  const [loaded] = useFonts({ ...Ionicons.font, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Sora_600SemiBold, Sora_700Bold });

  return (
    <SafeAreaProvider>
      <BrandProvider>
        <QueryClientProvider client={queryClient}>
          <SessionProvider>
            <RootStack fontsLoaded={loaded} />
          </SessionProvider>
        </QueryClientProvider>
      </BrandProvider>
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
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShadowVisible: false,
          headerStyle: { backgroundColor: palette.paper },
          headerTitleStyle: { fontFamily: fonts.displaySemi, fontSize: 16, color: palette.ink },
          headerTintColor: palette.ink,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: palette.paper },
        }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="estacao/[id]" options={{ title: 'Estação' }} />
        <Stack.Screen name="recarga/iniciar" options={{ title: 'Iniciar recarga' }} />
        <Stack.Screen name="recarga/[id]" options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="recibo/[id]" options={{ title: 'Recibo' }} />
        <Stack.Screen name="carteira/pix" options={{ title: 'Adicionar saldo' }} />
        <Stack.Screen name="carteira/cartoes" options={{ title: 'Cartões' }} />
        <Stack.Screen name="carteira/cupom" options={{ title: 'Cupom', presentation: 'modal' }} />
        <Stack.Screen name="conta/dados" options={{ title: 'Dados pessoais' }} />
        <Stack.Screen name="conta/veiculos" options={{ title: 'Veículos' }} />
        <Stack.Screen name="conta/veiculo-novo" options={{ title: 'Novo veículo' }} />
        <Stack.Screen name="conta/enderecos" options={{ title: 'Endereços' }} />
        <Stack.Screen name="conta/endereco" options={{ title: 'Endereço' }} />
        <Stack.Screen name="conta/condominios" options={{ title: 'Condomínios' }} />
        <Stack.Screen name="conta/contato" options={{ title: 'Contato' }} />
        <Stack.Screen name="conta/privacidade" options={{ title: 'Privacidade e segurança' }} />
        <Stack.Screen name="conta/excluir" options={{ title: 'Excluir conta' }} />
        <Stack.Screen name="ajuda/index" options={{ title: 'Ajuda' }} />
        <Stack.Screen name="ajuda/novo" options={{ title: 'Novo chamado' }} />
        <Stack.Screen name="ajuda/[id]" options={{ title: 'Chamado' }} />
        <Stack.Screen name="verificar" options={{ title: 'Confirme que é você', presentation: 'modal' }} />
      </Stack>
    </>
  );
}
