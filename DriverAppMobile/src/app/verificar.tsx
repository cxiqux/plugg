import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { cancelStepUp, completeStepUp } from '@/auth/step-up';
import { OtpInput, useResendTimer, type OtpInputHandle } from '@/components/otp-input';
import { Banner, Button, Muted, Screen, Title } from '@/components/ui';
import { requestStepUpCode, resendOtp, verifyStepUpOtp, type OtpChannel } from '@/lib/api/auth';
import { isApiError } from '@/lib/api/client';
import { useProfile } from '@/lib/api/drivers';
import { messageFor } from '@/lib/api/errors';
import { formatPhoneE164 } from '@/lib/documents';

/**
 * Confirmação de ação sensível (step-up): manda um código por SMS para o celular confirmado
 * e devolve o token de uso único para quem chamou requestStepUp().
 */
export default function VerifyIdentity() {
  const profile = useProfile();
  const p = profile.data;
  // Só SMS: sem celular confirmado não há como confirmar a ação.
  const channels: OtpChannel[] = p?.phoneVerified && p.phone ? ['sms'] : [];

  const [channel, setChannel] = useState<OtpChannel | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const timer = useResendTimer();
  const otpRef = useRef<OtpInputHandle>(null);
  const lastTried = useRef<string | null>(null);

  // Sair da tela sem concluir cancela o pedido (no-op se já concluiu).
  useEffect(() => () => cancelStepUp(), []);

  // Envia o código assim que o perfil confirma o celular.
  const preferred = channels[0] ?? null;
  useEffect(() => {
    if (preferred && !channel) send(preferred);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preferred]);

  async function send(ch: OtpChannel) {
    setChannel(ch);
    setSending(true);
    setError(null);
    setCode('');
    setLocked(false);
    lastTried.current = null;
    try {
      const r = await requestStepUpCode();
      setChallengeId(r.challengeId);
      timer.restart();
      otpRef.current?.focus();
    } catch (err) {
      setChallengeId(null);
      setError(messageFor(err));
    } finally {
      setSending(false);
    }
  }

  async function confirm(value: string) {
    if (!challengeId || value.length !== 6 || submitting || locked) return;
    lastTried.current = value;
    setSubmitting(true);
    setError(null);
    try {
      const r = await verifyStepUpOtp(challengeId, value);
      completeStepUp(r.stepUpToken);
      router.back();
    } catch (err) {
      const isLocked = isApiError(err, 'factor_locked') || isApiError(err, 'otp_expired');
      if (isLocked) setLocked(true);
      setError(messageFor(err, 'otp'));
      setCode('');
      if (!isLocked) otpRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  }

  async function resend() {
    if (!challengeId || timer.wait > 0) return;
    setError(null);
    try {
      await resendOtp(challengeId);
      setCode('');
      lastTried.current = null;
      timer.restart();
      otpRef.current?.focus();
    } catch (err) {
      if (isApiError(err, 'rate_limited') && Number(err.extra.retryAfterSec) > 0) timer.restart(Number(err.extra.retryAfterSec));
      setError(messageFor(err, 'otp'));
    }
  }

  function onChange(digits: string) {
    setCode(digits);
    if (digits.length === 6 && digits !== lastTried.current) confirm(digits);
  }

  const where = formatPhoneE164(p?.phone) || 'seu celular';

  if (profile.isPending) {
    return (
      <Screen edges={['bottom']}>
        <Muted>Carregando…</Muted>
      </Screen>
    );
  }

  if (!channels.length) {
    return (
      <Screen edges={['bottom']}>
        <Banner
          tone="warning"
          icon="alert-circle"
          title="Celular não confirmado"
          text="O código de confirmação vai por SMS. Confirme seu celular para fazer esta ação."
        />
        <Button label="Confirmar celular" onPress={() => router.replace({ pathname: '/conta/contato', params: { tipo: 'phone' } })} />
        <Button label="Voltar" variant="outline" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']}>
      <Title>Digite o código</Title>
      <Muted>
        {sending
          ? 'Enviando o código…'
          : `Para sua segurança, enviamos 6 dígitos por SMS para ${where}. O código vale para esta ação.`}
      </Muted>
      {error && <Banner tone="danger" icon="alert-circle" title="Não foi possível confirmar" text={error} />}
      <OtpInput ref={otpRef} value={code} onChange={onChange} locked={locked || !challengeId} />
      {locked ? (
        <Button label="Enviar um novo código" onPress={() => channel && send(channel)} />
      ) : (
        <>
          <Button
            label={submitting ? 'Confirmando…' : 'Confirmar'}
            disabled={submitting || code.length !== 6}
            onPress={() => confirm(code)}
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
