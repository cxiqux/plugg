import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Banner, Button, Callout, Card, Checkbox, Chip, Field, Heading, KeyValue, Muted, Row, Screen } from '@/components/ui';
import { sendCommand, useCommand } from '@/lib/api/commands';
import { messageFor } from '@/lib/api/errors';
import { invalidateOperation } from '@/lib/api/query';
import type { Command, CommandInput, CommandName } from '@/lib/api/types';
import { dateTime } from '@/lib/format';
import { commandHint, commandLabel, ocppResultLabel } from '@/lib/labels';
import { MIN_REASON } from '@/lib/permissions';
import { palette, space } from '@/theme/tokens';

/** Por que o comando falhou, no texto da equipe (o portal web usa os mesmos). */
function failureText(cmd: Command): { title: string; text: string } {
  const error = typeof cmd.ocppResponse?.error === 'string' ? cmd.ocppResponse.error : null;
  if (cmd.ocppResult === 'timeout' || error === 'timeout') return { title: 'Sem resposta do carregador', text: 'O carregador não respondeu em 15 segundos. Nada foi confirmado; confira o estado do conector antes de repetir.' };
  if (error === 'offline') return { title: 'Carregador offline', text: 'O carregador está desconectado do servidor OCPP. Nada foi alterado no carregador.' };
  if (error === 'csms_error') return { title: 'Erro no servidor OCPP', text: 'Não foi possível falar com o servidor OCPP (CSMS). Nada foi alterado no carregador.' };
  return { title: 'O carregador recusou o comando', text: 'Nada foi alterado no carregador. Confira o estado do conector antes de repetir.' };
}

const AFTER: Partial<Record<CommandName, string>> = {
  stop: 'A sessão fecha com "encerrada pelo operador" assim que o carregador confirmar o fim da transação.',
  reset: 'O carregador reinicia e reconecta em alguns segundos.',
  unlock: 'O cabo foi liberado no conector.',
  unavailable: 'O conector saiu do mapa do motorista e não aceita recargas.',
  available: 'O conector voltou a aceitar recargas.',
};

/**
 * Comando crítico (RN-M2-02 e RN-M2-03): motivo de 8 caracteres, confirmação explícita e a
 * resposta do carregador na tela. Recusa e timeout aparecem como falha, com "Tentar de novo".
 */
export default function Comando() {
  const p = useLocalSearchParams<{ chargerId: string; command: CommandName; connectorId?: string; sessionId?: string; target?: string }>();
  const command = p.command;
  const label = commandLabel[command] ?? 'Comando';
  const target = p.target ?? 'o carregador';

  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [resetType, setResetType] = useState<'Soft' | 'Hard'>('Soft');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commandId, setCommandId] = useState<string>();
  const cmd = useCommand(commandId);
  const status = cmd.data?.status;

  // Resposta chegou: a rede mudou (sessão, conector, alertas).
  useEffect(() => {
    if (status && status !== 'pending') invalidateOperation();
  }, [status]);

  const reasonOk = reason.trim().length >= MIN_REASON;

  async function send() {
    if (!reasonOk || !confirmed) return;
    setSending(true);
    setError(null);
    try {
      const input: CommandInput = { command, reason: reason.trim(), confirmed: true };
      if (p.connectorId) input.connectorId = p.connectorId;
      if (p.sessionId) input.sessionId = p.sessionId;
      if (command === 'reset') input.resetType = resetType;
      const res = await sendCommand(p.chargerId, input);
      setCommandId(res.commandId);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setSending(false);
    }
  }

  // ── Depois do envio: aguardando ou resultado ──
  if (commandId) {
    const c = cmd.data;
    const pending = !c || c.status === 'pending';
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: label }} />
        <Muted>Para {target}</Muted>
        {pending ? (
          <Card style={{ alignItems: 'center', paddingVertical: space.xxl }}>
            <ActivityIndicator color={palette.lime} size="large" />
            <Heading>Aguardando a resposta do carregador…</Heading>
            <Muted style={{ textAlign: 'center' }}>O comando foi registrado antes do envio. Sem resposta em 15 s, ele vira falha.</Muted>
          </Card>
        ) : c.status === 'succeeded' ? (
          <Banner tone="success" icon="checkmark-circle" title="Aceito pelo carregador" text={AFTER[c.command]} />
        ) : (
          <Banner tone="danger" icon="close-circle" title={failureText(c).title} text={failureText(c).text} />
        )}
        {c ? (
          <Card>
            <KeyValue label="Motivo" value={c.reason ?? '—'} />
            <KeyValue label="Enviado por" value={c.actor?.name ?? '—'} hint={dateTime(c.createdAt)} />
            <KeyValue label="Resposta" value={c.ocppResult ? ocppResultLabel[c.ocppResult] : 'Aguardando'} hint={c.completedAt ? dateTime(c.completedAt) : undefined} />
          </Card>
        ) : null}
        {c && c.status === 'failed' ? (
          <Button
            label="Tentar de novo"
            icon="refresh"
            loading={sending}
            onPress={() => {
              setCommandId(undefined);
              void send();
            }}
          />
        ) : null}
        <Button label="Fechar" variant={c?.status === 'failed' ? 'secondary' : 'primary'} disabled={pending} onPress={() => router.back()} />
      </Screen>
    );
  }

  // ── Formulário ──
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: label }} />
      <View style={{ gap: space.xs }}>
        <Heading>Para {target}</Heading>
        <Muted style={{ fontSize: 13 }}>{commandHint[command]}</Muted>
      </View>

      {command === 'reset' ? (
        <>
          <Banner tone="warning" icon="warning" title="Recargas em andamento neste carregador são interrompidas." />
          <View style={{ gap: space.sm }}>
            <Muted style={{ fontSize: 13 }}>Tipo de reinício</Muted>
            <Row>
              <Chip label="Suave (Soft)" active={resetType === 'Soft'} onPress={() => setResetType('Soft')} />
              <Chip label="Completo (Hard)" active={resetType === 'Hard'} onPress={() => setResetType('Hard')} />
            </Row>
            <Muted style={{ fontSize: 12 }}>O suave fecha as transações antes de reiniciar; o completo reinicia na hora.</Muted>
          </View>
        </>
      ) : null}

      <Field
        label="Motivo"
        value={reason}
        onChangeText={setReason}
        placeholder="Ex.: cabo preso, motorista no local pedindo ajuda"
        multiline
        maxLength={500}
        style={{ minHeight: 96, paddingTop: 14, textAlignVertical: 'top' }}
        hint={`${reason.trim().length} caracteres · mínimo ${MIN_REASON}. Vai para a auditoria.`}
        error={reason.length > 0 && !reasonOk ? `Descreva o motivo com pelo menos ${MIN_REASON} caracteres. Ele fica na trilha.` : null}
      />

      <Callout>Este comando vai ao carregador e fica na trilha com o seu nome.</Callout>
      <Checkbox checked={confirmed} onChange={setConfirmed} label={`Confirmo o envio de "${label}" para ${target}.`} />

      {error ? <Banner tone="danger" icon="alert-circle" title="Comando não enviado" text={error} /> : null}

      <Button
        label="Confirmar comando"
        variant={command === 'available' ? 'primary' : 'danger'}
        icon="send"
        disabled={!reasonOk || !confirmed}
        loading={sending}
        onPress={send}
      />
      <Button label="Cancelar" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}
