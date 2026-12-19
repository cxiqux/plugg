import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Badge, Banner, Button, Card, Chip, EmptyState, ErrorState, LoadingState, Muted, Row, Screen } from '@/components/ui';
import { messageFor } from '@/lib/api/errors';
import { decideMembership, useMemberships, type MembershipView } from '@/lib/api/memberships';
import { invalidateOperation } from '@/lib/api/query';
import type { Membership } from '@/lib/api/types';
import { relative } from '@/lib/format';
import { useNow } from '@/lib/hooks';
import { membershipStatusLabel, membershipStatusTone } from '@/lib/labels';
import { fonts, palette, space } from '@/theme/tokens';

const VIEWS: { key: MembershipView; label: string; empty: string }[] = [
  { key: 'requested', label: 'Aguardando', empty: 'Nenhum pedido aguardando' },
  { key: 'approved', label: 'Aprovados', empty: 'Nenhum morador aprovado' },
  { key: 'closed', label: 'Encerrados', empty: 'Nenhum pedido recusado ou removido' },
];

/** Pedidos de morador dos condomínios do escopo. Aprovar vale na hora; recusar e remover pedem motivo. */
export default function Moradores() {
  const now = useNow();
  const [view, setView] = useState<MembershipView>('requested');
  const list = useMemberships(view);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function approve(m: Membership) {
    setBusyId(m.id);
    setError(null);
    try {
      await decideMembership(m.id, 'approve');
    } catch (err) {
      setError(messageFor(err));
    } finally {
      // Também no erro: o pedido pode ter sido decidido no portal ou cancelado pelo morador.
      invalidateOperation();
      setBusyId(null);
    }
  }

  const ask = (m: Membership, action: 'reject' | 'revoke') =>
    router.push({ pathname: '/recusar-morador', params: { id: m.id, action, name: m.driver.name ?? '', client: m.client.name } });

  return (
    <Screen edges={['bottom']} onRefresh={list.refetch}>
      <Muted>Morador aprovado vê no mapa as estações privadas do condomínio. Sem aprovação, ele ainda recarrega pelo QR, como visitante.</Muted>

      <Row style={{ flexWrap: 'wrap' }}>
        {VIEWS.map((v) => (
          <Chip key={v.key} label={v.label} active={view === v.key} onPress={() => setView(v.key)} />
        ))}
      </Row>

      {error ? <Banner tone="danger" icon="alert-circle" title="Não deu certo" text={error} /> : null}

      {list.isPending ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={messageFor(list.error)} onRetry={list.refetch} />
      ) : !list.data?.length ? (
        <EmptyState icon="people-outline" title={VIEWS.find((v) => v.key === view)!.empty} />
      ) : (
        <View style={{ gap: space.md }}>
          {list.data.map((m) => (
            <Card key={m.id} style={{ gap: space.sm }}>
              <Row style={{ alignItems: 'flex-start' }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.name}>{m.driver.name ?? 'Sem nome no cadastro'}</Text>
                  <Muted style={{ fontSize: 13 }}>{[m.client.name, m.unit && `unidade ${m.unit}`].filter(Boolean).join(' · ')}</Muted>
                </View>
                {view === 'closed' ? <Badge label={membershipStatusLabel[m.status]} tone={membershipStatusTone[m.status]} /> : null}
              </Row>
              {m.address ? <Muted style={{ fontSize: 13 }}>{m.address}</Muted> : null}
              <Muted style={{ fontSize: 13 }}>
                {m.status === 'requested' || !m.decidedAt
                  ? `Pediu acesso ${relative(m.requestedAt, now)}`
                  : `${membershipStatusLabel[m.status]}${m.decidedBy?.name ? ` por ${m.decidedBy.name}` : ''} ${relative(m.decidedAt, now)}${m.note ? `: ${m.note}` : ''}`}
              </Muted>

              {m.status === 'requested' ? (
                <Row style={{ flexWrap: 'wrap' }}>
                  <Button label="Aprovar" icon="checkmark" onPress={() => approve(m)} loading={busyId === m.id} style={styles.action} />
                  <Button label="Recusar" variant="secondary" onPress={() => ask(m, 'reject')} style={styles.action} />
                </Row>
              ) : m.status === 'approved' ? (
                <Row>
                  <Button label="Remover" variant="secondary" onPress={() => ask(m, 'revoke')} style={styles.action} />
                </Row>
              ) : null}
            </Card>
          ))}
          {list.hasNextPage ? <Button label="Carregar mais" variant="ghost" loading={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} /> : null}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontFamily: fonts.bodyMedium, fontSize: 15, lineHeight: 20, color: palette.paper },
  action: { minHeight: 42, paddingHorizontal: space.md },
});
