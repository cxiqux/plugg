import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

// Login social desativado por enquanto (ver o comentário no JSX).
// import { SocialLogin } from '@/components/social-login';
import { Banner, Button, Field, Muted, Screen, Title } from '@/components/ui';
import { signup } from '@/lib/api/auth';
import { isApiError } from '@/lib/api/client';
import { messageFor } from '@/lib/api/errors';
import { config } from '@/lib/config';
import { isValidCpf, isValidEmail, isValidMobileBR, maskCpf, maskPhoneBR, onlyDigits } from '@/lib/documents';
import { useBrand } from '@/theme/brand-context';
import { fonts, palette, radius, space } from '@/theme/tokens';

type FieldName = 'fullName' | 'cpf' | 'phone' | 'email' | 'password';
type FieldErrors = Partial<Record<FieldName, string>>;

/** Mesmas regras do schema de POST /v1/drivers, para errar antes de ir à rede. */
function validate(v: Record<FieldName, string>, fromSocial: boolean): FieldErrors {
  const e: FieldErrors = {};
  if (!isValidCpf(v.cpf)) e.cpf = 'CPF inválido';
  if (!isValidMobileBR(v.phone)) e.phone = 'Celular com DDD, ex.: (11) 91234-5678';
  if (!fromSocial) {
    if (v.fullName.trim().length < 2) e.fullName = 'Informe seu nome completo';
    if (!isValidEmail(v.email)) e.email = 'E-mail inválido';
    if (v.password.length < 8) e.password = 'Mínimo de 8 caracteres';
  }
  return e;
}

/**
 * Cadastro (Fluxo 1). Conta social nova nasce em pending_profile e só completa
 * CPF, celular e termos (RN-M1-22). Nome, CPF, e-mail e celular são obrigatórios (RN-M1-01).
 */
