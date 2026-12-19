'use client';

import { isApiError, messageFor, type Enrollment } from '@plugga/core';
import { KeyRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AuthAside, AuthMobileBrand, EnrollForm } from '@/components/totp';
import { Banner, Button, Field, Input } from '@/components/ui';
import { api } from '@/lib/api';
import { completeSignIn } from '@/lib/auth';

/** A API exige pelo menos 10 caracteres na senha do convite. */
const MIN_PASSWORD = 10;

type Step = { kind: 'password' } | { kind: 'enroll'; enrollment: Enrollment['enrollment'] };

/**
 * Convite: a pessoa define a senha, cadastra o autenticador e já entra.
 * O token vem no link (`/convite?token=…`), que quem convidou recebe uma única vez.
 */
export function InviteScreen() {
  const router = useRouter();
  const token = useSearchParams().get('token') ?? '';

  const [step, setStep] = useState<Step>({ kind: 'password' });
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const mismatch = confirm.length > 0 && confirm !== password;
  const canSubmit = password.length >= MIN_PASSWORD && password === confirm && !busy;

  async function submitPassword(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api.auth.acceptInvite({ token, password });
      setCode('');
      setStep({ kind: 'enroll', enrollment: res.enrollment });
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitEnroll(e: FormEvent) {
    e.preventDefault();
    if (step.kind !== 'enroll') return;
    setError(null);
    setBusy(true);
    try {
      await completeSignIn(await api.auth.confirmTotp({ enrollmentToken: step.enrollment.enrollmentToken, totp: code }));
      router.replace('/');
    } catch (err) {
      if (isApiError(err, 'enrollment_expired')) {
        // O convite já foi aceito: a senha vale; o login recomeça o cadastro do autenticador.
        setError('O cadastro do autenticador expirou. Entre com o seu e-mail e a senha que você acabou de criar.');
      } else {
        setError(isApiError(err, 'invalid_credentials') ? 'Código incorreto. Confira o horário do celular e tente de novo.' : messageFor(err));
      }
      setCode('');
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
              <h1 className="font-display text-2xl font-bold">Convite</h1>
              <Banner tone="warning">Este link de convite está incompleto. Peça o link de novo a quem convidou você.</Banner>
              <Link href="/login" className="text-sm font-medium underline">
                Já tenho acesso: entrar
              </Link>
            </div>
          ) : step.kind === 'password' ? (
            <form onSubmit={submitPassword} className="flex flex-col gap-4" noValidate>
              <div>
                <h1 className="font-display text-2xl font-bold">Aceitar convite</h1>
                <p className="mt-1 text-sm text-muted">Crie a sua senha. Depois você cadastra o autenticador do celular e já entra no portal.</p>
              </div>
              <Field label="Senha" htmlFor="password" hint={`Pelo menos ${MIN_PASSWORD} caracteres.`}>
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
                Criar senha
              </Button>
              <Link href="/login" className="text-center text-sm text-muted underline">
                Já tenho acesso: entrar
              </Link>
            </form>
          ) : (
            <EnrollForm
              enrollment={step.enrollment}
              code={code}
              onCode={setCode}
              onSubmit={submitEnroll}
              busy={busy}
              error={error}
              footer={
                <Link href="/login" className="text-center text-sm text-muted underline">
                  Ir para o login
                </Link>
              }
            />
          )}
        </div>
      </section>
    </main>
  );
}
