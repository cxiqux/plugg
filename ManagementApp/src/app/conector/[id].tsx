import { router, Stack, useLocalSearchParams, type Href } from 'expo-router';
import { View } from 'react-native';

import { useWho } from '@/auth/session';
import { ConnectorPill, connectorLine, connectorTitle } from '@/components/domain';
import { Badge, Button, Callout, Card, EmptyState, ErrorState, Heading, KeyValue, Kicker, ListRow, LoadingState, Muted, Row, Screen, Section } from '@/components/ui';
import { useChargerCommands } from '@/lib/api/commands';
import { messageFor } from '@/lib/api/errors';
import { useStationLive } from '@/lib/api/live';
import type { CommandName, LiveConnector } from '@/lib/api/types';
import { duration, kw, kwh, money, pct, relative } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import { commandLabel, commandStatusLabel, commandStatusTone, currentLabel, ocppResultLabel, standardLabel } from '@/lib/labels';
import { can } from '@/lib/permissions';
import { space } from '@/theme/tokens';

/** Abre o modal de comando com o alvo já preenchido. */
function commandHref(c: LiveConnector, command: CommandName): Href {
  const params: Record<string, string> = {
    chargerId: c.chargerId,
    command,
    target: command === 'reset' ? `carregador ${c.charger?.ocppId ?? ''}` : `conector ${c.publicCode}`,
  };
  if (command !== 'reset') params.connectorId = c.id;
  if (command === 'stop' && c.session) params.sessionId = c.session.sessionId;
  return { pathname: '/comando', params };
}

export default function Conector() {
  const { id, stationId } = useLocalSearchParams<{ id: string; stationId: string }>();
  const now = useNow(10_000);
  const who = useWho();
  const live = useStationLive(stationId);
  const c = live.data?.connectors.find((x) => x.id === id);
  const commands = useChargerCommands(c?.chargerId);

  if (live.isPending) return <Screen edges={['bottom']}><LoadingState /></Screen>;
  if (live.error) return <Screen edges={['bottom']}><ErrorState message={messageFor(live.error)} onRetry={live.refetch} /></Screen>;
  if (!c) return <Screen edges={['bottom']}><EmptyState title="Conector não encontrado" /></Screen>;

  const s = c.session;
  const offline = c.charger ? !c.charger.online : false;
  const canCommand = can(who, 'commands.send', { stationId: c.stationId });
  const chargerCommands = commands.data ?? [];

  return (
    <Screen edges={['bottom']} onRefresh={() => Promise.all([live.refetch(), commands.refetch()])}>
      <Stack.Screen options={{ title: c.publicCode }} />
      <Card>
        <Row>
          <View style={{ flex: 1, gap: 2 }}>
            <Kicker>{live.data?.station.name ?? ''}</Kicker>
            <Heading>{connectorTitle(c)}</Heading>
          </View>
          <ConnectorPill connector={c} />
        </Row>
        <Muted>{connectorLine(c, now)}</Muted>
        <KeyValue label="Corrente" value={`${currentLabel[c.current]} · ${standardLabel[c.standard]}`} />
        <KeyValue
          label={`Carregador ${c.charger?.ocppId ?? ''}`}
          value={offline ? `Offline ${relative(c.charger?.offlineSince ?? null, now)}` : 'Online'}
          hint={offline ? 'Comandos voltam como falha até ele reconectar.' : `Heartbeat ${relative(c.charger?.lastSeenAt ?? null, now)}`}
        />
      </Card>

      {s ? (
        <Section title="Sessão em andamento">
          <Card>
            <Row>
              <View style={{ flex: 1 }}>
                <Heading>{s.nickname}</Heading>
                <Muted>{s.chargingEndedAt ? 'Carga terminou, carro ainda no conector' : 'Carregando'}</Muted>
              </View>
              <Heading>{money(s.amountCents)}</Heading>
            </Row>
            <KeyValue label="Energia" value={kwh(s.energyWh)} />
            <KeyValue label="Bateria" value={s.socStartPct !== null ? `${pct(s.socStartPct)} → ${pct(s.socNowPct)}` : 'Carregador AC não informa'} />
            {!s.chargingEndedAt ? <KeyValue label="Potência" value={kw(s.powerW)} /> : null}
            <KeyValue label="Carga" value={duration(s.chargeDurationSec)} />
            {s.chargingEndedAt ? (
              <KeyValue label="Parado" value={duration(s.idleDurationSec)} hint={s.idleCents > 0 ? `${money(s.idleCents)} de ociosidade` : 'ainda na tolerância'} />
            ) : null}
            <Button label="Abrir sessão" variant="secondary" icon="open-outline" href={{ pathname: '/sessao/[id]', params: { id: s.sessionId } }} />
          </Card>
        </Section>
      ) : null}

      {canCommand ? (
        <Section title="Comandos">
          <View style={{ gap: space.sm }}>
            {s ? <Button label={commandLabel.stop} variant="danger" icon="stop-circle-outline" onPress={() => router.push(commandHref(c, 'stop'))} /> : null}
            <Button label={commandLabel.unlock} variant="secondary" icon="lock-open-outline" onPress={() => router.push(commandHref(c, 'unlock'))} />
            {c.status === 'unavailable' ? (
              <Button label={commandLabel.available} variant="secondary" icon="checkmark-circle-outline" onPress={() => router.push(commandHref(c, 'available'))} />
            ) : (
              <Button label={commandLabel.unavailable} variant="secondary" icon="remove-circle-outline" onPress={() => router.push(commandHref(c, 'unavailable'))} />
            )}
            <Button label={commandLabel.reset} variant="secondary" icon="refresh-circle-outline" onPress={() => router.push(commandHref(c, 'reset'))} />
          </View>
          <Callout>Todo comando pede motivo e confirmação, vai ao carregador e fica na trilha com o seu nome.</Callout>
        </Section>
      ) : null}

      {canCommand ? (
        <Section title={`Comandos enviados ao ${c.charger?.ocppId ?? 'carregador'}`}>
          {commands.isPending ? (
            <LoadingState />
          ) : !chargerCommands.length ? (
            <Muted>Nenhum comando enviado para este carregador.</Muted>
          ) : (
            <View style={{ gap: space.sm }}>
              {chargerCommands.slice(0, 6).map((cmd) => (
                <ListRow
                  key={cmd.commandId}
                  title={commandLabel[cmd.command]}
                  subtitle={`${cmd.actor?.name ?? 'Sistema'} · ${relative(cmd.createdAt, now)}${cmd.ocppResult ? ` · ${ocppResultLabel[cmd.ocppResult]}` : ''}${cmd.reason ? `\n"${cmd.reason}"` : ''}`}
                  right={<Badge label={commandStatusLabel[cmd.status]} tone={commandStatusTone[cmd.status]} />}
                />
              ))}
            </View>
          )}
        </Section>
      ) : null}
    </Screen>
  );
}
