import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { useWho } from '@/auth/session';
import { Badge, Big, Body, Callout, EmptyState, ErrorState, Kicker, ListRow, LoadingState, Muted, Screen } from '@/components/ui';
import { useMe } from '@/lib/api/auth';
import { messageFor } from '@/lib/api/errors';
import { useDaySessions, useStations } from '@/lib/api/live';
import { isSessionActive } from '@/lib/api/sessions';
import { kwh, money, time } from '@/lib/format';
import { sessionStateLabel, sessionStateTone, stopReasonLabel } from '@/lib/labels';
import { can, refundCeiling } from '@/lib/permissions';
import { fonts, space } from '@/theme/tokens';

/** Sessões de hoje da estação, com o valor de cada uma (protótipo: tela "Faturamento"). */
export default function Dia() {
  const who = useWho();
  const me = useMe();
  const { stationId } = useLocalSearchParams<{ stationId: string }>();
  const station = useStations().data?.find((s) => s.id === stationId);
  const day = useDaySessions(stationId);
  const sessions = day.data ?? [];
  const total = sessions.reduce((sum, s) => sum + s.amountCents, 0);
  const energy = sessions.reduce((sum, s) => sum + s.energyWh, 0);
  const ceiling = me.data ? refundCeiling(me.data) : 0;
  const canRefund = can(who, 'refunds.create', { stationId });

  return (
    <Screen edges={['bottom']} onRefresh={day.refetch}>
      <View style={{ gap: space.xs }}>
        <Kicker>{station?.name ?? ''}</Kicker>
        <Big>{money(total)}</Big>
        <Muted>
          {sessions.length === 1 ? '1 sessão' : `${sessions.length} sessões`} hoje · {kwh(energy)}
        </Muted>
      </View>

      <Callout>
        {!canRefund
          ? 'Seu perfil não estorna. Peça a um gerente.'
          : ceiling === null
            ? 'Seu perfil estorna sem teto. Abra a sessão para estornar.'
            : `Alçada do seu perfil: ${money(ceiling)} por estorno. Acima disso, peça a um dono. Abra a sessão para estornar.`}
      </Callout>

      {day.isPending ? (
        <LoadingState />
      ) : day.error ? (
        <ErrorState message={messageFor(day.error)} onRetry={day.refetch} />
      ) : !sessions.length ? (
        <EmptyState icon="receipt-outline" title="Nenhuma sessão hoje" text="As recargas desta estação aparecem aqui assim que começam." />
      ) : (
        <View style={{ gap: space.sm }}>
          {sessions.map((s) => {
            const active = isSessionActive(s);
            const detail = active ? (s.chargingEndedAt ? 'Parado depois da carga' : 'Em curso') : s.stopReason ? stopReasonLabel[s.stopReason] : sessionStateLabel[s.state];
            return (
              <ListRow
                key={s.sessionId}
                title={`${time(s.startedAt ?? s.createdAt)} · ${s.connectorCode}`}
                subtitle={`${detail} · ${kwh(s.energyWh)} · ${s.nickname}`}
                right={
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Body style={{ fontFamily: fonts.bodyBold }}>{money(s.amountCents)}</Body>
                    <Badge label={active ? 'Em curso' : sessionStateLabel[s.state]} tone={active ? 'info' : sessionStateTone[s.state]} />
                  </View>
                }
                href={{ pathname: '/sessao/[id]', params: { id: s.sessionId } }}
              />
            );
          })}
        </View>
      )}
    </Screen>
  );
}
