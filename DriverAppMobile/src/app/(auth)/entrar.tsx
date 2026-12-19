import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { useSession } from '@/auth/session';
// Login social desativado por enquanto (ver o comentário no JSX).
// import { SocialLogin } from '@/components/social-login';
import { Banner, Button, Field, Muted, Screen, Title } from '@/components/ui';
import { login } from '@/lib/api/auth';
import { isApiError } from '@/lib/api/client';
import { messageFor } from '@/lib/api/errors';
import { afterSignIn } from '@/lib/navigation';

export default function Login() {
  const { aviso } = useLocalSearchParams<{ aviso?: string }>();
  const { signIn } = useSession();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = identifier.trim().length > 0 && password.length > 0 && !submitting;

  async function onSubmit() {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const tokens = await login(identifier, password);
      await signIn(tokens);
      await afterSignIn();
    } catch (err) {
      // Aparelho novo (RN-M1-08): não é erro, é o passo do código. A API manda um código
      // de 6 dígitos e devolve o challenge.
      if (isApiError(err, 'mfa_required')) {
        router.push({
          pathname: '/codigo',
          params: {
            challengeId: String(err.extra.challengeId),
            destino: 'login',
          },
        });
        return;
      }
      // Erro da API (senha errada, bloqueio…) já vira mensagem na tela; só loga o inesperado.
      // console.warn: no Expo, console.error abre a tela de erro por cima do app.
      if (!isApiError(err)) console.warn('Erro ao entrar', err);
      setError(messageFor(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen edges={[]}>
      <Title>Entrar</Title>
      {/* Login social desativado por enquanto: entrar só com e-mail/celular e senha. */}
      {/* <SocialLogin /> */}
      {aviso === 'senha' && !error && (
        <Banner tone="success" icon="checkmark-circle" title="Senha alterada" text="Entre com a nova senha." />
      )}
      {error && <Banner tone="danger" icon="alert-circle" title="Não foi possível entrar" text={error} />}
      <Field
        label="E-mail ou celular"
        value={identifier}
        onChangeText={setIdentifier}
        placeholder="voce@exemplo.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="username"
        returnKeyType="next"
        editable={!submitting}
      />
      <Field
        label="Senha"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={onSubmit}
        editable={!submitting}
      />
      <Button label={submitting ? 'Entrando…' : 'Continuar'} disabled={!canSubmit} onPress={onSubmit} />
      <Button
        label="Esqueci a senha"
        variant="ghost"
        onPress={() =>
          router.push({ pathname: '/esqueci-senha', params: identifier && !identifier.includes('@') ? { phone: identifier.trim() } : {} })
        }
      />
      <Muted style={{ textAlign: 'center' }}>Em aparelho novo enviamos um código por SMS para confirmar que é você.</Muted>
    </Screen>
  );
}
