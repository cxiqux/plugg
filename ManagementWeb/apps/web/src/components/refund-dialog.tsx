'use client';

/**
 * Estorno de sessão (POST /v1/manage/sessions/{id}/refunds). Mostra a alçada do perfil e o saldo
 * estornável; a API revalida e devolve refund_above_limit, refund_above_session,
 * session_not_finished ou refund_window_expired. Uma Idempotency-Key por intenção: a chave só
 * muda quando o diálogo fecha, então repetir o envio não estorna duas vezes.
 */
import { centsToInput, inputToCents, messageFor, MIN_REASON, money, newIdempotencyKey, refundCeiling, type SessionDetail } from '@plugga/core';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Dialog } from './dialog';
import { Banner, Button, Field, Input, KeyValue, Textarea } from './ui';
import { api } from '@/lib/api';
import { useMe } from '@/lib/auth';

/** Consultas que mudam com um estorno. */
const AFFECTED = ['session', 'sessions', 'ticket', 'tickets', 'driver', 'finance', 'dashboard', 'overview'];

export function RefundDialog({
  session,
  ticketId,
  open,
  onOpenChange,
}: {
  session: Pick<SessionDetail, 'sessionId' | 'amountCents' | 'idleCents' | 'refundedCents' | 'nickname' | 'payMethod'>;
  /** Chamado que pediu o estorno (atendimento): fica ligado ao ajuste. */
  ticketId?: string | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const me = useMe();
  const qc = useQueryClient();
  const ceiling = refundCeiling(me);
  const refundable = Math.max(0, session.amountCents - session.refundedCents);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState(newIdempotencyKey);

  const cents = inputToCents(amount);
  const overLimit = ceiling !== null && cents !== null && cents > ceiling;
  const overSession = cents !== null && cents > refundable;
  const valid = cents !== null && cents > 0 && !overSession && reason.trim().length >= MIN_REASON;

  function close(v: boolean) {
    if (!v) {
      setAmount('');
      setReason('');
      setError(null);
      setKey(newIdempotencyKey());
    }
    onOpenChange(v);
  }

  async function submit() {
    if (cents === null) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.sessions.refund(session.sessionId, { amountCents: cents, reason: reason.trim(), ...(ticketId ? { ticketId } : {}) }, key);
      toast.success(
        r.status === 'pending'
          ? `Estorno de ${money(cents)} enviado ao cartão. Ele aparece como pendente até o gateway confirmar.`
          : `Estorno de ${money(cents)} feito na carteira. O recibo do motorista mostra o ajuste.`,
      );
      await qc.invalidateQueries({ predicate: (q) => AFFECTED.includes(String(q.queryKey[0])) });
      close(false);
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={close}
      title="Estornar sessão"
      description={`${session.nickname} · volta ${session.payMethod === 'card' ? 'para o cartão' : 'para a carteira'} do motorista`}
      footer={
        <>
          <Button variant="ghost" onClick={() => close(false)}>
            Cancelar
          </Button>
          <Button variant="dark" disabled={!valid} loading={busy} onClick={submit}>
            Estornar {cents ? money(cents) : ''}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <KeyValue
          items={[
            { label: 'Valor cobrado', value: money(session.amountCents) },
            { label: 'Já estornado', value: money(session.refundedCents) },
            { label: 'Saldo estornável', value: money(refundable), strong: true },
            { label: 'Sua alçada', value: ceiling === null ? 'Sem teto' : money(ceiling) },
          ]}
        />
        <Field label="Valor" required htmlFor="refund-amount" error={overSession ? 'Passa do saldo estornável da sessão.' : undefined}>
          <Input id="refund-amount" prefix="R$" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00" autoFocus aria-invalid={overSession} />
        </Field>
        <div className="flex flex-wrap gap-2">
          {session.idleCents > 0 && refundable > 0 && (
            <Button size="sm" onClick={() => setAmount(centsToInput(Math.min(session.idleCents, refundable)))}>
              Ociosidade ({money(Math.min(session.idleCents, refundable))})
            </Button>
          )}
          {refundable > 0 && (
            <Button size="sm" onClick={() => setAmount(centsToInput(refundable))}>
              Total estornável
            </Button>
          )}
        </div>
        {overLimit && (
          <Banner tone="warning" title="Acima da sua alçada">
            A API vai recusar. Peça a um dono ou admin para estornar valores acima de {money(ceiling)}.
          </Banner>
        )}
        <Field label="Motivo" required hint={`${reason.trim().length} caracteres · mínimo ${MIN_REASON}. Vai no ajuste do recibo e na auditoria.`} htmlFor="refund-reason">
          <Textarea id="refund-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Ex.: ociosidade cobrada durante queda de energia no local" />
        </Field>
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
