'use client';

import { MIN_REASON, messageFor } from '@plugga/core';
import { useState, type ReactNode } from 'react';
import { Dialog } from './dialog';
import { Button, Checkbox, Field, Textarea } from './ui';

/**
 * Pede um motivo (mínimo de 8 caracteres) e, se pedido, uma confirmação explícita.
 * Usado em bloqueio, desbloqueio, revelação de CPF, escalonamento e rejeição de tarifa.
 */
export function ReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  label = 'Motivo',
  placeholder,
  confirmLabel,
  confirmText,
  danger,
  minLength = MIN_REASON,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description?: ReactNode;
  label?: string;
  placeholder?: string;
  confirmLabel: string;
  /** Caixa "Confirmo que..." obrigatória. */
  confirmText?: string;
  danger?: boolean;
  minLength?: number;
  onConfirm: (reason: string) => Promise<unknown>;
  children?: ReactNode;
}) {
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const len = reason.trim().length;

  function close(v: boolean) {
    if (!v) {
      setReason('');
      setChecked(false);
      setError(null);
    }
    onOpenChange(v);
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm(reason.trim());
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
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={() => close(false)}>
            Cancelar
          </Button>
          <Button variant={danger ? 'danger' : 'dark'} loading={busy} disabled={len < minLength || (!!confirmText && !checked)} onClick={submit}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {children}
        <Field label={label} hint={`${len} caractere${len === 1 ? '' : 's'} · mínimo ${minLength}. Fica gravado na auditoria.`} htmlFor="reason">
          <Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={placeholder} autoFocus maxLength={500} />
        </Field>
        {confirmText && <Checkbox label={confirmText} checked={checked} onChange={setChecked} />}
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
