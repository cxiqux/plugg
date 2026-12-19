import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useSession, useWho } from '@/auth/session';
import { Banner, Button, Card, ErrorState, Heading, KeyValue, Kicker, ListRow, LoadingState, Muted, Screen, Section, Title } from '@/components/ui';
import { useMe } from '@/lib/api/auth';
import { messageFor } from '@/lib/api/errors';
import { useStations } from '@/lib/api/live';
import { usePendingResidents } from '@/lib/api/memberships';
import { queryClient } from '@/lib/api/query';
import { config } from '@/lib/config';
import { money } from '@/lib/format';
import { roleLabel } from '@/lib/labels';
import { can, refundCeiling } from '@/lib/permissions';
import { resetMock } from '@/mock/server';
import { space } from '@/theme/tokens';

export default function Conta() {
  const { signOut } = useSession();
  const me = useMe();
  const stations = useStations().data ?? [];
  const who = useWho();
  const pending = usePendingResidents(can(who, 'residents.manage')).data ?? 0;
  // Gerente sem condomínio no escopo não precisa da linha.
  const showResidents = can(who, 'residents.manage') && (pending > 0 || stations.some((s) => s.access === 'private'));
  const [restored, setRestored] = useState(false);

  async function exit() {
    await signOut();
    router.replace('/entrar');
  }

  function restore() {
    resetMock();
    void queryClient.invalidateQueries();
    setRestored(true);
  }

  const ceiling = me.data ? refundCeiling(me.data) : 0;

  return (
    <Screen onRefresh={me.refetch}>
      <Title>Conta</Title>
      {me.isPending ? (
        <LoadingState />
      ) : me.error ? (
        <ErrorState message={messageFor(me.error)} onRetry={me.refetch} />
      ) : me.data ? (
        <>
          <Card>
            <Kicker>{roleLabel[me.data.role]}</Kicker>
            <Heading>{me.data.fullName}</Heading>
            <KeyValue label="E-mail" value={me.data.email} />
            {me.data.client ? <KeyValue label="Cliente" value={me.data.client.name} /> : null}
            <KeyValue label="Rede" value={me.data.network.name ?? '—'} />
            <KeyValue
              label="Alçada de estorno"
              value={ceiling === null ? 'Sem teto' : ceiling === 0 ? 'Não estorna' : `${money(ceiling)} por estorno`}
            />
          </Card>

          {showResidents ? (
            <ListRow icon="people-outline" title="Moradores" subtitle={pending ? `${pending} aguardando aprovação` : 'Aprovar e remover moradores do condomínio'} href="/moradores" />
          ) : null}

          <Section title={me.data.networkWide ? 'Estações · rede inteira' : 'Estações do seu escopo'}>
            <Card style={{ gap: space.sm }}>
              {stations.length ? stations.map((s) => <Muted key={s.id}>{s.name}</Muted>) : <Muted>Nenhuma estação.</Muted>}
            </Card>
          </Section>

          <Muted style={{ fontSize: 13 }}>
            Por segurança, o app sai sozinho depois de 15 minutos sem uso. Todo comando e estorno fica registrado com o seu nome.
          </Muted>
        </>
      ) : null}

      {config.mock ? (
        <Section title="Demonstração">
          <View style={{ gap: space.sm }}>
            <Muted style={{ fontSize: 13 }}>Os dados são simulados no aparelho. A rede anda sozinha: recargas começam, terminam e geram alertas.</Muted>
            {restored ? <Banner tone="success" icon="checkmark-circle" title="Dados da demonstração restaurados" /> : null}
            <Button label="Restaurar dados da demonstração" variant="secondary" icon="refresh" onPress={restore} />
          </View>
        </Section>
      ) : null}

      <Button label="Sair" variant="danger" icon="log-out-outline" onPress={exit} />
    </Screen>
  );
}
