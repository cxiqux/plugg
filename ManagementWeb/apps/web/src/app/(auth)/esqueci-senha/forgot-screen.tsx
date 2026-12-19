'use client';

import { messageFor } from '@plugga/core';
import { Mail } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AuthAside, AuthMobileBrand } from '@/components/totp';
import { Banner, Button, Field, Input } from '@/components/ui';
import { api } from '@/lib/api';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Pede o link de redefinição. A API responde igual exista ou não o e-mail (não revela quem tem acesso),
 * então a confirmação é sempre a mesma. O link vale por 60 minutos; o login continua pedindo o 2FA.
 */
export function ForgotScreen() {
  const [email, setEmail] = useState(useSearchParams().get('email') ?? '');
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const valid = EMAIL_RE.test(email.trim());

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setError(null);
    setBusy(true);
    try {
      await api.auth.forgotPassword({ email: email.trim() });
      setSent(email.trim());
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

          {sent ? (
            <div className="flex flex-col gap-4">
              <h1 className="font-display text-2xl font-bold">Confira seu e-mail</h1>
              <Banner tone="info">
                Se {sent} tiver acesso à gestão, enviamos um link para criar uma senha nova. Ele vale por 60 minutos e só pode ser usado uma vez.
              </Banner>
              <p className="text-sm text-muted">Não chegou? Olhe a caixa de spam ou peça de novo em alguns minutos.</p>
              <Button type="button" variant="secondary" onClick={() => setSent(null)}>
                Pedir de novo
              </Button>
              <Link href="/login" className="text-center text-sm text-muted underline">
                Voltar para o login
              </Link>
            </div>
          ) : (
            <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
              <div>
                <h1 className="font-display text-2xl font-bold">Esqueci minha senha</h1>
                <p className="mt-1 text-sm text-muted">Informe o e-mail de acesso. Enviamos um link para você criar uma senha nova.</p>
              </div>
              <Field label="E-mail" htmlFor="email">
                <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
              </Field>
              {error && (
                <p className="text-sm text-danger" role="alert">
                  {error}
                </p>
              )}
              <Button type="submit" variant="dark" loading={busy} disabled={!valid} icon={<Mail className="size-4" />}>
                Enviar link
              </Button>
              <Link href="/login" className="text-center text-sm text-muted underline">
                Voltar para o login
              </Link>
            </form>
          )}
        </div>
      </section>
    </main>
  );
}
