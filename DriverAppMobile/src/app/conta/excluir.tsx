import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useSession } from '@/auth/session';
import { isStepUpCancelled, requestStepUp } from '@/auth/step-up';
import { Banner, Body, Button, Card, Field, Kicker, LoadingState, Muted, Screen, Title } from '@/components/ui';
import { findActiveSession } from '@/lib/api/charging';
import { isApiError } from '@/lib/api/client';
import { deleteAccount, useProfile } from '@/lib/api/drivers';
import { messageFor } from '@/lib/api/errors';
import { ticketHref, withdrawalTicketHref } from '@/lib/api/help';
import { useWallet } from '@/lib/api/wallet';
import { money } from '@/lib/format';
import { fonts, palette, space } from '@/theme/tokens';

/** DELETE /v1/drivers/me com step-up e senha. Anonimização conforme RN-M1-21. */
export default function DeleteAccount() {
  const { forgetSession } = useSession();
  const profile = useProfile();
  const wallet = useWallet();
  const [confirm, setConfirm] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  if (profile.isPending) {
    return (
      <Screen edges={['bottom']}>
        <LoadingState />
      </Screen>
    );
  }

  const hasPassword = profile.data?.hasPassword ?? true;
  const available = wallet.data?.availableCents ?? 0;
  const ready = confirm.trim().toUpperCase() === 'EXCLUIR' && (!hasPassword || password.length > 0);

  async function remove() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    setActiveId(null);
    try {
      // O código de confirmação é gasto mesmo se a senha estiver errada: cada tentativa pede um novo.
      await deleteAccount(hasPassword ? password : undefined, await requestStepUp());
      await forgetSession();
      router.replace('/boas-vindas');
    } catch (err) {
      if (isStepUpCancelled(err)) return;
      if (isApiError(err, 'active_session_exists')) setActiveId((await findActiveSession().catch(() => null))?.id ?? null);
      setError(isApiError(err, 'reauth_required') ? 'Senha incorreta.' : messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={['bottom']}>
      <Title>Excluir sua conta</Title>
      <Body>Essa ação não pode ser desfeita.</Body>
      {/* Mesmos textos e prazos da página web de exclusão (repositório ExcluirContaWeb). */}
      <Card>
        <Kicker>Apagamos na hora</Kicker>
        <Item icon="trash-outline" text="Seu nome, e-mail, celular, senha, endereços e aparelhos. O acesso é encerrado em todos eles." />
        <Item icon="card-outline" text="Seus cartões, que também são removidos no processador de pagamento." />
      </Card>
      <Card>
        <Kicker>Guardamos pelo prazo legal</Kicker>
        <Item
          icon="document-text-outline"
          text="Recibos, extrato e recargas, com o CPF ou CNPJ da nota e o modelo do veículo: 5 anos, por obrigação fiscal."
        />
        <Item icon="chatbubbles-outline" text="Chamados: 5 anos depois de fechados, para responder a reclamações." />
        <Item icon="time-outline" text="Registros de acesso (data, hora e IP): 6 meses, como pede o Marco Civil da Internet." />
        <Item icon="checkmark-done-outline" text="O registro dos seus consentimentos: 5 anos." />
      </Card>
      <Muted>Quer uma cópia dos seus dados? Peça em Privacidade e segurança › Exportar meus dados antes de excluir.</Muted>
      {available > 0 && (
        <Banner
          tone="warning"
          icon="wallet"
          title={`Você ainda tem ${money(available)} de saldo`}
          text="Peça o resgate por chamado antes de excluir: a administração devolve o valor para a conta de origem. Depois da exclusão a carteira é fechada."
          action={<Button label="Pedir resgate" variant="dark" href={withdrawalTicketHref} style={styles.bannerBtn} />}
        />
      )}
      {!hasPassword ? (
        <Banner
          tone="neutral"
          icon="information-circle"
          title="Conta criada com login social"
          text="Para excluir, confirme pela sua conta Google, Microsoft ou Facebook. Enquanto isso não está disponível no app, fale com o suporte."
          action={<Button label="Abrir chamado" variant="dark" href={ticketHref('excluir')} style={styles.bannerBtn} />}
        />
      ) : (
        <>
          {error && (
            <Banner
              tone="danger"
              icon="alert-circle"
              title="A conta não foi excluída"
              text={error}
              action={activeId ? <Button label="Ver recarga em andamento" variant="dark" href={`/recarga/${activeId}`} style={styles.bannerBtn} /> : undefined}
            />
          )}
          <Field
            label='Digite "EXCLUIR" para confirmar'
            autoCapitalize="characters"
            autoCorrect={false}
            value={confirm}
            onChangeText={setConfirm}
            editable={!busy}
          />
          <Field label="Sua senha" secureTextEntry autoComplete="current-password" value={password} onChangeText={setPassword} editable={!busy} />
          <Button label={busy ? 'Excluindo…' : 'Excluir minha conta'} variant="danger" disabled={!ready || busy} onPress={remove} />
          <Muted style={{ textAlign: 'center' }}>Também pedimos um código de confirmação.</Muted>
        </>
      )}
    </Screen>
  );
}

function Item({ icon, text }: { icon: ComponentProps<typeof Ionicons>['name']; text: string }) {
  return (
    <View style={styles.item}>
      <Ionicons name={icon} size={20} color={palette.slate} />
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  text: { flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: palette.slate },
  bannerBtn: { marginTop: space.sm, minHeight: 40, alignSelf: 'flex-start' },
});
