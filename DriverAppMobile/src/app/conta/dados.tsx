import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Badge,
  Banner,
  Button,
  Card,
  Chip,
  ErrorState,
  Field,
  Kicker,
  ListRow,
  LoadingState,
  Muted,
  Screen,
} from '@/components/ui';
import { updateProfile, useProfile } from '@/lib/api/drivers';
import { fieldErrors, messageFor } from '@/lib/api/errors';
import { qk, queryClient } from '@/lib/api/query';
import type { Profile } from '@/lib/api/types';
import { formatPhoneE164, hideCpf, isValidCnpj, maskCnpj, onlyDigits } from '@/lib/documents';
import { space } from '@/theme/tokens';

/** Troca de e-mail ou celular pede 2FA (RN-M1-08). CPF não muda depois de validado. */
export default function PersonalData() {
  const profile = useProfile();
  if (profile.isPending) {
    return (
      <Screen edges={['bottom']}>
        <LoadingState />
      </Screen>
    );
  }
  if (profile.isError || !profile.data) {
    return (
      <Screen edges={['bottom']}>
        <ErrorState message={messageFor(profile.error)} onRetry={() => profile.refetch()} />
      </Screen>
    );
  }
  return <PersonalDataForm profile={profile.data} onRefresh={() => profile.refetch()} />;
}

function PersonalDataForm({ profile: p, onRefresh }: { profile: Profile; onRefresh: () => Promise<unknown> }) {
  // O formulário nasce com os dados do perfil; depois de salvar, o cache é atualizado com a resposta.
  const [name, setName] = useState(p.fullName);
  const [fiscalType, setFiscalType] = useState<'cpf' | 'cnpj'>(p.fiscalDocType);
  const [cnpj, setCnpj] = useState(p.fiscalDocType === 'cnpj' && p.fiscalDoc ? maskCnpj(p.fiscalDoc) : '');
  const [saving, setSaving] = useState<'name' | 'fiscal' | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  async function save(kind: 'name' | 'fiscal') {
    setErrors({});
    setMessage(null);
    const body =
      kind === 'name'
        ? { fullName: name.trim() }
        : fiscalType === 'cpf'
          ? { fiscalDocType: 'cpf' as const }
          : { fiscalDocType: 'cnpj' as const, fiscalDoc: onlyDigits(cnpj) };
    if (kind === 'name' && name.trim().length < 2) return setErrors({ fullName: 'Informe seu nome completo' });
    if (kind === 'fiscal' && fiscalType === 'cnpj' && !isValidCnpj(cnpj)) return setErrors({ fiscalDoc: 'CNPJ inválido' });
    setSaving(kind);
    try {
      const fresh = await updateProfile(body);
      queryClient.setQueryData<Profile>(qk.profile, fresh);
      setMessage({ tone: 'success', text: kind === 'name' ? 'Nome atualizado.' : 'Documento da nota atualizado.' });
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length) setErrors(fe);
      else setMessage({ tone: 'danger', text: messageFor(err) });
    } finally {
      setSaving(null);
    }
  }

  const nameChanged = name.trim() !== p.fullName;
  const fiscalChanged = fiscalType !== p.fiscalDocType || (fiscalType === 'cnpj' && onlyDigits(cnpj) !== (p.fiscalDoc ?? ''));
  const contact = (kind: 'email' | 'phone') => router.push({ pathname: '/conta/contato', params: { tipo: kind } });

  return (
    <Screen edges={['bottom']} onRefresh={onRefresh}>
      {message && (
        <Banner tone={message.tone} icon={message.tone === 'success' ? 'checkmark-circle' : 'alert-circle'} title={message.text} />
      )}
      <Field
        label="Nome completo"
        value={name}
        onChangeText={setName}
        autoCapitalize="words"
        autoComplete="name"
        error={errors.fullName}
        editable={saving !== 'name'}
      />
      {nameChanged && (
        <Button label={saving === 'name' ? 'Salvando…' : 'Salvar nome'} variant="dark" disabled={saving !== null} onPress={() => save('name')} />
      )}

      <Card style={{ paddingVertical: space.sm, gap: 0 }}>
        <ListRow icon="card" title="CPF" subtitle={p.cpf ? hideCpf(p.cpf) : 'Não informado'} chevron={false} />
        <ListRow
          icon="mail"
          title="E-mail"
          subtitle={p.email}
          onPress={() => contact('email')}
        />
        <ListRow
          icon="call"
          title="Celular"
          subtitle={p.phone ? formatPhoneE164(p.phone) : 'Não informado'}
          right={p.phone && !p.phoneVerified ? <Badge label="Confirmar" tone="warning" /> : undefined}
          onPress={() => contact('phone')}
        />
      </Card>

      <View style={{ gap: space.sm }}>
        <Kicker>Documento na nota fiscal</Kicker>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Chip label="Meu CPF" active={fiscalType === 'cpf'} onPress={() => setFiscalType('cpf')} />
          <Chip label="CNPJ" active={fiscalType === 'cnpj'} onPress={() => setFiscalType('cnpj')} />
        </View>
        {fiscalType === 'cnpj' && (
          <Field
            label="CNPJ"
            placeholder="00.000.000/0000-00"
            keyboardType="number-pad"
            value={cnpj}
            onChangeText={(v) => setCnpj(maskCnpj(v))}
            maxLength={18}
            error={errors.fiscalDoc}
          />
        )}
        {fiscalChanged && (
          <Button
            label={saving === 'fiscal' ? 'Salvando…' : 'Salvar documento'}
            variant="dark"
            disabled={saving !== null}
            onPress={() => save('fiscal')}
          />
        )}
      </View>

      <Banner
        tone="neutral"
        icon="key"
        title="Troca de e-mail ou celular"
        text="Pedimos um código no contato atual e outro no novo antes de confirmar a troca."
      />
      <Muted>O CPF não muda depois do cadastro. Se precisar corrigir, fale com o suporte.</Muted>
    </Screen>
  );
}
