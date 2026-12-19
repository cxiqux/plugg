import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useWho } from '@/auth/session';
import { AreaChart, NowBar, NowLegend, StationRow, stationRank } from '@/components/domain';
import { Banner, Big, Button, Card, EmptyState, ErrorState, Kicker, LoadingState, Muted, Row, Screen, Section, Stat } from '@/components/ui';
import { useMe } from '@/lib/api/auth';
import { messageFor } from '@/lib/api/errors';
import { useOverview } from '@/lib/api/live';
import { usePendingResidents } from '@/lib/api/memberships';
import { firstName, int, kwh, money, time } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import { can } from '@/lib/permissions';
import { fonts, palette, space } from '@/theme/tokens';

/** Tela inicial: a rede inteira do escopo, somada. Cada estação abre o detalhe na aba Estações. */
export default function Inicio() {
  const now = useNow();
  const me = useMe();
  const who = useWho();
  const overview = useOverview();
  const residents = usePendingResidents(can(who, 'residents.manage'));
  const pending = residents.data ?? 0;
  const o = overview.data;
  const stations = [...(o?.stations ?? [])].sort(stationRank);
  const network = me.data?.client?.name ?? me.data?.network.name ?? (who?.networkWide ? 'Rede inteira' : 'Suas estações');

  return (
    <Screen onRefresh={() => Promise.all([overview.refetch(), me.refetch(), can(who, 'residents.manage') ? residents.refetch() : null])}>
      <View style={styles.head}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.hello}>{me.data ? `Olá, ${firstName(me.data.fullName)}` : ' '}</Text>
          <Text style={styles.network} numberOfLines={1}>
            {network}
          </Text>
        </View>
        <Text style={styles.clock}>{time(new Date(now).toISOString())}</Text>
      </View>

      {overview.isPending ? (
        <LoadingState />
      ) : overview.error ? (
        <ErrorState message={messageFor(overview.error)} onRetry={overview.refetch} />
      ) : !o || !stations.length ? (
        <EmptyState icon="business-outline" title="Nenhuma estação no seu escopo" text="Peça ao dono da rede para incluir você numa estação." />
      ) : (
        <>
          <View style={{ gap: space.xs }}>
            <Kicker>Faturamento de hoje</Kicker>
            <Big>{money(o.day.amountCents)}</Big>
            <Muted>
              {stations.length === 1 ? '1 estação' : `${stations.length} estações`} · sessões em andamento pelo valor parcial
            </Muted>
          </View>

          <Row style={{ alignItems: 'stretch' }}>
            <Stat label="Sessões" value={int(o.day.sessions)} />
            <Stat label="Energia" value={o.day.energyWh >= 100_000 ? `${int(Math.round(o.day.energyWh / 1000))} kWh` : kwh(o.day.energyWh)} />
            <Stat label="Alertas" value={int(o.alerts.open)} />
          </Row>

          {o.alerts.criticalUnowned ? (
            <Banner
              tone="danger"
              icon="warning"
              title={o.alerts.criticalUnowned === 1 ? '1 alerta crítico sem dono' : `${o.alerts.criticalUnowned} alertas críticos sem dono`}
              text="Assuma para a equipe saber que alguém está cuidando."
              action={<Button label="Ver alertas" variant="secondary" onPress={() => router.navigate('/alertas')} style={styles.inlineButton} />}
            />
          ) : null}

          {pending ? (
            <Banner
              tone="info"
              icon="people"
              title={pending === 1 ? '1 morador aguardando aprovação' : `${pending} moradores aguardando aprovação`}
              action={<Button label="Ver pedidos" variant="secondary" onPress={() => router.push('/moradores')} style={styles.inlineButton} />}
            />
          ) : null}

          <Card>
            <Kicker>Faturamento por hora</Kicker>
            {o.day.sessions ? <AreaChart values={o.hourly.values} startHour={o.hourly.startHour} /> : <Muted>Nenhuma sessão hoje ainda.</Muted>}
          </Card>

          <Section title="Agora">
            <Card style={{ gap: space.md }}>
              <View style={styles.nowHead}>
                <Text style={styles.nowTotal}>{int(o.connectors.total)}</Text>
                <Muted style={{ fontSize: 13 }}>{o.connectors.total === 1 ? 'conector na rede' : 'conectores na rede'}</Muted>
              </View>
              <NowBar connectors={o.connectors} />
              <NowLegend connectors={o.connectors} />
            </Card>
          </Section>

          <Section
            title="Estações"
            action={
              stations.length > 1 ? (
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.navigate('/estacoes')}>
                  <Text style={styles.link}>Ver todas</Text>
                </Pressable>
              ) : undefined
            }>
            <View style={{ gap: space.sm }}>
              {stations.map((s) => (
                <StationRow key={s.id} station={s} />
              ))}
            </View>
          </Section>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  hello: { fontFamily: fonts.body, fontSize: 13, color: palette.mist },
  network: { fontFamily: fonts.display, fontSize: 20, color: palette.paper },
  clock: { fontFamily: fonts.bodyMedium, fontSize: 13, color: palette.mist },
  nowHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  nowTotal: { fontFamily: fonts.display, fontSize: 22, color: palette.paper },
  link: { fontFamily: fonts.bodyMedium, fontSize: 13, color: palette.lime },
  inlineButton: { minHeight: 40, marginTop: space.sm, alignSelf: 'flex-start' },
});
