'use client';

import { messageFor } from '@plugga/core';
import { KeyRound } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AuthAside, AuthMobileBrand } from '@/components/totp';
import { Banner, Button, Field, Input } from '@/components/ui';
import { api } from '@/lib/api';

/** A API exige pelo menos 10 caracteres. */
const MIN_PASSWORD = 10;

/**
 * Nova senha com o token do link (`/redefinir-senha?token=…`, uso único, 60 min). A troca encerra as
 * sessões abertas; o login seguinte pede a senha nova e o código do autenticador.
 */
export function ResetScreen() {
  const token = useSearchParams().get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const mismatch = confirm.length > 0 && confirm !== password;
  const canSubmit = password.length >= MIN_PASSWORD && password === confirm && !busy;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setError(null);
    setBusy(true);
    try {
      await api.auth.resetPassword({ token, password });
      setDone(true);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <AuthAside />

      <section className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-sm">
          <AuthMobileBrand />

          {!token ? (
            <div className="flex flex-col gap-4">
              <h1 className="font-display text-2xl font-bold">Redefinir senha</h1>
              <Banner tone="warning">Este link está incompleto. Peça um link novo em &ldquo;Esqueci minha senha&rdquo;.</Banner>
              <Link href="/esqueci-senha" className="text-sm font-medium underline">
                Pedir um link novo
              </Link>
            </div>
          ) : done ? (
            <div className="flex flex-col gap-4">
              <h1 className="font-display text-2xl font-bold">Senha alterada</h1>
              <Banner tone="success">Pronto. Entre com o seu e-mail, a senha nova e o código do autenticador.</Banner>
              <Link href="/login" className="text-center text-sm font-medium underline">
                Ir para o login
              </Link>
            </div>
          ) : (
            <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
              <div>
                <h1 className="font-display text-2xl font-bold">Criar senha nova</h1>
                <p className="mt-1 text-sm text-muted">Ao trocar, as sessões abertas são encerradas. O autenticador do celular continua o mesmo.</p>
              </div>
              <Field label="Senha nova" htmlFor="password" hint={`Pelo menos ${MIN_PASSWORD} caracteres.`}>
                <Input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
              </Field>
              <Field label="Repita a senha" htmlFor="confirm" error={mismatch ? 'As senhas não são iguais.' : undefined}>
                <Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              </Field>
              {error && (
                <p className="text-sm text-danger" role="alert">
                  {error}
                </p>
              )}
              <Button type="submit" variant="dark" loading={busy} disabled={!canSubmit} icon={<KeyRound className="size-4" />}>
                Salvar senha
              </Button>
              <Link href="/esqueci-senha" className="text-center text-sm text-muted underline">
                Pedir um link novo
              </Link>
            </form>
          )}
        </div>
      </section>
    </main>
  );
}
