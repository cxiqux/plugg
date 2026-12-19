import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CardBrand, ledgerIcon, PixMark } from '@/components/domain';
import {
  Banner,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Kicker,
  ListRow,
  LoadingState,
  Muted,
  Screen,
  Section,
  Title,
} from '@/components/ui';
import { useProfile } from '@/lib/api/drivers';
import { messageFor } from '@/lib/api/errors';
import { withdrawalTicketHref } from '@/lib/api/help';
import { useCards, useStatement, useWallet } from '@/lib/api/wallet';
import { dateTime, money } from '@/lib/format';
import { useBrand } from '@/theme/brand-context';
import { fonts, palette, radius, space } from '@/theme/tokens';

/** Carteira (GET /v1/wallet). Disponível = saldo − bloqueado (RN-M1-18). */
export default function WalletScreen() {
  const brand = useBrand();
  const wallet = useWallet();
  const cards = useCards();
  const ledger = useStatement();
  const profile = useProfile();

  const w = wallet.data;
  const rows = ledger.data ?? [];
  const rejected = profile.data?.bureauStatus === 'rejected';

  const refresh = () => Promise.all([wallet.refetch(), cards.refetch(), ledger.refetch(), profile.refetch()]);

  return (
    <Screen onRefresh={refresh}>
      <View style={{ gap: 4 }}>
        <Kicker>Carteira</Kicker>
        <Title>Saldo e pagamentos</Title>
      </View>

      {wallet.isPending ? (
        <LoadingState />
      ) : wallet.isError || !w ? (
        <ErrorState message={messageFor(wallet.error)} onRetry={() => wallet.refetch()} />
      ) : (
        <>
          {w.status === 'closed' &&
            (rejected ? (
              <Banner
                tone="danger"
                icon="alert-circle"
                title="Carteira fechada"
                text={profile.data?.bureauReason ?? w.closedReason ?? 'Não conseguimos validar seu CPF. Fale com o suporte.'}
              />
            ) : (
              <Banner
                tone="warning"
                icon="hourglass"
                title="Carteira em validação"
                text={w.closedReason ?? 'Estamos validando seu CPF. Isso leva poucos minutos.'}
              />
            ))}
          {w.status === 'blocked' && (
            <Banner tone="danger" icon="lock-closed" title="Carteira bloqueada" text={w.closedReason ?? 'Fale com o suporte do operador.'} />
          )}

          <Card dark style={{ gap: space.lg }}>
            <View style={styles.balanceHead}>
              <Text style={styles.balanceLabel}>Saldo disponível</Text>
              <View style={[styles.statusDot, { backgroundColor: w.status === 'open' ? brand.primaryColor : '#FFC266' }]} />
            </View>
            <Text style={styles.balance}>{money(w.availableCents)}</Text>
            {w.blockedCents > 0 && <Text style={styles.blocked}>{money(w.blockedCents)} bloqueado em análise de Pix (MED)</Text>}
            <Text style={styles.min}>Mínimo para iniciar uma recarga: {money(w.minStartCents)}</Text>
            <View style={styles.actions}>
              <Button label="Adicionar com Pix" href="/carteira/pix" disabled={w.status !== 'open'} style={{ flex: 1 }} />
              <Button
                label="Cupom"
                variant="ghostLight"
                icon="pricetag"
                href="/carteira/cupom"
                disabled={w.status !== 'open'}
                style={styles.couponBtn}
              />
            </View>
          </Card>
        </>
      )}

      <Section title="Cartões" action={<Button label="Gerenciar" variant="ghost" href="/carteira/cartoes" style={styles.linkBtn} />}>
        <Card style={{ paddingVertical: space.sm }}>
          {cards.isPending ? (
            <LoadingState />
          ) : (cards.data ?? []).length === 0 ? (
            <Muted style={{ paddingVertical: space.md }}>Nenhum cartão salvo.</Muted>
          ) : (
            (cards.data ?? []).slice(0, 3).map((c) => (
              <ListRow
                key={c.id}
                title={`•••• ${c.last4}`}
                subtitle={`${c.funding === 'credit' ? 'Crédito' : 'Débito'}${c.isDefault ? ' · padrão' : ''}`}
                right={<CardBrand brand={c.brand} />}
                chevron={false}
              />
            ))
          )}
        </Card>
      </Section>

      <Section title="Extrato">
        <Card style={{ paddingVertical: space.sm }}>
          {ledger.isPending ? (
            <LoadingState />
          ) : ledger.isError ? (
            <ErrorState message={messageFor(ledger.error)} onRetry={() => ledger.refetch()} />
          ) : rows.length === 0 ? (
            <EmptyState icon="receipt-outline" title="Sem movimentações" text="Adicione saldo com Pix ou resgate um cupom." />
          ) : (
            rows.map((e) => (
              <Pressable
                key={e.id}
                accessibilityRole={e.sessionId ? 'button' : undefined}
                // Recarga (e estorno de recarga) abre o recibo daquela recarga; em andamento, o acompanhamento.
                onPress={
                  e.sessionId
                    ? () => router.push(e.inProgress ? `/recarga/${e.sessionId}` : `/recibo/${e.sessionId}`)
                    : undefined
                }
                style={styles.entry}>
                <View style={[styles.entryIcon, e.amountCents > 0 && { backgroundColor: '#EEF9D0' }]}>
                  {e.type === 'pix_in' ? (
                    <PixMark size={16} />
                  ) : (
                    <Ionicons name={ledgerIcon[e.type === 'session' ? 'session_debit' : e.type]} size={16} color={palette.ink} />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.entryTitle} numberOfLines={1}>
                    {e.description}
                  </Text>
                  <Muted>
                    {dateTime(e.createdAt)}
                    {e.inProgress ? ' · Em andamento' : e.receipt ? ` · Recibo nº ${e.receipt.number}` : ''}
                  </Muted>
                </View>
                <Text style={[styles.entryValue, e.amountCents > 0 && { color: palette.success }]}>
                  {e.amountCents > 0 ? '+ ' : '− '}
                  {money(Math.abs(e.amountCents))}
                </Text>
              </Pressable>
            ))
          )}
          {ledger.hasNextPage && (
            <Button
              label={ledger.isFetchingNextPage ? 'Carregando…' : 'Ver mais'}
              variant="ghost"
              disabled={ledger.isFetchingNextPage}
              onPress={() => ledger.fetchNextPage()}
            />
          )}
        </Card>
      </Section>

      {w && w.status !== 'blocked' && w.availableCents > 0 && (
        <ListRow
          icon="arrow-up-circle"
          title="Resgatar saldo"
          subtitle="Abra um chamado: a administração devolve o valor para a conta de origem do Pix."
          href={withdrawalTicketHref}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  balanceHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  balanceLabel: { fontFamily: fonts.bodyMedium, fontSize: 14, color: '#A3A39C' },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  balance: { fontFamily: fonts.display, fontSize: 40, color: palette.surface, letterSpacing: -1, marginTop: -8 },
  blocked: { fontFamily: fonts.body, fontSize: 13, color: '#FFC266' },
  min: { fontFamily: fonts.body, fontSize: 13, color: '#A3A39C' },
  actions: { flexDirection: 'row', gap: space.sm },
  couponBtn: { paddingHorizontal: space.lg },
  linkBtn: { minHeight: 32, paddingHorizontal: 0 },
  entry: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  entryIcon: { width: 36, height: 36, borderRadius: radius.sm, backgroundColor: palette.paper, alignItems: 'center', justifyContent: 'center' },
  entryTitle: { fontFamily: fonts.bodyMedium, fontSize: 15, color: palette.ink },
  entryValue: { fontFamily: fonts.bodySemi, fontSize: 15, color: palette.ink },
});
