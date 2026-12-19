import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { StyleSheet, Text, View } from 'react-native';

import { useSession } from '@/auth/session';
import {
  Badge,
  Banner,
  Card,
  ErrorState,
  Kicker,
  ListRow,
  LoadingState,
  Muted,
  Screen,
  Section,
  Toggle,
  type Tone,
} from '@/components/ui';
import { updateProfile, useMemberships, usePlaces, useProfile, useVehicles } from '@/lib/api/drivers';
import { messageFor } from '@/lib/api/errors';
import { qk, queryClient } from '@/lib/api/query';
import type { Membership, Profile } from '@/lib/api/types';
import { useBrand } from '@/theme/brand-context';
import { fonts, palette, space } from '@/theme/tokens';

const bureauBadge: Record<Profile['bureauStatus'], { label: string; tone: Tone }> = {
  approved: { label: 'CPF validado', tone: 'success' },
  pending: { label: 'CPF em validação', tone: 'warning' },
  rejected: { label: 'CPF recusado', tone: 'danger' },
};

function condoSubtitle(list: Membership[] | undefined): string {
  if (!list) return ' ';
  const approved = list.filter((m) => m.status === 'approved').length;
  const pending = list.filter((m) => m.status === 'requested').length;
  if (approved) return approved === 1 ? `Morador: ${list.find((m) => m.status === 'approved')!.name}` : `Morador em ${approved} condomínios`;
  if (pending) return 'Pedido de morador aguardando aprovação';
  return 'Acesso de morador aos carregadores';
}

export default function AccountScreen() {
  const brand = useBrand();
  const { signOut } = useSession();
  const profile = useProfile();
  const vehicles = useVehicles();
  const places = usePlaces();
  const memberships = useMemberships();

  const p = profile.data;
  const vehicle = vehicles.data?.find((v) => v.isDefault) ?? vehicles.data?.[0];
  const initials = (p?.fullName ?? '')
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  async function togglePush(value: boolean) {
    // Otimista: a chave muda na hora e volta se a API recusar.
    const previous = queryClient.getQueryData<Profile>(qk.profile);
    if (previous) queryClient.setQueryData<Profile>(qk.profile, { ...previous, notifySessionPush: value });
    try {
      queryClient.setQueryData<Profile>(qk.profile, await updateProfile({ notifySessionPush: value }));
    } catch {
      if (previous) queryClient.setQueryData<Profile>(qk.profile, previous);
    }
  }

  const refresh = () => Promise.all([profile.refetch(), vehicles.refetch(), places.refetch(), memberships.refetch()]);

  return (
    <Screen onRefresh={refresh}>
      <Kicker>Conta</Kicker>
      {profile.isPending ? (
        <LoadingState />
      ) : profile.isError || !p ? (
        <ErrorState message={messageFor(profile.error)} onRetry={() => profile.refetch()} />
      ) : (
        <>
          <View style={styles.profile}>
            <View style={[styles.avatar, { backgroundColor: brand.primaryColor }]}>
              <Text style={styles.initials}>{initials || '?'}</Text>
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.name}>{p.fullName}</Text>
              <Muted>{p.email}</Muted>
              <Badge label={bureauBadge[p.bureauStatus].label} tone={bureauBadge[p.bureauStatus].tone} />
            </View>
          </View>
          {p.status === 'blocked' && (
            <Banner tone="danger" icon="lock-closed" title="Conta bloqueada" text="O operador bloqueou sua conta. Fale com o suporte." />
          )}
          {p.bureauStatus === 'rejected' && (
            <Banner
              tone="danger"
              icon="alert-circle"
              title="Não conseguimos validar seu CPF"
              text={p.bureauReason ?? 'A carteira fica fechada até a validação. Fale com o suporte.'}
            />
          )}
          {p.bureauStatus === 'pending' && !p.phoneVerified && (
            <Banner
              tone="warning"
              icon="phone-portrait"
              title="Confirme seu celular"
              text="A validação do CPF começa quando o celular está confirmado."
              action={
                <Text style={styles.link} onPress={() => router.push({ pathname: '/conta/contato', params: { tipo: 'phone' } })}>
                  Confirmar agora
                </Text>
              }
            />
          )}
        </>
      )}

      <Section title="Perfil">
        <Card style={styles.group}>
          <ListRow icon="person" title="Dados pessoais" subtitle="Nome, CPF, e-mail e celular" href="/conta/dados" />
          <ListRow
            icon="car-sport"
            title="Veículos"
            subtitle={vehicle ? `${vehicle.brand} ${vehicle.model} ${vehicle.year}` : 'Cadastre pela Tabela FIPE'}
            href="/conta/veiculos"
          />
          <ListRow
            icon="home"
            title="Endereços"
            subtitle={places.data ? (places.data.length ? `${places.data.length} salvo${places.data.length > 1 ? 's' : ''}` : 'Nenhum salvo') : ' '}
            href="/conta/enderecos"
          />
          <ListRow
            icon="business"
            title="Condomínios"
            subtitle={condoSubtitle(memberships.data)}
            href="/conta/condominios"
          />
        </Card>
      </Section>

      <Section title="Preferências">
        <Card style={styles.group}>
          <ListRow
            icon="notifications"
            title="Avisos da recarga"
            subtitle="Saldo baixo, fim da carga e ociosidade"
            chevron={false}
            onPress={p ? () => togglePush(!p.notifySessionPush) : undefined}
            right={<Toggle value={Boolean(p?.notifySessionPush)} onChange={togglePush} disabled={!p} />}
          />
          <ListRow icon="shield-checkmark" title="Privacidade e segurança" subtitle="Consentimentos, aparelhos e seus dados" href="/conta/privacidade" />
        </Card>
      </Section>

      <Section title="Suporte">
        <Card style={styles.group}>
          <ListRow icon="help-circle" title="Ajuda e chamados" subtitle="Perguntas frequentes, chamados e WhatsApp" href="/ajuda" />
          <ListRow icon="document-text" title="Termos de uso" onPress={() => WebBrowser.openBrowserAsync(brand.texts.termsUrl)} />
          <ListRow icon="lock-closed" title="Política de privacidade" onPress={() => WebBrowser.openBrowserAsync(brand.texts.privacyUrl)} />
        </Card>
      </Section>

      <Card style={styles.group}>
        <ListRow
          icon="log-out"
          title="Sair"
          chevron={false}
          onPress={async () => {
            await signOut();
            router.replace('/boas-vindas');
          }}
        />
      </Card>
      <Muted style={{ textAlign: 'center' }}>
        Versão {Constants.expoConfig?.version ?? '—'} · operado por {brand.displayName}
      </Muted>
    </Screen>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  avatar: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  initials: { fontFamily: fonts.display, fontSize: 22, color: palette.ink },
  name: { fontFamily: fonts.display, fontSize: 20, color: palette.ink },
  group: { paddingVertical: space.xs, gap: 0 },
  link: { fontFamily: fonts.bodySemi, fontSize: 13, color: palette.ink, textDecorationLine: 'underline', marginTop: 4 },
});