export default function SignUp() {
  const { social } = useLocalSearchParams<{ social?: string }>();
  const fromSocial = social === '1';
  const brand = useBrand();
  const [values, setValues] = useState<Record<FieldName, string>>({
    fullName: '',
    cpf: '',
    phone: '',
    email: '',
    password: '',
  });
  const [terms, setTerms] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const set = (name: FieldName) => (text: string) => {
    const v = name === 'cpf' ? maskCpf(text) : name === 'phone' ? maskPhoneBR(text) : text;
    setValues((cur) => ({ ...cur, [name]: v }));
    if (errors[name]) setErrors((cur) => ({ ...cur, [name]: undefined }));
  };

  async function onSubmit() {
    if (!terms || submitting) return;
    // Conta social ainda é protótipo: completar perfil entra junto com o login social.
    if (fromSocial) {
      router.push('/codigo?canal=sms&destino=cadastro');
      return;
    }
    const local = validate(values, fromSocial);
    setErrors(local);
    setFormError(null);
    if (Object.keys(local).length) return;

    setSubmitting(true);
    try {
      const res = await signup({
        fullName: values.fullName.trim(),
        cpf: onlyDigits(values.cpf),
        email: values.email.trim().toLowerCase(),
        phone: onlyDigits(values.phone),
        password: values.password,
        consents: [
          { purpose: 'terms', version: config.termsVersion },
          ...(marketing ? [{ purpose: 'marketing' as const, version: config.termsVersion }] : []),
        ],
      });
      // A API manda um único código, por SMS, para o celular informado.
      const first = res.otpChallenges.find((c) => c.channel === 'sms');
      if (!first) throw new Error('Cadastro sem desafio de código');
      router.push({
        pathname: '/codigo',
        params: {
          challengeId: first.challengeId,
          canal: first.channel,
          para: values.phone,
          destino: 'cadastro',
        },
      });
    } catch (err) {
      if (isApiError(err, 'validation_error') && Array.isArray(err.extra.errors)) {
        const fromApi: FieldErrors = {};
        for (const i of err.extra.errors as { field: string; message: string }[]) {
          if (i.field in values) fromApi[i.field as FieldName] = i.message;
          else setFormError(i.message);
        }
        setErrors(fromApi);
        if (!Object.keys(fromApi).length) setFormError((cur) => cur ?? messageFor(err));
      } else if (isApiError(err, 'duplicate_document')) {
        const field = String(err.extra.field) as FieldName;
        if (field in values) setErrors({ [field]: messageFor(err) });
        else setFormError(messageFor(err));
      } else {
        setFormError(messageFor(err));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen edges={[]}>
      <Title>{fromSocial ? 'Complete seu cadastro' : 'Criar conta'}</Title>
      {fromSocial ? (
        <Banner
          tone="info"
          title="Falta pouco"
          text="Precisamos do CPF e do celular para liberar a carteira. O CPF é validado antes do primeiro pagamento."
        />
      ) : null}
      {/* Login social desativado por enquanto: cadastro só com e-mail e senha. Para reativar, volte o <SocialLogin /> no lugar do null acima. */}

      {formError && <Banner tone="danger" icon="alert-circle" title="Não foi possível criar a conta" text={formError} />}

      {!fromSocial && (
        <Field
          label="Nome completo"
          placeholder="Como no documento"
          autoComplete="name"
          textContentType="name"
          autoCapitalize="words"
          value={values.fullName}
          onChangeText={set('fullName')}
          error={errors.fullName}
          editable={!submitting}
        />
      )}
      <Field
        label="CPF"
        placeholder="000.000.000-00"
        keyboardType="number-pad"
        hint="Usado para emitir recibos e validar a carteira."
        value={values.cpf}
        onChangeText={set('cpf')}
        error={errors.cpf}
        maxLength={14}
        editable={!submitting}
      />
      <Field
        label="Celular"
        placeholder="(11) 90000-0000"
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        value={values.phone}
        onChangeText={set('phone')}
        error={errors.phone}
        maxLength={15}
        editable={!submitting}
      />
      {!fromSocial && (
        <>
          <Field
            label="E-mail"
            placeholder="voce@exemplo.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            value={values.email}
            onChangeText={set('email')}
            error={errors.email}
            editable={!submitting}
          />
          <Field
            label="Senha"
            secureTextEntry
            hint="Mínimo de 8 caracteres."
            autoComplete="new-password"
            textContentType="newPassword"
            value={values.password}
            onChangeText={set('password')}
            error={errors.password}
            editable={!submitting}
          />
        </>
      )}

      <View style={{ gap: space.md }}>
        <Check checked={terms} onPress={() => setTerms(!terms)} color={brand.primaryColor}>
          Li e aceito os{' '}
          <Text style={styles.link} onPress={() => WebBrowser.openBrowserAsync(brand.texts.termsUrl)}>
            termos de uso
          </Text>{' '}
          e a{' '}
          <Text style={styles.link} onPress={() => WebBrowser.openBrowserAsync(brand.texts.privacyUrl)}>
            política de privacidade
          </Text>
          .
        </Check>
        <Check checked={marketing} onPress={() => setMarketing(!marketing)} color={brand.primaryColor}>
          Quero receber ofertas do operador. (Opcional)
        </Check>
      </View>

      <Button label={submitting ? 'Criando conta…' : 'Continuar'} disabled={!terms || submitting} onPress={onSubmit} />
      <Muted style={{ textAlign: 'center' }}>Vamos enviar um código por SMS para o seu celular.</Muted>
    </Screen>
  );
}

function Check({
  checked,
  onPress,
  children,
  color,
}: {
  checked: boolean;
  onPress: () => void;
  children: React.ReactNode;
  color: string;
}) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={onPress} style={styles.check}>
      <View style={[styles.box, checked && { backgroundColor: palette.ink, borderColor: palette.ink }]}>
        {checked && <Ionicons name="checkmark" size={14} color={color} />}
      </View>
      <Text style={styles.checkText}>{children}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  check: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: palette.faint,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkText: { flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: palette.slate },
  link: { fontFamily: fonts.bodySemi, color: palette.ink, textDecorationLine: 'underline', borderRadius: radius.sm },
});
