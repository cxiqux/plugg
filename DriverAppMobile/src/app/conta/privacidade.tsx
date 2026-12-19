import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as SecureStore from '@/lib/secure-store';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';

import { useSession } from '@/auth/session';
import { isStepUpCancelled, requestStepUp } from '@/auth/step-up';
import { Badge, Banner, Button, Card, Divider, ErrorState, ListRow, LoadingState, Muted, Screen, Section, Toggle } from '@/components/ui';
import { logoutAll } from '@/lib/api/auth';
import { isApiError } from '@/lib/api/client';
import { activeConsent, getExport, grantConsent, requestExport, revokeDevice, revokeMarketing, useConsents, useDevices } from '@/lib/api/drivers';
import { messageFor } from '@/lib/api/errors';
import { qk, queryClient } from '@/lib/api/query';
import type { Device } from '@/lib/api/types';
import { config } from '@/lib/config';
import { date, dateTime } from '@/lib/format';
import { useLocationPermission } from '@/lib/location';
import { fonts, palette, space } from '@/theme/tokens';

const EXPORT_KEY = 'plugga.export_id';

/** Último pedido de exportação (a API não lista pedidos: guardamos o id no aparelho). */
function useExportRequest() {
  return useQuery({
    queryKey: ['export'],
    queryFn: async () => {
      const id = await SecureStore.getItemAsync(EXPORT_KEY);
      if (!id) return null;
      try {
        return { id, ...(await getExport(id)) };
      } catch (err) {
        // Pedido de outra conta (ou já removido): esquece o id guardado.
        if (isApiError(err, 'not_found')) {
          await SecureStore.deleteItemAsync(EXPORT_KEY);
          return null;
        }
        throw err;
      }
    },
    // Enquanto o arquivo é gerado, confere a cada 5 s.
    refetchInterval: (q) => (q.state.data?.status === 'requested' ? 5000 : false),
  });
}

/**
 * Consentimentos LGPD, aparelhos conectados, saída de todos os aparelhos,
 * exportação e exclusão da conta.
 */
