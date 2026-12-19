'use client';

/**
 * Comando ao carregador com confirmação, motivo e acompanhamento da resposta OCPP.
 * A API exige motivo (8+) e confirmação em todo comando, grava o pedido antes do envio e
 * responde 202; a tela consulta GET /commands/:id até sair o resultado. Recusa, falta de
 * resposta e carregador offline nunca aparecem como sucesso, e dá para tentar de novo.
 */
import { commandHint, commandLabel, messageFor, MIN_REASON, ocppResultLabel, type Command, type CommandName } from '@plugga/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, CircleX, LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Dialog } from './dialog';
import { Banner, Button, Checkbox, Field, Select, Textarea } from './ui';
import { api } from '@/lib/api';

export interface CommandTarget {
  chargerId: string;
  chargerOcppId: string;
  connectorId?: string;
  ocppConnectorId?: number;
  sessionId?: string;
  /** Texto curto do alvo, ex. "Sessão de Maria · BYD Dolphin". */
  context?: string;
}

/** Telas que mostram conector, sessão, alerta ou comando e precisam recarregar com a resposta. */
const AFFECTED = ['station', 'stations', 'map', 'monitor', 'live', 'overview', 'sessions', 'session', 'alerts', 'dashboard', 'charger-commands', 'ocpp-log'];

/** O que a recusa costuma querer dizer, por comando (OCPP 1.6 não traz o motivo na resposta). */
const REJECTED_HINT: Partial<Record<CommandName, string>> = {
  stop: 'A estação não reconheceu esta recarga como ativa: ela pode já ter terminado na estação ou estar com outro número de transação. Confira na estação e, se continuar carregando, encerre por lá.',
  available: 'A estação recusou a mudança de disponibilidade. Ela pode estar em atualização de firmware ou com o conector em falha.',
  unavailable: 'A estação recusou a mudança de disponibilidade. Ela pode estar em atualização de firmware.',
};

/** Texto da falha, a partir do resultado e da resposta crua (offline, timeout, erro do CSMS ou recusa). */
function failureText(c: Command): { title: string; detail?: string } {
  const res = c.ocppResponse ?? {};
  const detail = typeof res.message === 'string' && res.message ? res.message : undefined;
  if (c.ocppResult === 'timeout') return { title: 'O carregador não respondeu dentro do prazo (15 s).' };
  if (c.ocppResult === 'error') {
    if (res.error === 'offline') return { title: 'O carregador está desconectado do servidor OCPP.' };
    return { title: 'Não foi possível falar com o servidor OCPP (CSMS).', detail };
  }
  return { title: 'O carregador recusou o comando.', detail: REJECTED_HINT[c.command] };
}

