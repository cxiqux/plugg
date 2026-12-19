import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { CONDO_HINT } from '@/components/place-form';
import { Badge, Banner, Button, Card, EmptyState, ErrorState, LoadingState, Muted, Screen, type Tone } from '@/components/ui';
import { cancelMembership, requestMembership, useMemberships, usePlaces } from '@/lib/api/drivers';
import { messageFor } from '@/lib/api/errors';
import { qk, queryClient } from '@/lib/api/query';
import type { Membership, MembershipStatus } from '@/lib/api/types';
import { date } from '@/lib/format';
import { fonts, palette, space } from '@/theme/tokens';

const statusInfo: Record<MembershipStatus, { label: string; tone: Tone; text: string }> = {
  requested: {
    label: 'Aguardando aprovação',
    tone: 'warning',
    text: 'O síndico ou a administradora vai analisar. Enquanto isso, você pode recarregar pelo QR do carregador.',
  },
  approved: { label: 'Morador aprovado', tone: 'success', text: 'Os carregadores do condomínio aparecem no seu mapa.' },
  rejected: { label: 'Recusado', tone: 'danger', text: 'O condomínio recusou o pedido. Fale com o síndico ou a administradora.' },
  revoked: { label: 'Acesso removido', tone: 'danger', text: 'O condomínio removeu seu acesso de morador.' },
  cancelled: { label: 'Cancelado', tone: 'neutral', text: 'Você cancelou este vínculo.' },
};

const isActive = (m: Membership) => m.status === 'requested' || m.status === 'approved';

/** Vínculos de morador: status do pedido, cancelar ou sair, pedir de novo. */
export default function Condominiums() {
  const memberships = useMemberships();
  const places = usePlaces();
  const [busy, setBusy] = useState<string | null>(null);
  const list = memberships.data ?? [];
  // Um cartão por condomínio: o vínculo mais recente (a API ordena do mais novo para o mais antigo).
  const latest = list.filter((m, i) => list.findIndex((o) => o.clientId === m.clientId) === i);

  const refresh = () => queryClient.invalidateQueries({ queryKey: qk.memberships });

  function cancel(m: Membership) {
    const approved = m.status === 'approved';
    Alert.alert(approved ? 'Sair do condomínio?' : 'Cancelar pedido?', approved ? 'Os carregadores do condomínio somem do seu mapa.' : m.name, [
      { text: 'Voltar', style: 'cancel' },
      {
        text: approved ? 'Sair' : 'Cancelar pedido',
        style: 'destructive',
        onPress: async () => {
          setBusy(m.id);
          try {
            await cancelMembership(m.id);
            await refresh();
            // Estações privadas saem do mapa.
            await queryClient.invalidateQueries({ queryKey: ['stations'] });
          } catch (err) {
            Alert.alert('Não foi possível', messageFor(err));
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  }

  async function requestAgain(m: Membership) {
    setBusy(m.id);
    try {
      // O endereço do pedido antigo pode ter sido removido: só manda se ainda existe.
      const placeId = m.placeId && places.data?.some((p) => p.id === m.placeId) ? m.placeId : undefined;
      await requestMembership({ clientId: m.clientId, ...(placeId ? { placeId } : {}), ...(m.unit ? { unit: m.unit } : {}) });
      await refresh();
    } catch (err) {
      Alert.alert('Não foi possível', messageFor(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen edges={['bottom']} onRefresh={() => memberships.refetch()}>
      {memberships.isPending ? (
        <LoadingState />
      ) : memberships.isError ? (
        <ErrorState message={messageFor(memberships.error)} onRetry={() => memberships.refetch()} />
      ) : latest.length === 0 ? (
        <EmptyState
          icon="business-outline"
          title="Nenhum condomínio"
          text={`${CONDO_HINT} Ao salvar o endereço, peça o acesso de morador.`}
        />
      ) : (
        latest.map((m) => {
          const s = statusInfo[m.status];
          return (
            <Card key={m.id} style={{ gap: space.sm }}>
              <View style={styles.head}>
                <Text style={styles.name}>{m.name}</Text>
                <Badge label={s.label} tone={s.tone} />
              </View>
              {m.address ? <Muted>{m.address}</Muted> : null}
              {m.unit ? <Muted>Unidade: {m.unit}</Muted> : null}
              <Muted>
                Pedido em {date(m.requestedAt)}
                {m.decidedAt ? ` · decidido em ${date(m.decidedAt)}` : ''}
              </Muted>
              <Text style={styles.text}>{s.text}</Text>
              {m.decisionNote ? <Banner tone="neutral" icon="chatbox-ellipses" title="Observação do condomínio" text={m.decisionNote} /> : null}
              {isActive(m) ? (
                <Button
                  label={busy === m.id ? 'Aguarde…' : m.status === 'approved' ? 'Sair do condomínio' : 'Cancelar pedido'}
                  variant="outline"
                  disabled={busy !== null}
                  onPress={() => cancel(m)}
                />
              ) : (
                <Button label={busy === m.id ? 'Enviando…' : 'Pedir acesso de novo'} variant="outline" disabled={busy !== null} onPress={() => requestAgain(m)} />
              )}
            </Card>
          );
        })
      )}
      <Button label="Adicionar endereço de condomínio" icon="add" variant="dark" href="/conta/endereco" />
      <Muted>Visitantes e outros moradores da casa podem recarregar pelo QR do carregador, sem aprovação.</Muted>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.sm },
  name: { flex: 1, fontFamily: fonts.display, fontSize: 16, lineHeight: 21, color: palette.ink },
  text: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: palette.slate },
});
