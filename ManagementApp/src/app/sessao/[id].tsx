import { Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { useWho } from '@/auth/session';
import { Badge, Big, Button, Callout, Card, ErrorState, KeyValue, Kicker, ListRow, LoadingState, Muted, Row, Screen, Section } from '@/components/ui';
import { useMe } from '@/lib/api/auth';
import { messageFor } from '@/lib/api/errors';
import { isSessionActive, useSessionDetail } from '@/lib/api/sessions';
import { dateTime, duration, kw, kwh, money, pct, relative, time } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import {
  commandLabel,
  commandStatusLabel,
  commandStatusTone,
  refundStatusLabel,
  sessionStateLabel,
  sessionStateTone,
  standardLabel,
  startChannelLabel,
  stopReasonLabel,
} from '@/lib/labels';
import { can, refundCeiling } from '@/lib/permissions';
import { space } from '@/theme/tokens';

/** Detalhe da sessão. Só o apelido identifica o motorista (RN-M2-05). */
export default function Sessao() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const now = useNow(10_000);
  const who = useWho();
  const me = useMe();
  const q = useSessionDetail(id);

  if (q.isPending) return <Screen edges={['bottom']}><LoadingState /></Screen>;
  if (q.error) return <Screen edges={['bottom']}><ErrorState message={messageFor(q.error)} onRetry={q.refetch} /></Screen>;
  const s = q.data;
  const active = isSessionActive(s);
  const remaining = Math.max(0, s.amountCents - s.refundedCents);
  const canRefund = can(who, 'refunds.create', { stationId: s.stationId });
  const ceiling = me.data ? refundCeiling(me.data) : null;
  const canStop = active && s.state !== 'stopping' && can(who, 'commands.send', { stationId: s.stationId });

  return (
    <Screen edges={['bottom']} onRefresh={q.refetch}>
      <Stack.Screen options={{ title: s.nickname.split(' · ')[0] ?? 'Sessão' }} />
      <View style={{ gap: space.xs }}>
        <Kicker>
          {s.connectorCode} · {standardLabel[s.connectorStandard]} · {s.stationName}
        </Kicker>
        <Big>{money(s.amountCents)}</Big>
        <Muted>
          {active ? 'Valor parcial' : 'Valor cobrado'} · {s.nickname} · carteira Pix
        </Muted>
        <Badge label={sessionStateLabel[s.state]} tone={sessionStateTone[s.state]} />
      </View>

      <Card>
        <KeyValue label="Energia" value={kwh(s.energyWh)} hint={money(s.energyCents)} />
        <KeyValue
          label="Bateria"
          value={s.socStartPct !== null ? `${pct(s.socStartPct)} → ${pct(active ? s.socNowPct : (s.socEndPct ?? s.socNowPct))}` : '—'}
          hint={s.socStartPct === null ? 'Carregador AC não informa %' : undefined}
        />
        {active && !s.chargingEndedAt ? <KeyValue label="Potência" value={kw(s.powerW)} /> : null}
        <KeyValue label="Tempo de carga" value={duration(s.chargeDurationSec)} />
        <KeyValue
          label="Tempo parado"
          value={s.chargingEndedAt ? duration(s.idleDurationSec) : '—'}
          hint={s.idleCents > 0 ? `${money(s.idleCents)} de ociosidade` : s.chargingEndedAt ? (active ? 'ainda na tolerância' : 'sem ociosidade cobrada') : undefined}
        />
        <KeyValue label="Tempo no eletroposto" value={duration(s.dwellSec)} />
      </Card>

      {canStop ? (
        <Button
          label="Encerrar sessão"
          variant="danger"
          icon="stop-circle-outline"
          href={{
            pathname: '/comando',
            params: { chargerId: s.chargerId, command: 'stop', connectorId: s.connectorId, sessionId: s.sessionId, target: `conector ${s.connectorCode}` },
          }}
        />
      ) : null}

      {!active ? (
        canRefund ? (
          remaining > 0 ? (
            <View style={{ gap: space.sm }}>
              <Button label="Estornar" variant="secondary" icon="return-down-back" href={{ pathname: '/estorno', params: { sessionId: s.sessionId } }} />
              <Callout>
                {ceiling === null ? 'Seu perfil estorna sem teto.' : `Sua alçada: ${money(ceiling)} por estorno. Acima disso, peça a um dono.`} Saldo estornável desta sessão:{' '}
                {money(remaining)}.
              </Callout>
            </View>
          ) : (
            <Callout>Esta sessão já foi estornada por inteiro.</Callout>
          )
        ) : (
          <Callout>Seu perfil não estorna. Peça a um gerente.</Callout>
        )
      ) : null}

      <Section title="Dados da recarga">
        <Card>
          <KeyValue label="Veículo (FIPE)" value={[s.vehicle.brand, s.vehicle.model, s.vehicle.year].filter(Boolean).join(' ')} hint={s.vehicle.fipeCode ?? undefined} />
          <KeyValue label="Início" value={dateTime(s.startedAt)} hint={startChannelLabel[s.startChannel]} />
          <KeyValue label="Fim da carga" value={s.chargingEndedAt ? time(s.chargingEndedAt) : '—'} />
          <KeyValue label="Fim da sessão" value={s.unpluggedAt ? time(s.unpluggedAt) : '—'} hint={s.stopReason ? stopReasonLabel[s.stopReason] : undefined} />
          <KeyValue label="Transação OCPP" value={s.ocppTransactionId ?? '—'} />
        </Card>
      </Section>

      {s.refunds.length ? (
        <Section title={`Estornos · ${money(s.refundedCents)}`}>
          <View style={{ gap: space.sm }}>
            {s.refunds.map((r) => (
              <ListRow key={r.id} title={`− ${money(r.amountCents)}`} subtitle={`${r.reason} · ${relative(r.createdAt, now)}`} right={<Badge label={refundStatusLabel[r.status]} tone="success" />} />
            ))}
          </View>
        </Section>
      ) : null}

      {s.commands.length ? (
        <Section title="Comandos desta sessão">
          <View style={{ gap: space.sm }}>
            {s.commands.map((c) => (
              <ListRow
                key={c.commandId}
                title={commandLabel[c.command]}
                subtitle={`${c.actor?.name ?? 'Sistema'} · ${relative(c.createdAt, now)}${c.reason ? ` · "${c.reason}"` : ''}`}
                right={<Badge label={commandStatusLabel[c.status]} tone={commandStatusTone[c.status]} />}
              />
            ))}
          </View>
        </Section>
      ) : null}

      <Row>
        <Muted style={{ fontSize: 12 }}>Atualizado {relative(new Date(q.dataUpdatedAt).toISOString(), now)}.</Muted>
      </Row>
    </Screen>
  );
}
