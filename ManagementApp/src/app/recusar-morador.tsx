import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Banner, Button, Field, Heading, Muted, Screen } from '@/components/ui';
import { messageFor } from '@/lib/api/errors';
import { decideMembership } from '@/lib/api/memberships';
import { invalidateOperation } from '@/lib/api/query';
import { MIN_REASON } from '@/lib/permissions';

/** Recusa um pedido ou remove um morador aprovado, sempre com motivo. */
export default function RecusarMorador() {
  const { id, action, name, client } = useLocalSearchParams<{ id: string; action: 'reject' | 'revoke'; name?: string; client?: string }>();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = reason.trim().length >= MIN_REASON;
  const revoke = action === 'revoke';

  async function submit() {
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await decideMembership(id, action, reason.trim());
      invalidateOperation();
      router.back();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: revoke ? 'Remover morador' : 'Recusar pedido' }} />
      <Heading>{name || 'Morador'}</Heading>
      <Muted>
        {revoke
          ? `As estações privadas de ${client} somem do mapa desta pessoa. Ela ainda recarrega pelo QR, como visitante.`
          : `O pedido para ${client} é recusado. A pessoa ainda recarrega pelo QR, como visitante.`}
      </Muted>
      <Field
        label="Motivo"
        value={reason}
        onChangeText={setReason}
        maxLength={300}
        placeholder={revoke ? 'Ex.: mudou do condomínio em novembro' : 'Ex.: a unidade informada não existe'}
        multiline
        style={{ minHeight: 96, paddingTop: 14, textAlignVertical: 'top' }}
        hint={`Mínimo ${MIN_REASON} caracteres. O morador lê este motivo no aviso do celular.`}
      />
      {error ? <Banner tone="danger" icon="alert-circle" title="Não deu certo" text={error} /> : null}
      <Button label={revoke ? 'Remover morador' : 'Recusar pedido'} variant="danger" disabled={!ok} loading={busy} onPress={submit} />
      <Button label="Cancelar" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}
