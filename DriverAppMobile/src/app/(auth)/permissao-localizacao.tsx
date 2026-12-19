import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Body, Button, Muted, Screen, Title } from '@/components/ui';
import { grantConsent } from '@/lib/api/drivers';
import { queryClient } from '@/lib/api/query';
import { config } from '@/lib/config';
import { ensureForegroundPermission } from '@/lib/location';
import { useBrand } from '@/theme/brand-context';
import { palette, radius, space } from '@/theme/tokens';

/** Localização só com o app em uso, com o motivo explicado antes do pedido (RN-M1-09). */
export default function LocationPermission() {
  const brand = useBrand();
  const [asking, setAsking] = useState(false);

  async function allow() {
    setAsking(true);
    const granted = await ensureForegroundPermission(true).catch(() => false);
    if (granted) {
      // Consentimento LGPD da finalidade "localização" (melhor esforço: não trava a entrada).
      await grantConsent('location', config.termsVersion).catch(() => undefined);
      await queryClient.invalidateQueries({ queryKey: ['locationPermission'] });
      await queryClient.invalidateQueries({ queryKey: ['myCoords'] });
    }
    router.replace('/mapa');
  }

  return (
    <Screen edges={['top', 'bottom']} contentStyle={styles.content}>
      <View style={{ gap: space.xl }}>
        <View style={[styles.icon, { backgroundColor: brand.primaryColor }]}>
          <Ionicons name="location" size={34} color={palette.ink} />
        </View>
        <Title>Eletropostos perto de você</Title>
        <Body>
          Usamos a sua localização só com o app aberto, para mostrar os carregadores próximos e a distância até eles.
        </Body>
        <Muted>Não guardamos o seu trajeto e não acompanhamos você em segundo plano. Dá para mudar isso a qualquer momento nos ajustes do celular.</Muted>
      </View>
      <View style={{ gap: space.sm }}>
        <Button label={asking ? 'Aguardando…' : 'Permitir localização'} disabled={asking} onPress={allow} />
        <Button label="Agora não" variant="ghost" onPress={() => router.replace('/mapa')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, minHeight: 600, justifyContent: 'space-between', paddingTop: space.xxxl, paddingBottom: space.xl },
  icon: { width: 72, height: 72, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center' },
});
