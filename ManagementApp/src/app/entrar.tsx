import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Mark } from '@/components/domain';
import { Banner, Button, Chip, Field, Muted, Screen, Section, Title } from '@/components/ui';
import { useSession } from '@/auth/session';
import { forgotPassword, login, logout } from '@/lib/api/auth';
import { isApiError } from '@/lib/api/client';
import { messageFor } from '@/lib/api/errors';
import { clearTokens, saveTokens } from '@/lib/api/tokens';
import { isEnrollment, type LoginResponse } from '@/lib/api/types';
import { config } from '@/lib/config';
import { roleLabel } from '@/lib/labels';
import { canUseApp } from '@/lib/permissions';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, DEMO_TOTP } from '@/mock/seed';
import { brand, fonts, palette, space } from '@/theme/tokens';

type Notice = { tone: 'danger' | 'warning' | 'info'; title: string; text?: string } | null;

/**
 * Login em dois passos: primeiro e-mail e senha; o campo do código só aparece quando a API
 * confirma a senha (responde `totp_required`). No segundo passo vão de novo os três, porque a
 * API confere tudo na mesma chamada que abre a sessão. "Esqueci minha senha" pede o link por e-mail;
 * a troca acontece no portal web (/redefinir-senha), e o autenticador continua o mesmo.
 */
type Step = 'credentials' | 'code' | 'forgot';