export function CommandDialog({ command, target, open, onOpenChange }: { command: CommandName; target: CommandTarget; open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [resetType, setResetType] = useState<'Soft' | 'Hard'>('Soft');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commandId, setCommandId] = useState<string | null>(null);

  const len = reason.trim().length;
  const canSend = confirmed && len >= MIN_REASON && !sending;

  const status = useQuery({
    queryKey: ['command', commandId],
    queryFn: () => api.commands.get(commandId as string),
    enabled: !!commandId,
    // A API sugere consultar de novo a cada pollAfterSec (2 s) até o carregador responder.
    refetchInterval: (q) => {
      const c = q.state.data;
      if (c && c.ocppResult !== null) return false;
      return (c?.pollAfterSec ?? 2) * 1000;
    },
  });
  const result = status.data && status.data.commandId === commandId ? status.data : undefined;
  const finished = !!result && result.ocppResult !== null;
  const accepted = result?.ocppResult === 'Accepted';

  // Com a resposta do carregador, as telas de conector, sessão e alerta recarregam.
  useEffect(() => {
    if (!finished) return;
    void qc.invalidateQueries({ predicate: (q) => AFFECTED.includes(String(q.queryKey[0])) });
  }, [finished, qc]);

  function close(v: boolean) {
    if (!v) {
      setReason('');
      setConfirmed(false);
      setResetType('Soft');
      setError(null);
      setCommandId(null);
      setSending(false);
    }
    onOpenChange(v);
  }

  async function send() {
    setSending(true);
    setError(null);
    try {
      const res = await api.chargers.command(target.chargerId, {
        command,
        reason: reason.trim(),
        confirmed: true,
        connectorId: target.connectorId,
        // A sessão só vale para encerrar (é ela que diz qual transação parar); os outros comandos são do conector.
        sessionId: command === 'stop' ? target.sessionId : undefined,
        resetType: command === 'reset' ? resetType : undefined,
      });
      setCommandId(res.commandId);
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setSending(false);
    }
  }

  /** Reenvia o mesmo comando, com o mesmo motivo (um pedido novo na trilha). */
  async function retry() {
    setCommandId(null);
    await send();
  }

  const where = `${target.chargerOcppId}${target.ocppConnectorId ? ` · conector ${target.ocppConnectorId}` : ''}`;

  return (
    <Dialog
      open={open}
      onOpenChange={close}
      title={commandLabel[command]}
      description={target.context ? `${where} · ${target.context}` : where}
      footer={
        !commandId ? (
          <>
            <Button variant="ghost" onClick={() => close(false)}>
              Cancelar
            </Button>
            <Button variant={command === 'available' ? 'dark' : 'danger'} disabled={!canSend} loading={sending} onClick={send}>
              Enviar comando
            </Button>
          </>
        ) : finished ? (
          <>
            {!accepted && (
              <Button variant="secondary" onClick={retry} loading={sending}>
                Tentar de novo
              </Button>
            )}
            <Button variant="dark" onClick={() => close(false)}>
              Fechar
            </Button>
          </>
        ) : null
      }
    >
      {!commandId ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-slate">{commandHint[command]}</p>
          {command === 'reset' && (
            <>
              <Banner tone="warning">Recargas em andamento neste carregador são interrompidas.</Banner>
              <Field label="Tipo de reinício" htmlFor="cmd-reset" hint="O suave fecha as transações antes de reiniciar; o completo reinicia na hora.">
                <Select id="cmd-reset" value={resetType} onChange={(e) => setResetType(e.target.value as 'Soft' | 'Hard')}>
                  <option value="Soft">Suave (Soft)</option>
                  <option value="Hard">Completo (Hard)</option>
                </Select>
              </Field>
            </>
          )}
          <Field label="Motivo" required hint={`${len} caractere${len === 1 ? '' : 's'} · mínimo ${MIN_REASON}. Fica no comando e na auditoria.`} htmlFor="cmd-reason">
            <Textarea id="cmd-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: cabo preso, motorista no local pedindo ajuda" autoFocus maxLength={500} />
          </Field>
          <Checkbox label={`Confirmo o envio de "${commandLabel[command]}" para ${where}.`} checked={confirmed} onChange={setConfirmed} />
          {error && (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          {!result || result.ocppResult === null ? (
            <>
              <LoaderCircle className="size-10 animate-spin text-muted" />
              <p className="font-medium">Aguardando a resposta do carregador…</p>
              <p className="text-sm text-muted">O comando foi registrado antes do envio. Sem resposta em 15 s, ele vira falha.</p>
              {status.isError && <p className="text-sm text-danger">{messageFor(status.error)}</p>}
            </>
          ) : result.ocppResult === 'Accepted' ? (
            <>
              <CircleCheck className="size-10 text-success" />
              <p className="font-medium">{ocppResultLabel.Accepted}.</p>
            </>
          ) : (
            <>
              <CircleX className="size-10 text-danger" />
              <p className="font-medium">{failureText(result).title}</p>
              {failureText(result).detail && <p className="text-xs wrap-anywhere text-muted">{failureText(result).detail}</p>}
              {result.ocppResult === 'Rejected' && result.ocppResponse && (
                <code className="rounded-lg bg-ink/5 px-2 py-1 text-xs break-all">{JSON.stringify(result.ocppResponse)}</code>
              )}
              <p className="text-sm text-muted">
                {result.ocppResult === 'Rejected' ? 'Nada foi alterado no carregador.' : 'Confira o estado do conector antes de repetir.'} Você pode tentar de novo.
              </p>
            </>
          )}
          {error && (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
