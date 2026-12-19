import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { CondoBadge, ConnectorBadge, connectorLabel, connectorSpeed, PlugIcon } from '@/components/domain';
import { StationMap } from '@/components/station-map';
import { Button, Card, ErrorState, Heading, KeyValue, ListRow, LoadingState, Muted, Screen, Section } from '@/components/ui';
import { useStation } from '@/lib/api/charging';
import { messageFor } from '@/lib/api/errors';
import type { Connector } from '@/lib/api/types';
import { duration, kw, money } from '@/lib/format';
import { distanceMeters, useMyCoords } from '@/lib/location';
import { openRoute } from '@/lib/route-apps';
import { fonts, palette, space } from '@/theme/tokens';

/** Conectores com a mesma corrente e a mesma tarifa dividem um card de preço; a ordem é a da lista. */
function groupByTariff(connectors: Connector[]): Connector[][] {
  const groups = new Map<string, Connector[]>();
  for (const c of connectors) {
    const t = c.tariff;
    const key = [c.current, t.kwhCents, t.minuteCents, t.sessionCents, t.idleCents, t.idleGraceSec, t.idleCapCents].join('|');
    const group = groups.get(key);
    if (group) group.push(c);
    else groups.set(key, [c]);
  }
  return [...groups.values()];
}

/** GET /v1/stations/{id}: conectores com status ao vivo e tarifa vigente de cada um. */
export default function StationDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const station = useStation(id);
  const coords = useMyCoords();

  if (station.isPending) {
    return (
      <Screen edges={[]}>
        <LoadingState />
      </Screen>
    );
  }
  if (station.isError || !station.data) {
    return (
      <Screen edges={[]}>
        <ErrorState message={messageFor(station.error)} onRetry={() => station.refetch()} />
      </Screen>
    );
  }

  const s = station.data;
  const me = coords.data ?? null;
  const meters = me ? distanceMeters(me, s.location) : null;
  const priceGroups = groupByTariff(s.connectors);

  return (
    <Screen edges={[]} onRefresh={() => station.refetch()}>
      <Stack.Screen options={{ title: s.name }} />
      <StationMap stations={[s]} selectedId={s.id} height={180} />
      <View style={{ gap: 4 }}>
        <Text style={styles.name}>{s.name}</Text>
        <Muted>{s.address}</Muted>
        {s.access === 'private' && (
          <View style={styles.meta}>
            <CondoBadge access={s.access} />
            {s.clientName ? <Muted>{s.clientName} · exclusivo para moradores</Muted> : null}
          </View>
        )}
        <View style={styles.meta}>
          {s.openingHours ? (
            <>
              <Ionicons name="time-outline" size={14} color={palette.muted} />
              <Muted>{s.openingHours}</Muted>
            </>
          ) : null}
          {meters != null ? (
            <>
              <Ionicons name="navigate-outline" size={14} color={palette.muted} />
              <Muted>{meters < 1000 ? `${meters} m` : `${(meters / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`}</Muted>
            </>
          ) : null}
        </View>
      </View>
      <Button label="Traçar rota" icon="navigate" variant="outline" onPress={() => openRoute({ ...s.location, label: s.name })} />

      <Section title="Conectores">
        <Card style={{ paddingVertical: space.sm, gap: 0 }}>
          {s.connectors.map((c) => {
            const usable = c.available && c.compatible !== false;
            return (
              <ListRow
                key={c.id}
                title={`${c.publicCode} · ${connectorSpeed[c.standard]}`}
                subtitle={`${connectorLabel[c.standard]} · até ${kw(c.powerW)} · ${money(c.tariff.kwhCents)}/kWh${c.compatible === false ? ' · não serve no seu veículo' : ''}`}
                right={<ConnectorBadge status={c.status} />}
                onPress={usable ? () => router.push({ pathname: '/recarga/iniciar', params: { code: c.publicCode, canal: 'map' } }) : undefined}
                chevron={usable}
              />
            );
          })}
        </Card>
        <Muted>Toque num conector livre para iniciar. Também dá para escanear o QR no carregador.</Muted>
      </Section>

      {priceGroups.length > 0 && (
        <Section title={priceGroups.length > 1 ? 'Preços' : 'Preço'}>
          {priceGroups.map((group) => {
            const t = group[0].tariff;
            return (
              <Card key={group[0].id}>
                <View style={styles.priceHead}>
                  <PlugIcon current={group[0].current} />
                  <View style={{ flex: 1 }}>
                    <Heading>{money(t.kwhCents)} por kWh</Heading>
                    <Muted>{group.map((c) => `${c.publicCode} · ${connectorSpeed[c.standard]}`).join(', ')}</Muted>
                  </View>
                </View>
                {t.minuteCents > 0 && <KeyValue label="Por minuto" value={money(t.minuteCents)} />}
                {t.sessionCents > 0 && <KeyValue label="Taxa por sessão" value={money(t.sessionCents)} />}
                <KeyValue label="Ociosidade após a carga" value={`${money(t.idleCents)}/min`} />
                <KeyValue label="Tolerância" value={duration(t.idleGraceSec)} />
                <KeyValue label="Teto de ociosidade" value={t.idleCapCents > 0 ? money(t.idleCapCents) : 'Sem teto'} />
              </Card>
            );
          })}
          <Muted>Preços definidos pelo operador.</Muted>
        </Section>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontFamily: fonts.display, fontSize: 24, color: palette.ink, letterSpacing: -0.4 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  priceHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
