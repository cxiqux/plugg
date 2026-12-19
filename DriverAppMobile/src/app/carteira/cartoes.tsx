import * as Crypto from 'expo-crypto';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { isStepUpCancelled, requestStepUp } from '@/auth/step-up';
import { CardBrand } from '@/components/domain';
import { Badge, Banner, Button, Card, EmptyState, ErrorState, ListRow, LoadingState, Muted, Screen } from '@/components/ui';
import { messageFor } from '@/lib/api/errors';
import { qk, queryClient } from '@/lib/api/query';
import type { Card as CardT } from '@/lib/api/types';
import { addCard, deleteCard, updateCard, useCards } from '@/lib/api/wallet';
import { space } from '@/theme/tokens';

const MAX_CARDS = 5;

/**
 * POST /v1/wallet/cards recebe só o token do gateway. Número, CVV e validade nunca
 * passam pela API (RN-M1-07). Incluir cartão pede 2FA (X-Step-Up-Token).
 */
export default function Cards() {
  const cards = useCards();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = cards.data ?? [];

  async function run(id: string, fn: () => Promise<unknown>) {
    setBusy(id);
    setError(null);
    try {
      await fn();
      await queryClient.invalidateQueries({ queryKey: qk.cards });
    } catch (err) {
      if (!isStepUpCancelled(err)) setError(messageFor(err));
    } finally {
      setBusy(null);
    }
  }

  function manage(c: CardT) {
    Alert.alert(`${brandName(c.brand)} •••• ${c.last4}`, undefined, [
      ...(c.isDefault ? [] : [{ text: 'Usar como padrão', onPress: () => run(c.id, () => updateCard(c.id, { isDefault: true })) }]),
      { text: 'Remover cartão', style: 'destructive' as const, onPress: () => run(c.id, () => deleteCard(c.id)) },
      { text: 'Cancelar', style: 'cancel' as const },
    ]);
  }

  /** Só em desenvolvimento: o gateway mock da API aceita qualquer token (menos os que começam com tok_fail). */
  function addTestCard() {
    run('new', async () => {
      const token = await requestStepUp();
      await addCard({ gatewayToken: `tok_dev_${Crypto.randomUUID()}`, brand: 'visa', funding: 'credit', last4: '4242', nickname: 'Cartão de teste' }, token);
    });
  }

  return (
    <Screen edges={['bottom']} onRefresh={() => cards.refetch()}>
      {error && <Banner tone="danger" icon="alert-circle" title="Não foi possível concluir" text={error} />}
      {cards.isPending ? (
        <LoadingState />
      ) : cards.isError ? (
        <ErrorState message={messageFor(cards.error)} onRetry={() => cards.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState icon="card-outline" title="Nenhum cartão" text="Com um cartão salvo você pode pagar a recarga sem usar o saldo da carteira." />
      ) : (
        <Card style={{ paddingVertical: space.sm, gap: 0 }}>
          {list.map((c) => (
            <ListRow
              key={c.id}
              title={`${brandName(c.brand)} •••• ${c.last4}`}
              subtitle={[c.nickname, c.funding === 'credit' ? 'Crédito' : 'Débito', c.status !== 'active' ? 'Expirado' : null].filter(Boolean).join(' · ')}
              right={
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                  {c.isDefault && <Badge label="Padrão" tone="success" />}
                  <CardBrand brand={c.brand} />
                </View>
              }
              onPress={busy ? undefined : () => manage(c)}
            />
          ))}
        </Card>
      )}

      <Button label="Adicionar cartão" icon="add" variant="dark" disabled />
      <Banner
        tone="neutral"
        icon="construct"
        title="Cadastro de cartão em breve"
        text="O cartão é digitado no formulário seguro do processador de pagamento, que ainda está sendo definido."
      />
      {__DEV__ && list.length < MAX_CARDS && (
        <Button label={busy === 'new' ? 'Adicionando…' : 'Adicionar cartão de teste (dev)'} variant="outline" disabled={busy !== null} onPress={addTestCard} />
      )}
      <Banner
        tone="neutral"
        icon="lock-closed"
        title="Seus dados ficam com o banco"
        text="O número do cartão vai direto para o processador de pagamento. Validamos sem cobrar e pedimos um código de confirmação."
      />
      <Muted>Não é possível remover um cartão enquanto houver recarga em andamento com ele.</Muted>
    </Screen>
  );
}

function brandName(brand: string) {
  const b = brand.toLowerCase();
  return b === 'visa' ? 'Visa' : b === 'mastercard' || b === 'master' ? 'Mastercard' : brand.charAt(0).toUpperCase() + brand.slice(1);
}
