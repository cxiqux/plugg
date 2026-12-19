import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { AreaChart, CondoTag, ConnectorPill, NowBar, NowLegend, connectorLine, connectorTitle } from '@/components/domain';
import { Banner, Big, Button, Card, ErrorState, Kicker, ListRow, LoadingState, Muted, Row, Screen, Section, Stat } from '@/components/ui';
import { useAlerts } from '@/lib/api/alerts';
import { messageFor } from '@/lib/api/errors';
import { useDaySessions, useStationLive } from '@/lib/api/live';
import type { ConnectorBuckets, LiveConnector, Session } from '@/lib/api/types';
import { int, kwh, money, spHour, time } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import { connectorStatusBucket, connectorStatusOrder } from '@/lib/labels';
import { space } from '@/theme/tokens';

/** Faturamento por hora de início da sessão, da primeira hora com recarga até agora. */
function hourly(sessions: Session[], now: number) {
  const nowHour = spHour(new Date(now));
  const first = sessions.reduce((min, s) => Math.min(min, spHour(s.createdAt)), nowHour);
  const startHour = Math.min(first, Math.max(0, nowHour - 3));
  const values = Array.from({ length: nowHour - startHour + 1 }, () => 0);
  for (const s of sessions) {
    const i = spHour(s.createdAt) - startHour;
    if (i >= 0 && i < values.length) values[i]! += s.amountCents;
  }
  return { startHour, values };
}

/** O que pede atenção primeiro: offline, falha, parado, carregando, livre, indisponível. */
function rank(c: LiveConnector) {
  if (c.charger && !c.charger.online) return -1;
  return connectorStatusOrder.indexOf(c.status);
}

/** Mesmos buckets da tela inicial (offline conta como fora; reservado fica de fora). */
function buckets(list: LiveConnector[]): ConnectorBuckets {
  const b: ConnectorBuckets = { total: list.length, charging: 0, available: 0, down: 0 };
  for (const c of list) {
    const bucket = c.charger?.online === false ? 'down' : connectorStatusBucket[c.status];
    if (bucket === 'busy') b.charging++;
    else if (bucket === 'available') b.available++;
    else if (bucket === 'down') b.down++;
  }
  return b;
}

/** Detalhe da estação: números do dia, agora e os conectores, dentro da aba Estações. */
export default function Estacao() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const now = useNow();
  const live = useStationLive(id);
  const day = useDaySessions(id);
  const alerts = useAlerts({ status: 'active', stationId: id });

  const chart = useMemo(() => hourly(day.data ?? [], now), [day.data, now]);
  const critical = alerts.data?.filter((a) => a.severity === 'critical' && a.status === 'open') ?? [];
  const connectors = [...(live.data?.connectors ?? [])].sort((a, b) => rank(a) - rank(b) || a.publicCode.localeCompare(b.publicCode));
  const counts = buckets(connectors);

  return (
    <Screen edges={[]} onRefresh={() => Promise.all([live.refetch(), day.refetch(), alerts.refetch()])}>
      <Stack.Screen options={{ title: live.data?.station.name ?? 'Estação' }} />
      {live.isPending ? (
        <LoadingState />
      ) : live.error ? (
        <ErrorState message={messageFor(live.error)} onRetry={live.refetch} />
      ) : live.data ? (
        <>
          <View style={{ gap: space.xs }}>
            <Muted numberOfLines={1}>{live.data.station.address}</Muted>
            <View style={{ marginBottom: space.sm }}>
              <CondoTag station={live.data.station} />
            </View>
            <Kicker>Faturamento de hoje</Kicker>
            <Big>{money(live.data.day.amountCents)}</Big>
            <Muted>Até {time(new Date(now).toISOString())}, com as sessões em andamento pelo valor parcial.</Muted>
          </View>

          <Row style={{ alignItems: 'stretch' }}>
            <Stat label="Sessões" value={int(live.data.day.sessions)} />
            <Stat label="Energia" value={live.data.day.energyWh >= 100_000 ? `${int(Math.round(live.data.day.energyWh / 1000))} kWh` : kwh(live.data.day.energyWh)} />
            <Stat label="Alertas" value={int(live.data.openAlerts)} />
          </Row>

          {critical.length ? (
            <Banner
              tone="danger"
              icon="warning"
              title={critical.length === 1 ? '1 alerta crítico sem dono' : `${critical.length} alertas críticos sem dono`}
              text={critical[0]!.title}
              action={<Button label="Ver alertas" variant="secondary" onPress={() => router.navigate('/alertas')} style={styles.inlineButton} />}
            />
          ) : null}

          <Card>
            <Kicker>Faturamento por hora</Kicker>
            {day.data && day.data.length ? <AreaChart values={chart.values} startHour={chart.startHour} /> : <Muted>Nenhuma sessão hoje ainda.</Muted>}
          </Card>

          <Button label="Sessões e faturamento do dia" variant="secondary" icon="receipt-outline" href={{ pathname: '/dia', params: { stationId: id } }} />

          <Section title="Agora">
            <Card style={{ gap: space.md }}>
              <NowBar connectors={counts} />
              <NowLegend connectors={counts} />
            </Card>
          </Section>

          <Section title={connectors.length === 1 ? '1 conector' : `${connectors.length} conectores`}>
            <View style={{ gap: space.sm }}>
              {connectors.map((c) => (
                <ListRow
                  key={c.id}
                  title={connectorTitle(c)}
                  subtitle={connectorLine(c, now)}
                  right={<ConnectorPill connector={c} />}
                  href={{ pathname: '/conector/[id]', params: { id: c.id, stationId: c.stationId } }}
                />
              ))}
            </View>
          </Section>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  inlineButton: { minHeight: 40, marginTop: space.sm, alignSelf: 'flex-start' },
});
