'use client';

import { isApiError, isEnrollment, messageFor, type AuthSession, type Enrollment, type NetworkOption } from '@plugga/core';
import { Building2, KeyRound, Smartphone } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { AuthAside, AuthMobileBrand, CodeInput, EnrollForm } from '@/components/totp';
import { Banner, Button, Field, Input } from '@/components/ui';
import { api } from '@/lib/api';
import { completeSignIn, useSession } from '@/lib/auth';

type Step =
  | { kind: 'credentials' }
  | { kind: 'network'; networks: NetworkOption[] }
  | { kind: 'totp' }
  | { kind: 'enroll'; enrollment: Enrollment['enrollment'] };

export function LoginScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const session = useSession();

  const [step, setStep] = useState<Step>({ kind: 'credentials' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  /** Rede escolhida quando o e-mail existe em mais de uma. */
  const [network, setNetwork] = useState<string | undefined>(undefined);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const next = params.get('next');
  const target = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';

  useEffect(() => {
    if (session.status === 'authenticated') router.replace(target);
  }, [session.status, router, target]);

  const reason =
    params.get('motivo') === 'inatividade' || (session.status === 'anonymous' && session.reason === 'idle')
      ? 'Sua sessão caiu depois de 15 minutos sem uso. Entre de novo.'
      : session.status === 'anonymous' && session.reason === 'expired'
        ? 'Sua sessão expirou. Entre de novo.'
        : null;

  async function finish(s: AuthSession) {
    await completeSignIn(s);
    router.replace(target);
  }

  /** Envia e-mail e senha (e o código, e a rede, quando já pedidos) e segue para o próximo passo. */
  async function attempt(opts: { totp?: string; network?: string } = {}) {
    setError(null);
    setBusy(true);
    try {
      const res = await api.auth.login({ email: email.trim(), password, totp: opts.totp, network: opts.network ?? network });
      if (isEnrollment(res)) {
        setCode('');
        setStep({ kind: 'enroll', enrollment: res.enrollment });
      } else {
        await finish(res);
      }
    } catch (err) {
      if (isApiError(err, 'totp_required')) {
        setCode('');
        setStep({ kind: 'totp' });
      } else if (isApiError(err, 'network_selection_required') && Array.isArray(err.extra.networks)) {
        setStep({ kind: 'network', networks: err.extra.networks as NetworkOption[] });
      } else if (opts.totp && isApiError(err, 'invalid_credentials')) {
        // A senha já passou: no passo do código, invalid_credentials é o código errado ou repetido.
        setError('Código incorreto ou já usado. Espere o próximo código do autenticador e tente de novo.');
        setCode('');
      } else {
        setError(messageFor(err));
        if (isApiError(err, 'account_locked')) setStep({ kind: 'credentials' });
      }
    } finally {
      setBusy(false);
    }
  }

  function submitCredentials(e: FormEvent) {
    e.preventDefault();
    setNetwork(undefined);
    void attempt({ network: undefined });
  }

  function chooseNetwork(n: string) {
    setNetwork(n);
    void attempt({ network: n });
  }

  function submitTotp(e: FormEvent) {
    e.preventDefault();
    void attempt({ totp: code });
  }

  async function submitEnroll(e: FormEvent) {
    e.preventDefault();
    if (step.kind !== 'enroll') return;
    setError(null);
    setBusy(true);
    try {
      await finish(await api.auth.confirmTotp({ enrollmentToken: step.enrollment.enrollmentToken, totp: code }));
    } catch (err) {
      if (isApiError(err, 'enrollment_expired')) {
        setStep({ kind: 'credentials' });
        setError(messageFor(err));
      } else {
        setError(isApiError(err, 'invalid_credentials') ? 'Código incorreto. Confira o horário do celular e tente de novo.' : messageFor(err));
        setCode('');
      }
    } finally {
      setBusy(false);
    }
  }

  const back = () => {
    setError(null);
    setStep({ kind: 'credentials' });
  };

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <AuthAside />

      <section className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-sm">
          <AuthMobileBrand />

          {reason && step.kind === 'credentials' && (
            <div className="mb-5">
              <Banner tone="warning">{reason}</Banner>
            </div>
          )}

          {step.kind === 'credentials' && (
            <form onSubmit={submitCredentials} className="flex flex-col gap-4" noValidate>
              <div>
                <h1 className="font-display text-2xl font-bold">Entrar</h1>
                <p className="mt-1 text-sm text-muted">Use o e-mail do convite e a sua senha.</p>
              </div>
              <Field label="E-mail" htmlFor="email">
                <Input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
              </Field>
              <Field label="Senha" htmlFor="password">
                <Input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </Field>
              {error && (
                <p className="text-sm text-danger" role="alert">
                  {error}
                </p>
              )}
              <Button type="submit" variant="dark" loading={busy} disabled={!email || !password} icon={<KeyRound className="size-4" />}>
                Continuar
              </Button>
              <Link href={email.trim() ? `/esqueci-senha?email=${encodeURIComponent(email.trim())}` : '/esqueci-senha'} className="text-center text-sm text-muted underline">
                Esqueci minha senha
              </Link>
            </form>
          )}

          {step.kind === 'network' && (
            <div className="flex flex-col gap-4">
              <div>
                <span className="mb-3 grid size-11 place-items-center rounded-2xl bg-ink/5">
                  <Building2 className="size-5" />
                </span>
                <h1 className="font-display text-2xl font-bold">Escolha a rede</h1>
                <p className="mt-1 text-sm text-muted">{email} tem acesso a mais de uma rede. Em qual quer entrar?</p>
              </div>
              <ul className="flex flex-col gap-2">
                {step.networks.map((n) => (
                  <li key={n.network}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => chooseNetwork(n.network)}
                      className="w-full rounded-xl border border-line bg-surface px-4 py-3 text-left hover:border-ink disabled:opacity-50"
                    >
                      <span className="block font-medium">{n.name}</span>
                      <span className="text-xs text-muted">{n.network}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {error && (
                <p className="text-sm text-danger" role="alert">
                  {error}
                </p>
              )}
              <Button variant="ghost" onClick={back}>
                Voltar
              </Button>
            </div>
          )}

          {step.kind === 'totp' && (
            <form onSubmit={submitTotp} className="flex flex-col gap-4">
              <div>
                <span className="mb-3 grid size-11 place-items-center rounded-2xl bg-ink/5">
                  <Smartphone className="size-5" />
                </span>
                <h1 className="font-display text-2xl font-bold">Código do autenticador</h1>
                <p className="mt-1 text-sm text-muted">Abra o app autenticador e digite o código de 6 dígitos de {email}.</p>
              </div>
              <CodeInput value={code} onChange={setCode} />
              {error && (
                <p className="text-sm text-danger" role="alert">
                  {error}
                </p>
              )}
              <Button type="submit" variant="dark" loading={busy} disabled={code.length !== 6}>
                Entrar
              </Button>
              <Button variant="ghost" onClick={back}>
                Voltar
              </Button>
            </form>
          )}

          {step.kind === 'enroll' && (
            <EnrollForm
              enrollment={step.enrollment}
              code={code}
              onCode={setCode}
              onSubmit={submitEnroll}
              busy={busy}
              error={error}
              footer={
                <Button variant="ghost" onClick={back}>
                  Voltar
                </Button>
              }
            />
          )}
        </div>
      </section>
    </main>
  );
}
