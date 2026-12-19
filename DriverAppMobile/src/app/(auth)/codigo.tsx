import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';

import { useSession } from '@/auth/session';
import { OtpInput, useResendTimer, type OtpInputHandle } from '@/components/otp-input';
import { Banner, Button, Muted, Screen, Title } from '@/components/ui';
import { resendOtp, verifyContactOtp, verifyOtp } from '@/lib/api/auth';
import { isApiError } from '@/lib/api/client';
import { messageFor } from '@/lib/api/errors';
import { qk, queryClient } from '@/lib/api/query';
import { afterSignIn } from '@/lib/navigation';

type Params = {
  challengeId?: string;
  /** Celular para exibir (digitado no cadastro ou na troca de celular). */
  para?: string;
  /** login | cadastro | contato */
  destino?: string;
};

/** Código de 6 dígitos por SMS (OtpChallenge). Cinco erros bloqueiam o fator (RN-M1-08). */
export default function Otp() {
  const p = useLocalSearchParams<Params>();
  const isSignup = p.destino === 'cadastro';
  const isContact = p.destino === 'contato';
  const challengeId = p.challengeId;
  const where = p.para || 'seu celular';

  const { signIn } = useSession();
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<{ title: string; text: string } | null>(null);
  const [locked, setLocked] = useState(false);
  const timer = useResendTimer();
  const lastTried = useRef<string | null>(null);
  const otpRef = useRef<OtpInputHandle>(null);

  async function confirm(value = code) {
    // Fluxo social ainda é protótipo (sem challengeId): mantém a navegação de antes.
    if (!challengeId) {
      await afterSignIn();
      return;
    }
    if (value.length !== 6 || submitting || locked) return;
    lastTried.current = value;
    setSubmitting(true);
    setError(null);
    setInfo(null);
    try {
      if (isContact) {
        // Troca de celular: a resposta é { updated, value }, sem tokens.
        await verifyContactOtp(challengeId, value);
        await queryClient.invalidateQueries({ queryKey: qk.profile });
        router.back();
        return;
      }
      // Confirma o celular, confia no aparelho e emite tokens.
      const tokens = await verifyOtp(challengeId, value);
      await signIn(tokens);
      await afterSignIn();
    } catch (err) {
      const isLocked = isApiError(err, 'factor_locked') || isApiError(err, 'not_found');
      if (isLocked) setLocked(true);
      setError(messageFor(err, 'otp'));
      setCode('');
      // Mantém o teclado aberto para digitar de novo.
      if (!isLocked) otpRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  }

  async function resend() {
    if (!challengeId || timer.wait > 0) return;
    setError(null);
    setInfo(null);
    try {
      await resendOtp(challengeId);
      setInfo({ title: 'Código reenviado', text: `Enviamos o código de novo para ${where}.` });
      setCode('');
      lastTried.current = null;
      timer.restart();
      otpRef.current?.focus();
    } catch (err) {
      if (isApiError(err, 'factor_locked')) setLocked(true);
      if (isApiError(err, 'rate_limited') && Number(err.extra.retryAfterSec) > 0) {
        timer.restart(Math.ceil(Number(err.extra.retryAfterSec)));
      }
      setError(messageFor(err, 'otp'));
    }
  }

  function onChange(digits: string) {
    setCode(digits);
    // Confirma sozinho ao completar, sem repetir o mesmo código já recusado.
    if (digits.length === 6 && digits !== lastTried.current) confirm(digits);
  }

  return (
    <Screen edges={[]}>
      <Title>Digite o código</Title>
      <Muted>Enviamos 6 dígitos por SMS para {where}.</Muted>
      {error && <Banner tone="danger" icon="alert-circle" title="Código não confirmado" text={error} />}
      {info && <Banner tone="success" icon="checkmark-circle" title={info.title} text={info.text} />}
      <OtpInput ref={otpRef} value={code} onChange={onChange} locked={locked} />
      {locked ? (
        isSignup ? (
          <Button label="Ir para o login" onPress={() => router.replace('/entrar')} />
        ) : (
          <Button label={isContact ? 'Voltar' : 'Voltar e entrar de novo'} onPress={() => router.back()} />
        )
      ) : (
        <>
          <Button
            label={submitting ? 'Confirmando…' : 'Confirmar'}
            disabled={submitting || (Boolean(challengeId) && code.length !== 6)}
            onPress={() => confirm()}
          />
          <Button
            label={timer.wait > 0 ? `Reenviar código em ${timer.label}` : 'Reenviar código'}
            variant="ghost"
            disabled={timer.wait > 0 || submitting || !challengeId}
            onPress={resend}
          />
        </>
      )}
    </Screen>
  );
}