export default function Privacy() {
  const { signOut, forgetSession } = useSession();
  const consents = useConsents();
  const devices = useDevices();
  const location = useLocationPermission();
  const exportReq = useExportRequest();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const terms = activeConsent(consents.data, 'terms');
  const marketing = activeConsent(consents.data, 'marketing');

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (err) {
      if (!isStepUpCancelled(err)) setError(messageFor(err));
    } finally {
      setBusy(null);
    }
  }

  const toggleMarketing = (on: boolean) =>
    run('marketing', async () => {
      if (on) await grantConsent('marketing', config.termsVersion);
      else await revokeMarketing();
      await queryClient.invalidateQueries({ queryKey: qk.consents });
    });

  function disconnect(d: Device) {
    if (d.current) {
      Alert.alert('Sair deste aparelho?', undefined, [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Sair',
          style: 'destructive',
          onPress: async () => {
            await signOut();
            router.replace('/boas-vindas');
          },
        },
      ]);
      return;
    }
    Alert.alert('Desconectar aparelho?', 'Ele vai precisar entrar de novo com senha e código.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Desconectar',
        style: 'destructive',
        onPress: () =>
          run(d.id, async () => {
            await revokeDevice(d.id);
            await queryClient.invalidateQueries({ queryKey: qk.devices });
          }),
      },
    ]);
  }

  const logoutEverywhere = () =>
    run('all', async () => {
      await logoutAll(await requestStepUp());
      // A API já encerrou esta sessão também: só limpa o aparelho.
      await forgetSession();
      router.replace('/boas-vindas');
    });

  const startExport = () =>
    run('export', async () => {
      const { exportId } = await requestExport(await requestStepUp());
      await SecureStore.setItemAsync(EXPORT_KEY, exportId);
      await exportReq.refetch();
    });

  const ex = exportReq.data;

  return (
    <Screen
      edges={['bottom']}
      onRefresh={() => Promise.all([consents.refetch(), devices.refetch(), exportReq.refetch()])}>
      {error && <Banner tone="danger" icon="alert-circle" title="Não foi possível concluir" text={error} />}

      <Section title="Consentimentos">
        <Card>
          {consents.isPending ? (
            <LoadingState />
          ) : consents.isError ? (
            <ErrorState message={messageFor(consents.error)} onRetry={() => consents.refetch()} />
          ) : (
            <>
              <ConsentRow
                title="Termos de uso e privacidade"
                description={terms ? `Aceitos na versão ${terms.version} em ${date(terms.grantedAt)}.` : 'Aceite pendente.'}
                right={<Badge label="Obrigatório" />}
              />
              <Divider />
              <ConsentRow
                title="Localização"
                description="Só com o app aberto, para mostrar carregadores próximos. Você controla nos ajustes do celular."
                right={
                  <Button
                    label={location.data?.granted ? 'Ativa' : 'Desligada'}
                    variant="ghost"
                    icon="settings-outline"
                    onPress={() => Linking.openSettings()}
                    style={styles.smallBtn}
                  />
                }
              />
              <Divider />
              <ConsentRow
                title="Ofertas do operador"
                description="Receber promoções e novidades. Opcional e pode ser desligado a qualquer momento."
                right={<Toggle value={Boolean(marketing)} onChange={toggleMarketing} disabled={busy !== null} />}
              />
            </>
          )}
        </Card>
      </Section>

      <Section title="Aparelhos conectados">
        <Card style={{ paddingVertical: space.sm, gap: 0 }}>
          {devices.isPending ? (
            <LoadingState />
          ) : devices.isError ? (
            <ErrorState message={messageFor(devices.error)} onRetry={() => devices.refetch()} />
          ) : (
            (devices.data ?? []).map((d) => (
              <ListRow
                key={d.id}
                icon="phone-portrait"
                title={d.platform === 'ios' ? 'iPhone' : 'Android'}
                subtitle={d.current ? 'Este aparelho' : `Último acesso ${d.lastSeenAt ? dateTime(d.lastSeenAt) : '—'}`}
                right={d.current ? <Badge label="Agora" tone="success" /> : undefined}
                onPress={busy ? undefined : () => disconnect(d)}
              />
            ))
          )}
        </Card>
        <Button
          label={busy === 'all' ? 'Saindo…' : 'Sair de todos os aparelhos'}
          variant="outline"
          icon="log-out-outline"
          disabled={busy !== null}
          onPress={logoutEverywhere}
        />
      </Section>

      <Section title="Seus dados">
        <Card style={{ paddingVertical: space.sm, gap: 0 }}>
          {ex?.status === 'ready' ? (
            <ListRow
              icon="download"
              title="Seus dados estão prontos"
              subtitle={`Disponível até ${dateTime(ex.expiresAt)}`}
              onPress={() => WebBrowser.openBrowserAsync(ex.fileUrl)}
            />
          ) : ex?.status === 'requested' ? (
            <ListRow icon="hourglass" title="Preparando seus dados…" subtitle="Avisamos quando o arquivo ficar pronto." chevron={false} />
          ) : (
            <ListRow
              icon="download"
              title={busy === 'export' ? 'Pedindo…' : 'Exportar meus dados'}
              subtitle="Geramos um arquivo com seus dados. Pede código de confirmação."
              onPress={busy ? undefined : startExport}
            />
          )}
          <ListRow icon="trash" title="Excluir conta" tone="danger" href="/conta/excluir" />
        </Card>
      </Section>
    </Screen>
  );
}

function ConsentRow({ title, description, right }: { title: string; description: string; right: React.ReactNode }) {
  return (
    <View style={styles.consent}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.title}>{title}</Text>
        <Muted>{description}</Muted>
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  consent: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  title: { fontFamily: fonts.bodySemi, fontSize: 15, color: palette.ink },
  smallBtn: { minHeight: 36, paddingHorizontal: space.sm },
});
