import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { StyleSheet, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { IconName } from '@/components/ui';
import { useBrand } from '@/theme/brand-context';
import { fonts, palette } from '@/theme/tokens';

function icon(name: IconName, active: IconName) {
  function TabIcon({ focused }: { focused: boolean; color: ColorValue }) {
    return <Ionicons name={focused ? active : name} size={22} color={focused ? palette.ink : palette.faint} />;
  }
  return TabIcon;
}

export default function TabLayout() {
  const brand = useBrand();
  // Android edge-to-edge: a barra precisa somar o espaço da navegação do sistema (3 botões).
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: palette.ink,
        tabBarInactiveTintColor: palette.faint,
        tabBarLabelStyle: { fontFamily: fonts.bodyMedium, fontSize: 11 },
        tabBarStyle: {
          backgroundColor: palette.surface,
          borderTopColor: palette.line,
          height: 64 + insets.bottom,
          paddingTop: 6,
          paddingBottom: Math.max(insets.bottom, 6),
        },
      }}>
      <Tabs.Screen name="mapa" options={{ title: 'Mapa', tabBarIcon: icon('map-outline', 'map') }} />
      <Tabs.Screen name="carteira" options={{ title: 'Carteira', tabBarIcon: icon('wallet-outline', 'wallet') }} />
      <Tabs.Screen
        name="recarregar"
        options={{
          title: 'Recarregar',
          tabBarIcon: () => (
            <View style={[styles.scan, { backgroundColor: brand.primaryColor }]}>
              <Ionicons name="qr-code" size={22} color={palette.ink} />
            </View>
          ),
        }}
      />
      <Tabs.Screen name="historico" options={{ title: 'Histórico', tabBarIcon: icon('time-outline', 'time') }} />
      <Tabs.Screen name="conta" options={{ title: 'Conta', tabBarIcon: icon('person-outline', 'person') }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  scan: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -18,
    borderWidth: 3,
    borderColor: palette.surface,
  },
});
