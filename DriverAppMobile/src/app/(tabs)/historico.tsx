import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { connectorSpeed, sessionState } from '@/components/domain';
import { Badge, Button, Card, EmptyState, ErrorState, Kicker, LoadingState, Muted, Screen, Stat, Title } from '@/components/ui';
import { useHistory } from '@/lib/api/charging';
import { messageFor } from '@/lib/api/errors';
import { ACTIVE_SESSION_STATES, type HistoryItem } from '@/lib/api/types';
import { co2FromGrams, date, duration, kwh, money } from '@/lib/format';
import { fonts, palette, space } from '@/theme/tokens';

export default function HistoryScreen() {
  const history = useHistory();
  const items = history.data ?? [];
  // A API não tem totais agregados: somamos o que já foi carregado (e dizemos isso).
  const done = items.filter((h) => h.state === 'completed');
  const totalWh = done.reduce((s, h) => s + h.energyWh, 0);
  const totalCents = done.reduce((s, h) => s + h.amountCents, 0);
  const totalCo2 = done.reduce((s, h) => s + (h.co2AvoidedG ?? 0), 0);

  return (
    <Screen onRefresh={() => history.refetch()}>
      <View style={{ gap: 4 }}>
        <Kicker>Histórico</Kicker>
        <Title>Suas recargas</Title>
      </View>

      {history.isPending ? (
        <LoadingState />
      ) : history.isError ? (
        <ErrorState message={messageFor(history.error)} onRetry={() => history.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState icon="flash-outline" title="Nenhuma recarga ainda" text="Escaneie o QR de um carregador para começar." />
      ) : (
        <>
          <Card style={{ gap: space.sm }}>
            <View style={styles.summary}>
              <Stat label="Total" value={kwh(totalWh)} />
              <Stat label="Gasto" value={money(totalCents)} />
              <Stat label="CO₂ evitado" value={co2FromGrams(totalCo2)} />
            </View>
            <Muted>
              Nas {done.length} recarga{done.length === 1 ? '' : 's'} concluída{done.length === 1 ? '' : 's'}
              {history.hasNextPage ? ' carregadas' : ''}.
            </Muted>
          </Card>
          <View style={{ gap: space.md }}>
            {items.map((h) => (
              <HistoryCard key={h.id} item={h} />
            ))}
          </View>
          {history.hasNextPage && (
            <Button
              label={history.isFetchingNextPage ? 'Carregando…' : 'Ver mais'}
              variant="ghost"
              disabled={history.isFetchingNextPage}
              onPress={() => history.fetchNextPage()}
            />
          )}
        </>
      )}
    </Screen>
  );
}

function HistoryCard({ item: h }: { item: HistoryItem }) {
  const active = ACTIVE_SESSION_STATES.includes(h.state);
  const st = active ? { label: 'Em andamento', tone: 'info' as const } : sessionState[h.state];
  const when = h.startedAt ?? h.endedAt;
  const details = [
    kwh(h.energyWh),
    h.socStartPct != null && h.socEndPct != null ? `${h.socStartPct}% → ${h.socEndPct}%` : null,
    h.chargeDurationSec != null ? duration(h.chargeDurationSec) : null,
  ].filter(Boolean);

  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(active ? `/recarga/${h.id}` : `/recibo/${h.id}`)}>
      <Card>
        <View style={styles.head}>
          <View style={{ flex: 1 }}>
            <Text style={styles.station}>{h.stationName}</Text>
            <Muted>
              {when ? date(when) : '—'} · {connectorSpeed[h.connectorStandard]}
              {h.payMethod === 'card' ? ' · cartão' : ''}
            </Muted>
          </View>
          <Text style={styles.amount}>{money(h.amountCents)}</Text>
        </View>
        <View style={styles.foot}>
          <Badge label={st.label} tone={st.tone} />
          <Muted>{details.join(' · ')}</Muted>
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row' },
  head: { flexDirection: 'row', gap: space.md },
  station: { fontFamily: fonts.displaySemi, fontSize: 16, color: palette.ink },
  amount: { fontFamily: fonts.displaySemi, fontSize: 16, color: palette.ink },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, flexWrap: 'wrap' },
});
