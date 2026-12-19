import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useWho } from '@/auth/session';
import { SeverityPill } from '@/components/domain';
import { Badge, Banner, Button, Card, Chip, EmptyState, ErrorState, LoadingState, Muted, Row, Screen, Title } from '@/components/ui';
import { assumeAlert, useAlerts } from '@/lib/api/alerts';
import { messageFor } from '@/lib/api/errors';
import { useStations } from '@/lib/api/live';
import { invalidateOperation } from '@/lib/api/query';
import type { Alert } from '@/lib/api/types';
import { firstName, relative } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import { alertKindLabel } from '@/lib/labels';
import { can } from '@/lib/permissions';
import { fonts, palette, space } from '@/theme/tokens';

export default function Alertas() {
  const now = useNow();
  const who = useWho();
  const stations = useStations();
  const [tab, setTab] = useState<'active' | 'resolved'>('active');
  const [stationId, setStationId] = useState<string | undefined>(undefined);
  const alerts = useAlerts({ status: tab, stationId });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function assume(a: Alert) {
    setBusyId(a.id);
    setError(null);
    try {
      await assumeAlert(a.id);
      invalidateOperation();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Screen onRefresh={alerts.refetch}>
      <Title>Alertas</Title>
      <Muted>Carregador sem heartbeat há 5 min, conector em falha e carro parado depois da tolerância. O crítico só fecha quando alguém resolve.</Muted>

      <Row style={{ flexWrap: 'wrap' }}>
        <Chip label="Em aberto" active={tab === 'active'} onPress={() => setTab('active')} />
        <Chip label="Resolvidos" active={tab === 'resolved'} onPress={() => setTab('resolved')} />
      </Row>

      {stations.data && stations.data.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }} style={{ marginHorizontal: -space.xl, flexGrow: 0 }}>
          <View style={{ width: space.xl - space.sm }} />
          <Chip label="Todas as estações" icon="business-outline" active={!stationId} onPress={() => setStationId(undefined)} />
          {stations.data.map((s) => (
            <Chip key={s.id} label={s.name} active={stationId === s.id} onPress={() => setStationId(s.id)} />
          ))}
          <View style={{ width: space.xl - space.sm }} />
        </ScrollView>
      ) : null}

      {error ? <Banner tone="danger" icon="alert-circle" title="Não deu certo" text={error} /> : null}

      {alerts.isPending ? (
        <LoadingState />
      ) : alerts.error ? (
        <ErrorState message={messageFor(alerts.error)} onRetry={alerts.refetch} />
      ) : !alerts.data?.length ? (
        <EmptyState
          icon={tab === 'active' ? 'checkmark-circle-outline' : 'archive-outline'}
          title={tab === 'active' ? 'Nenhum alerta em aberto' : 'Nenhum alerta resolvido'}
          text={tab === 'active' ? 'A rede do seu escopo está sem pendências.' : undefined}
        />
      ) : (
        <View style={{ gap: space.md }}>
          {alerts.data.map((a) => {
            const manage = can(who, 'alerts.manage', { stationId: a.stationId }) && a.status !== 'resolved';
            return (
              <Card key={a.id} style={{ gap: space.sm }}>
                <Row style={{ alignItems: 'flex-start' }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.title}>{a.title}</Text>
                    <Muted style={{ fontSize: 13 }}>
                      {alertKindLabel[a.kind]} · {a.stationName ?? 'Estação'} · aberto {relative(a.createdAt, now)}
                    </Muted>
                  </View>
                  <SeverityPill severity={a.severity} />
                </Row>

                {a.status === 'resolved' ? (
                  <Muted style={{ fontSize: 13 }}>
                    {a.resolutionNote
                      ? `Resolvido por ${a.owner?.name ?? 'alguém da equipe'} ${relative(a.resolvedAt, now)}: ${a.resolutionNote}`
                      : `Fechou sozinho ${relative(a.resolvedAt, now)}, quando a condição sumiu.`}
                  </Muted>
                ) : (
                  <Row style={{ flexWrap: 'wrap' }}>
                    {a.status === 'assumed' && a.owner ? (
                      <Badge tone="info" label={`Com ${firstName(a.owner.name) || 'alguém'} · ${relative(a.assumedAt, now)}`} />
                    ) : (
                      <Badge tone="warning" label="Sem dono" />
                    )}
                    {a.conditionCleared ? <Badge tone="success" label="Condição normalizou" /> : null}
                  </Row>
                )}
                {a.conditionCleared && a.status !== 'resolved' ? <Muted style={{ fontSize: 12 }}>A condição sumiu, mas alerta crítico só fecha quando alguém resolve.</Muted> : null}

                <Row style={{ flexWrap: 'wrap' }}>
                  {manage && a.status === 'open' ? (
                    <Button label="Assumir" icon="hand-left-outline" onPress={() => assume(a)} loading={busyId === a.id} style={styles.action} />
                  ) : null}
                  {manage ? (
                    <Button
                      label="Resolver"
                      variant="secondary"
                      icon="checkmark-done"
                      style={styles.action}
                      onPress={() =>
                        router.push({
                          pathname: '/resolver-alerta',
                          params: { id: a.id, title: a.title, critical: a.severity === 'critical' && !a.conditionCleared ? '1' : '' },
                        })
                      }
                    />
                  ) : null}
                  {a.sessionId ? (
                    <Button label="Sessão" variant="ghost" icon="open-outline" style={styles.action} href={{ pathname: '/sessao/[id]', params: { id: a.sessionId } }} />
                  ) : a.connectorId ? (
                    <Button
                      label="Conector"
                      variant="ghost"
                      icon="open-outline"
                      style={styles.action}
                      href={{ pathname: '/conector/[id]', params: { id: a.connectorId, stationId: a.stationId } }}
                    />
                  ) : (
                    <Button
                      label="Estação"
                      variant="ghost"
                      icon="open-outline"
                      style={styles.action}
                      onPress={() => router.navigate({ pathname: '/estacoes/[id]', params: { id: a.stationId } })}
                    />
                  )}
                </Row>
              </Card>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.bodyMedium, fontSize: 15, lineHeight: 20, color: palette.paper },
  action: { minHeight: 42, paddingHorizontal: space.md },
});
