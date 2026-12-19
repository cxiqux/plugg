import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';

import { useSession } from '@/auth/session';
import { OtpInput, useResendTimer, type OtpInputHandle } from '@/components/otp-input';
import { Banner, Button, Field, Muted, Screen, Title } from '@/components/ui';
import { forgotPassword, resendOtp, resetPassword } from '@/lib/api/auth';
import { isApiError } from '@/lib/api/client';
import { messageFor } from '@/lib/api/errors';
import { isValidMobileBR, maskPhoneBR, onlyDigits } from '@/lib/documents';

/**
 * Esqueci a senha: código por SMS no celular confirmado + nova senha
 * (POST /v1/auth/password/forgot e /reset). A troca encerra todas as sessões.
 */
export default function ForgotPassword() {
  const params = useLocalSearchParams<{ phone?: string }>();
  const { status, forgetSession } = useSession();
  const [phone, setPhone] = useState(maskPhoneBR(params.phone ?? ''));
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const timer = useResendTimer();
  const otpRef = useRef<OtpInputHandle>(null);

  async function sendCode() {
    setError(null);
    if (!isValidMobileBR(phone)) return setError('Informe o celular da sua conta, com DDD.');
    setBusy(true);
    try {
      // A API responde igual mesmo se o celular não existir (não revela contas).
      const r = await forgotPassword(onlyDigits(phone));
      setChallengeId(r.challengeId);
      setLocked(false);
      setCode('');
      timer.restart();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (!challengeId || timer.wait > 0) return;
    setError(null);
    try {
      await resendOtp(challengeId);
      setCode('');
      timer.restart();
      otpRef.current?.focus();
    } catch (err) {
      if (isApiError(err, 'rate_limited') && Number(err.extra.retryAfterSec) > 0) timer.restart(Number(err.extra.retryAfterSec));
      setError(messageFor(err, 'otp'));
    }
  }

  async function save() {
    setError(null);
    if (code.length !== 6) return setError('Digite os 6 dígitos do código.');
    if (password.length < 8) return setError('A nova senha precisa ter pelo menos 8 caracteres.');
    if (password !== confirmation) return setError('As senhas não conferem.');
    setBusy(true);
    try {
      await resetPassword(challengeId!, code, password);
      // A API encerra todas as sessões: se havia uma neste aparelho, ela já não vale.
      if (status === 'signedIn') await forgetSession();
      router.replace({ pathname: '/entrar', params: { aviso: 'senha' } });
    } catch (err) {
      if (isApiError(err, 'factor_locked') || isApiError(err, 'otp_expired')) setLocked(true);
      setError(messageFor(err, 'otp'));
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={[]}>
      <Title>Nova senha</Title>
      {error && <Banner tone="danger" icon="alert-circle" title="Não foi possível continuar" text={error} />}
      {!challengeId ? (
        <>
          <Muted>Enviamos um código por SMS para o celular confirmado da sua conta.</Muted>
          <Field
            label="Celular"
            placeholder="(11) 90000-0000"
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            value={phone}
            onChangeText={(t) => setPhone(maskPhoneBR(t))}
            editable={!busy}
          />
          <Button label={busy ? 'Enviando…' : 'Enviar código'} disabled={busy || !phone} onPress={sendCode} />
        </>
      ) : (
        <>
          <Muted>Se {phone} for o celular confirmado de uma conta, enviamos um código de 6 dígitos por SMS.</Muted>
          <OtpInput ref={otpRef} value={code} onChange={setCode} locked={locked} />
          {locked ? (
            <Button label="Pedir um novo código" variant="outline" onPress={sendCode} disabled={busy} />
          ) : (
            <Button
              label={timer.wait > 0 ? `Reenviar código em ${timer.label}` : 'Reenviar código'}
              variant="ghost"
              disabled={timer.wait > 0 || busy}
              onPress={resend}
            />
          )}
          <Field
            label="Nova senha"
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            hint="Mínimo de 8 caracteres."
            value={password}
            onChangeText={setPassword}
          />
          <Field
            label="Repita a nova senha"
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            value={confirmation}
            onChangeText={setConfirmation}
            onSubmitEditing={save}
          />
          <Button label={busy ? 'Salvando…' : 'Salvar nova senha'} disabled={busy || locked} onPress={save} />
          <Muted>Por segurança, todos os aparelhos saem da conta depois da troca.</Muted>
        </>
      )}
    </Screen>
  );
}
