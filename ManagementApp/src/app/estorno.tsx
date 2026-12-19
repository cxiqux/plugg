import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Banner, Button, Card, Chip, ErrorState, Field, Heading, KeyValue, LoadingState, Muted, Row, Screen } from '@/components/ui';
import { useMe } from '@/lib/api/auth';
import { newIdempotencyKey } from '@/lib/api/client';
import { messageFor } from '@/lib/api/errors';
import { invalidateOperation } from '@/lib/api/query';
import { refundSession, useSessionDetail } from '@/lib/api/sessions';
import { centsToInput, inputToCents, money } from '@/lib/format';
import { MIN_REASON, refundCeiling } from '@/lib/permissions';
import { space } from '@/theme/tokens';

/**
 * Estorno até a alçada (RN-M2-04). A tela avisa quando passa da alçada, mas quem recusa é a API
 * (403 refund_above_limit). Uma Idempotency-Key por intenção: repetir o toque não estorna duas vezes.
 */
export default function Estorno() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const q = useSessionDetail(sessionId);
  const me = useMe();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [key] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);

  if (q.isPending || me.isPending) return <Screen edges={['bottom']}><LoadingState /></Screen>;
  if (q.error || me.error) {
    return (
      <Screen edges={['bottom']}>
        <ErrorState message={messageFor(q.error ?? me.error)} onRetry={() => Promise.all([q.refetch(), me.refetch()])} />
      </Screen>
    );
  }

  const s = q.data;
  const ceiling = refundCeiling(me.data);
  const remaining = Math.max(0, s.amountCents - s.refundedCents);
  const cents = inputToCents(amount);
  const overSession = cents !== null && cents > remaining;
  const overLimit = cents !== null && ceiling !== null && cents > ceiling;
  const reasonOk = reason.trim().length >= MIN_REASON;
  const valid = cents !== null && cents > 0 && reasonOk;

  async function submit() {
    if (!valid || cents === null) return;
    setBusy(true);
    setError(null);
    try {
      const res = await refundSession(s.sessionId, { amountCents: cents, reason: reason.trim() }, key);
      invalidateOperation();
      setDone(res.amountCents);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  if (done !== null) {
    return (
      <Screen edges={['bottom']}>
        <Banner tone="success" icon="checkmark-circle" title={`Estorno de ${money(done)} registrado`} text="O valor voltou para a carteira do motorista e o recibo mostra o ajuste assinado por você." />
        <Button label="Fechar" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']}>
      <View style={{ gap: space.xs }}>
        <Heading>{s.nickname}</Heading>
        <Muted>
          {s.connectorCode} · {s.stationName}
        </Muted>
      </View>

      <Card>
        <KeyValue label="Valor cobrado" value={money(s.amountCents)} />
        <KeyValue label="Já estornado" value={money(s.refundedCents)} />
        <KeyValue label="Saldo estornável" value={money(remaining)} strong />
        <KeyValue label="Sua alçada" value={ceiling === null ? 'Sem teto' : money(ceiling)} />
      </Card>

      <Field
        label="Valor (R$)"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder="0,00"
        error={overSession ? 'Passa do saldo estornável da sessão.' : null}
      />
      <Row style={{ flexWrap: 'wrap' }}>
        {s.idleCents > 0 && s.idleCents <= remaining ? <Chip label={`Ociosidade (${money(s.idleCents)})`} onPress={() => setAmount(centsToInput(s.idleCents))} /> : null}
        <Chip label={`Total estornável (${money(remaining)})`} onPress={() => setAmount(centsToInput(remaining))} />
      </Row>

      {overLimit && !overSession ? (
        <Banner tone="warning" icon="warning" title="Acima da sua alçada" text={`A API vai recusar. Peça a um dono para estornar valores acima de ${money(ceiling)}.`} />
      ) : null}

      <Field
        label="Motivo"
        value={reason}
        onChangeText={setReason}
        placeholder="Ex.: ociosidade cobrada durante queda de energia no local"
        multiline
        maxLength={300}
        style={{ minHeight: 88, paddingTop: 14, textAlignVertical: 'top' }}
        hint={`${reason.trim().length} caracteres · mínimo ${MIN_REASON}. Vai no ajuste assinado e na auditoria.`}
      />

      {error ? <Banner tone="danger" icon="alert-circle" title="Estorno não feito" text={error} /> : null}

      <Button label={cents ? `Estornar ${money(cents)}` : 'Estornar'} icon="return-down-back" disabled={!valid} loading={busy} onPress={submit} />
      <Button label="Cancelar" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}
