'use client';

/** Código do autenticador (TOTP) e cadastro do autenticador, usados no login e no aceite de convite. */
import type { Enrollment } from '@plugga/core';
import { ShieldCheck } from 'lucide-react';
import type { FormEvent, ReactNode } from 'react';
import { Qr } from './qr';
import { Button, Field, Input, Mark, cn } from './ui';

export function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Código de 6 dígitos" htmlFor="totp">
      <Input
        id="totp"
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        maxLength={6}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        className={cn('h-12 text-center font-mono text-xl tracking-[0.5em]')}
        placeholder="000000"
      />
    </Field>
  );
}

/** QR e chave do autenticador, mais o primeiro código para confirmar. */
export function EnrollForm({
  enrollment,
  code,
  onCode,
  onSubmit,
  busy,
  error,
  footer,
}: {
  enrollment: Enrollment['enrollment'];
  code: string;
  onCode: (v: string) => void;
  onSubmit: (e: FormEvent) => void;
  busy: boolean;
  error: string | null;
  footer?: ReactNode;
}) {
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div>
        <span className="mb-3 grid size-11 place-items-center rounded-2xl bg-success-bg text-success">
          <ShieldCheck className="size-5" />
        </span>
        <h1 className="font-display text-2xl font-bold">Cadastre o autenticador</h1>
        <p className="mt-1 text-sm text-muted">
          O portal exige segundo fator. Leia o QR com Google Authenticator, Microsoft Authenticator ou 1Password e digite o código que aparecer.
          O cadastro vale por {Math.round(enrollment.expiresInSec / 60)} minutos.
        </p>
      </div>
      <div className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-4">
        <Qr value={enrollment.otpauthUrl} size={132} label="QR do autenticador" />
        <div className="min-w-0 text-xs text-muted">
          <p>Sem câmera? Digite a chave:</p>
          <p className="mt-1 font-mono text-[13px] break-all text-ink">{enrollment.secret.replace(/(.{4})/g, '$1 ').trim()}</p>
        </div>
      </div>
      <CodeInput value={code} onChange={onCode} />
      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" variant="dark" loading={busy} disabled={code.length !== 6}>
        Confirmar e entrar
      </Button>
      {footer}
    </form>
  );
}

/** Coluna da marca, ao lado dos formulários de acesso (a API ainda não publica a marca antes do login). */
export function AuthAside() {
  return (
    <section className="relative hidden flex-col justify-between overflow-hidden border-r border-line bg-surface p-10 text-ink lg:flex">
      <div className="flex items-center gap-3">
        <Mark className="size-10" />
        <span className="font-display text-lg font-semibold">RecarPlug · portal interno</span>
      </div>
      <div className="max-w-md">
        <p className="font-display text-4xl leading-tight font-bold">Clientes, atendimento e repasses da rede.</p>
        <p className="mt-4 text-muted">
          Uso da equipe RecarPlug: cadastre os clientes e a conta do Dono, atenda os motoristas e confira o dinheiro. Clientes entram pelo portal Gestão.
        </p>
      </div>
      <p className="text-xs text-muted">Acesso só com autenticador (TOTP). Ações sensíveis ficam registradas na auditoria.</p>
      <div className="pointer-events-none absolute -right-24 -bottom-24 size-80 rounded-full bg-brand/20 blur-3xl" />
    </section>
  );
}

/** Cabeçalho compacto da marca no celular, acima do formulário. */
export function AuthMobileBrand() {
  return (
    <div className="mb-8 flex items-center gap-3 lg:hidden">
      <Mark className="size-9" />
      <span className="font-display font-semibold">RecarPlug · portal interno</span>
    </div>
  );
}
