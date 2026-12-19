import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Banner, Button, Field, Heading, Muted, Screen } from '@/components/ui';
import { resolveAlert } from '@/lib/api/alerts';
import { messageFor } from '@/lib/api/errors';
import { invalidateOperation } from '@/lib/api/query';
import { MIN_NOTE } from '@/lib/permissions';

/** Fecha o alerta com uma nota do que foi feito. Crítico só fecha por aqui (RN-M2-06). */
export default function ResolverAlerta() {
  const { id, title, critical } = useLocalSearchParams<{ id: string; title?: string; critical?: string }>();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = note.trim().length >= MIN_NOTE;

  async function submit() {
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      await resolveAlert(id, note.trim());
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
      <Heading>{title ?? 'Alerta'}</Heading>
      {critical ? (
        <Banner tone="warning" icon="warning" title="A condição ainda existe" text="Resolva só se a equipe já está cuidando dela fora do sistema." />
      ) : null}
      <Field
        label="O que foi feito"
        value={note}
        onChangeText={setNote}
        placeholder="Ex.: disjuntor religado, carregador voltou a mandar heartbeat"
        multiline
        style={{ minHeight: 96, paddingTop: 14, textAlignVertical: 'top' }}
        hint={`Mínimo ${MIN_NOTE} caracteres. Fica no alerta com o seu nome.`}
      />
      {error ? <Banner tone="danger" icon="alert-circle" title="Não foi possível resolver" text={error} /> : null}
      <Button label="Resolver" icon="checkmark-done" disabled={!ok} loading={busy} onPress={submit} />
      <Button label="Cancelar" variant="ghost" onPress={() => router.back()} />
      <Muted style={{ fontSize: 12 }}>Alerta alto e informativo fecham sozinhos quando a condição some.</Muted>
    </Screen>
  );
}