export default function Entrar() {
  const { signIn, endReason } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string; totp?: string }>({});
  const [notice, setNotice] = useState<Notice>(
    endReason === 'idle'
      ? { tone: 'info', title: 'Sua sessão expirou', text: 'O app sai sozinho depois de 15 minutos sem uso. Entre de novo para continuar.' }
      : endReason === 'expired'
        ? { tone: 'info', title: 'Sua sessão expirou', text: 'Entre de novo para continuar.' }
        : null,
  );
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<Step>('credentials');

  function validCredentials(values: { email: string; password: string }) {
    const next: typeof errors = {};
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(values.email.trim())) next.email = 'E-mail incompleto.';
    if (!values.password) next.password = 'Informe a senha.';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  /** Sessão aberta (ou cadastro do autenticador pendente): decide para onde ir. */
  async function finish(res: LoginResponse) {
    if (isEnrollment(res)) {
      setNotice({
        tone: 'warning',
        title: 'Configure o autenticador para usar o app',
        text: 'Sua conta ainda não tem o autenticador. Cadastre no primeiro acesso ao portal web e volte aqui com o código de 6 dígitos.',
      });
      return;
    }
    // EF M2: financeiro e atendimento não usam o app (a API real ainda deixa entrar).
    if (!canUseApp(res.operator.role)) {
      // Encerra na API a sessão que o login abriu e não guarda nada no aparelho.
      await saveTokens(res);
      await logout().catch(() => undefined);
      await clearTokens();
      setNotice({
        tone: 'warning',
        title: 'Seu perfil usa o portal web',
        text: `O app de gestão é para dono, gerente e operador. O perfil ${roleLabel[res.operator.role]} trabalha pelo portal web.`,
      });
      backToCredentials();
      return;
    }
    await signIn(res);
    router.replace('/inicio');
  }

  /** Passo 1: só e-mail e senha. Senha certa → a API pede o código (`totp_required`). */
  async function submitCredentials() {
    if (!validCredentials({ email, password })) return;
    setBusy(true);
    setNotice(null);
    try {
      await finish(await login({ email: email.trim(), password }));
    } catch (err) {
      if (isApiError(err, 'totp_required')) {
        setTotp('');
        setErrors({});
        setStep('code');
        return;
      }
      setNotice({
        tone: 'danger',
        title: 'Não foi possível entrar',
        text: isApiError(err, 'invalid_credentials') ? 'E-mail ou senha incorretos.' : messageFor(err),
      });
    } finally {
      setBusy(false);
    }
  }

  /** Passo 2: código do autenticador (vai junto com e-mail e senha). */
  async function submitCode(values = { email, password, totp }) {
    if (!/^\d{6}$/.test(values.totp)) {
      setErrors({ totp: 'Código do autenticador incompleto.' });
      return;
    }
    setErrors({});
    setBusy(true);
    setNotice(null);
    try {
      await finish(await login({ email: values.email.trim(), password: values.password, totp: values.totp }));
    } catch (err) {
      // A senha já foi aceita no passo 1: aqui, credencial recusada é o código.
      const wrongCode = isApiError(err, 'invalid_credentials');
      setNotice({
        tone: 'danger',
        title: wrongCode ? 'Código incorreto' : 'Não foi possível entrar',
        text: wrongCode ? 'Confira o código de 6 dígitos no autenticador e tente de novo.' : messageFor(err),
      });
      setTotp('');
      // Bloqueio ou sessão perdida: volta para o começo.
      if (isApiError(err, 'account_locked')) backToCredentials();
    } finally {
      setBusy(false);
    }
  }

  /** Esqueci minha senha: pede o link por e-mail. A resposta é a mesma exista ou não o e-mail. */
  async function submitForgot() {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setErrors({ email: 'E-mail incompleto.' });
      return;
    }
    setErrors({});
    setBusy(true);
    setNotice(null);
    try {
      await forgotPassword(email.trim());
      setStep('credentials');
      setPassword('');
      setNotice({
        tone: 'info',
        title: 'Confira seu e-mail',
        text: `Se ${email.trim()} tiver acesso à gestão, enviamos um link para criar uma senha nova. Ele vale por 60 minutos e abre no portal web. Depois, entre aqui com a senha nova.`,
      });
    } catch (err) {
      setNotice({ tone: 'danger', title: 'Não foi possível pedir o link', text: messageFor(err) });
    } finally {
      setBusy(false);
    }
  }

  function backToCredentials() {
    setStep('credentials');
    setTotp('');
    setErrors({});
  }

  function demo(accountEmail: string) {
    // Demonstração: preenche tudo e entra direto, sem parar no passo do código.
    const values = { email: accountEmail, password: DEMO_PASSWORD, totp: DEMO_TOTP };
    setEmail(values.email);
    setPassword(values.password);
    setTotp(values.totp);
    setStep('code');
    void submitCode(values);
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.brand}>
        <Mark size={36} />
        <Text style={styles.brandName}>{brand.displayName}</Text>
      </View>
      <View style={{ gap: space.sm }}>
        <Title>{step === 'forgot' ? 'Esqueci minha senha' : 'Entrar'}</Title>
        <Muted>
          {step === 'credentials'
            ? 'E-mail e senha de trabalho. O app sai sozinho depois de 15 minutos parado.'
            : step === 'forgot'
              ? 'Informe o e-mail de trabalho. Enviamos um link para você criar uma senha nova.'
              : `Digite o código de 6 dígitos do autenticador de ${email.trim()}.`}
        </Muted>
      </View>

      {notice ? <Banner tone={notice.tone} icon={notice.tone === 'danger' ? 'alert-circle' : 'information-circle'} title={notice.title} text={notice.text} /> : null}

      {step === 'credentials' ? (
        <>
          <Field
            label="E-mail de trabalho"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholder="voce@operadora.com.br"
            error={errors.email}
          />
          <Field
            label="Senha"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="current-password"
            error={errors.password}
            onSubmitEditing={submitCredentials}
          />
          <Button label="Continuar" onPress={submitCredentials} loading={busy} />
          <Button
            label="Esqueci minha senha"
            variant="ghost"
            onPress={() => {
              setNotice(null);
              setErrors({});
              setStep('forgot');
            }}
            disabled={busy}
          />
        </>
      ) : step === 'forgot' ? (
        <>
          <Field
            label="E-mail de trabalho"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            placeholder="voce@operadora.com.br"
            error={errors.email}
            onSubmitEditing={submitForgot}
          />
          <Button label="Enviar link" onPress={submitForgot} loading={busy} />
          <Button label="Voltar para o login" variant="ghost" onPress={backToCredentials} disabled={busy} />
        </>
      ) : (
        <>
          <Field
            label="Código do autenticador"
            value={totp}
            onChangeText={(t) => setTotp(t.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            placeholder="6 dígitos"
            maxLength={6}
            autoFocus
            error={errors.totp}
            onSubmitEditing={() => submitCode()}
          />
          <Button label="Entrar" onPress={() => submitCode()} loading={busy} />
          <Button label="Voltar e trocar de conta" variant="ghost" onPress={backToCredentials} disabled={busy} />
        </>
      )}

      {config.mock ? (
        <Section title="Demonstração · entrar como">
          <View style={styles.demo}>
            {DEMO_ACCOUNTS.map((a) => (
              <Chip key={a.email} label={a.label} onPress={() => demo(a.email)} />
            ))}
          </View>
          <Muted style={{ fontSize: 12 }}>Dados simulados no aparelho. Senha {DEMO_PASSWORD} e código {DEMO_TOTP} em todas as contas.</Muted>
        </Section>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.xl, marginBottom: space.md },
  brandName: { fontFamily: fonts.display, fontSize: 18, color: palette.paper },
  demo: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
