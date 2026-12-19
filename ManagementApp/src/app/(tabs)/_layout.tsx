import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, Tabs } from 'expo-router';
import { type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSession } from '@/auth/session';
import type { IconName } from '@/components/ui';
import { useAlerts } from '@/lib/api/alerts';
import { fonts, palette } from '@/theme/tokens';

function icon(name: IconName, active: IconName) {
  function TabIcon({ focused }: { focused: boolean; color: ColorValue }) {
    return <Ionicons name={focused ? active : name} size={22} color={focused ? palette.lime : palette.mist} />;
  }
  return TabIcon;
}

export default function TabLayout() {
  const { status } = useSession();
  const insets = useSafeAreaInsets();
  const alerts = useAlerts({ status: 'active' });
  // Badge: alertas sem dono (abertos).
  const unowned = alerts.data?.filter((a) => a.status === 'open').length ?? 0;

  if (status !== 'signedIn') return <Redirect href="/entrar" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: palette.lime,
        tabBarInactiveTintColor: palette.mist,
        tabBarLabelStyle: { fontFamily: fonts.bodyMedium, fontSize: 11 },
        sceneStyle: { backgroundColor: palette.ink },
        tabBarStyle: {
          backgroundColor: palette.ink2,
          borderTopColor: palette.line,
          height: 64 + insets.bottom,
          paddingTop: 6,
          paddingBottom: Math.max(insets.bottom, 6),
        },
      }}>
      <Tabs.Screen name="inicio" options={{ title: 'Início', tabBarIcon: icon('grid-outline', 'grid') }} />
      {/*
        Pilha própria: o detalhe da estação abre aqui dentro e o menu continua visível. Ao sair da aba,
        a pilha volta para a lista; tocar em Estações mostra a lista, não a última estação aberta.
      */}
      <Tabs.Screen
        name="estacoes"
        options={{ title: 'Estações', tabBarIcon: icon('business-outline', 'business'), popToTopOnBlur: true }}
      />
      <Tabs.Screen
        name="alertas"
        options={{
          title: 'Alertas',
          tabBarIcon: icon('notifications-outline', 'notifications'),
          tabBarBadge: unowned > 0 ? unowned : undefined,
          tabBarBadgeStyle: { backgroundColor: palette.danger, color: palette.ink, fontFamily: fonts.bodyBold, fontSize: 11 },
        }}
      />
      <Tabs.Screen name="conta" options={{ title: 'Conta', tabBarIcon: icon('person-outline', 'person') }} />
    </Tabs>
  );
}
