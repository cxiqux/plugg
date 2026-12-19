import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { isStepUpCancelled, requestStepUp } from '@/auth/step-up';
import { Banner, Button, ErrorState, Field, LoadingState, Muted, Screen } from '@/components/ui';
import { isApiError } from '@/lib/api/client';
import { requestContactChange, updateProfile, useProfile } from '@/lib/api/drivers';
import { messageFor } from '@/lib/api/errors';
import { qk, queryClient } from '@/lib/api/query';
import type { Profile } from '@/lib/api/types';
import { formatPhoneE164, isValidEmail, isValidMobileBR, maskPhoneBR, onlyDigits } from '@/lib/documents';

/**
 * Troca de e-mail/celular (POST /v1/drivers/me/contact-change). Sempre começa com o código
 * de segurança por SMS (step-up) no celular confirmado.
 *  - e-mail: troca na hora, sem código no e-mail novo;
 *  - celular: depois, código por SMS no número novo.
 */
export default function ChangeContact() {
  const { tipo } = useLocalSearchParams<{ tipo?: string }>();
  const kind: 'email' | 'phone' = tipo === 'phone' ? 'phone' : 'email';
  const profile = useProfile();

  return (
    <Screen edges={['bottom']}>
      {profile.isPending ? (
        <LoadingState />
      ) : profile.isError || !profile.data ? (
        <ErrorState message={messageFor(profile.error)} onRetry={() => profile.refetch()} />
      ) : (
        <ContactForm kind={kind} profile={profile.data} />
      )}
    </Screen>
  );
}

function ContactForm({ kind, profile: p }: { kind: 'email' | 'phone'; profile: Profile }) {
  // O código de segurança vai por SMS: sem celular confirmado, confirma o celular primeiro.
  if (!p.phoneVerified) return <ConfirmPhone profile={p} />;
  return <ContactFormInner kind={kind} profile={p} />;
}

/**
 * Celular ainda não confirmado: pede o código por SMS (PATCH /v1/drivers/me com o celular).
 * Acertar o código confirma o celular e renova a sessão deste aparelho.
 */
function ConfirmPhone({ profile: p }: { profile: Profile }) {
  const [value, setValue] = useState(() => maskPhoneBR(onlyDigits(formatPhoneE164(p.phone))));
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function send() {
    setError(null);
    if (!isValidMobileBR(value)) return setError('Celular com DDD, ex.: (11) 91234-5678');
    setSending(true);
    try {
      const r = await updateProfile({ phone: onlyDigits(value) });
      const challenge = r.otpChallenges[0];
      if (!challenge) {
        await queryClient.invalidateQueries({ queryKey: qk.profile });
        return router.back();
      }
      router.replace({ pathname: '/codigo', params: { challengeId: challenge.challengeId, para: value, destino: 'login' } });
    } catch (err) {
      setError(isApiError(err, 'duplicate_document') ? 'Este celular já está em outra conta.' : messageFor(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Confirmar celular' }} />
      <Banner
        tone="warning"
        icon="phone-portrait"
        title="Celular não confirmado"
        text="Os códigos de segurança vão por SMS. Confirme seu celular para trocar contatos e fazer ações sensíveis."
      />
      {error && <Banner tone="danger" icon="alert-circle" title="Não foi possível continuar" text={error} />}
      <Field
        label="Celular"
        placeholder="(11) 90000-0000"
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        value={value}
        onChangeText={(v) => setValue(maskPhoneBR(v))}
        maxLength={15}
        editable={!sending}
      />
      <Button label={sending ? 'Enviando…' : 'Enviar código por SMS'} disabled={sending || !value} onPress={send} />
    </>
  );
}

function ContactFormInner({ kind, profile: p }: { kind: 'email' | 'phone'; profile: Profile }) {
  const isEmail = kind === 'email';
  const current = isEmail ? p.email : formatPhoneE164(p.phone);

  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const normalized = isEmail ? value.trim().toLowerCase() : onlyDigits(value);
  const sameAsCurrent = isEmail ? normalized === current.toLowerCase() : normalized === onlyDigits(current);
  const valid = isEmail ? isValidEmail(normalized) : isValidMobileBR(normalized);

  async function send() {
    setError(null);
    if (!valid) return setError(isEmail ? 'E-mail inválido' : 'Celular com DDD, ex.: (11) 91234-5678');
    if (sameAsCurrent) return setError(`Este já é o seu ${isEmail ? 'e-mail' : 'celular'}.`);
    setSending(true);
    try {
      const token = await requestStepUp();
      const r = await requestContactChange(isEmail ? { email: normalized } : { phone: normalized }, token);
      if ('updated' in r) {
        // E-mail: trocado na hora.
        await queryClient.invalidateQueries({ queryKey: qk.profile });
        router.back();
        return;
      }
      router.replace({
        pathname: '/codigo',
        params: { challengeId: r.challengeId, para: maskPhoneBR(normalized), destino: 'contato' },
      });
    } catch (err) {
      if (isStepUpCancelled(err)) return;
      setError(isApiError(err, 'duplicate_document') ? `Este ${isEmail ? 'e-mail' : 'celular'} já está em outra conta.` : messageFor(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: isEmail ? 'Trocar e-mail' : 'Trocar celular' }} />
      {current ? <Muted>Atual: {current}</Muted> : null}
      {error && <Banner tone="danger" icon="alert-circle" title="Não foi possível continuar" text={error} />}
      <Field
        label={isEmail ? 'Novo e-mail' : 'Novo celular'}
        placeholder={isEmail ? 'voce@exemplo.com' : '(11) 90000-0000'}
        keyboardType={isEmail ? 'email-address' : 'phone-pad'}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete={isEmail ? 'email' : 'tel'}
        value={value}
        onChangeText={(v) => setValue(isEmail ? v : maskPhoneBR(v))}
        maxLength={isEmail ? 254 : 15}
        editable={!sending}
      />
      <Button label={sending ? 'Enviando…' : isEmail ? 'Salvar e-mail' : 'Enviar código'} disabled={sending || !value} onPress={send} />
      <Muted>
        {isEmail
          ? 'Para sua segurança, antes enviamos um código por SMS para o seu celular.'
          : 'Primeiro enviamos um código por SMS para o seu celular atual. Depois enviamos outro para este celular.'}
      </Muted>
    </>
  );
}
