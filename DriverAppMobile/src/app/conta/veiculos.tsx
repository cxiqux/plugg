import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { connectorLabel, vehicleCharge } from '@/components/domain';
import { Badge, Banner, Button, Card, EmptyState, ErrorState, KeyValue, LoadingState, Muted, Screen } from '@/components/ui';
import { deleteVehicle, updateVehicle, useVehicles } from '@/lib/api/drivers';
import { messageFor } from '@/lib/api/errors';
import { qk, queryClient } from '@/lib/api/query';
import type { Vehicle } from '@/lib/api/types';
import { fonts, palette, radius, space } from '@/theme/tokens';

const MAX_VEHICLES = 10;

export default function Vehicles() {
  const vehicles = useVehicles();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(id: string, fn: () => Promise<unknown>) {
    setBusy(id);
    setError(null);
    try {
      await fn();
      await queryClient.invalidateQueries({ queryKey: qk.vehicles });
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(null);
    }
  }

  function confirmRemove(v: Vehicle) {
    Alert.alert('Remover veículo?', `${v.brand} ${v.model} ${v.year} sai da sua conta. O histórico de recargas continua.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Remover', style: 'destructive', onPress: () => run(v.id, () => deleteVehicle(v.id)) },
    ]);
  }

  const list = vehicles.data ?? [];

  return (
    <Screen edges={['bottom']} onRefresh={() => vehicles.refetch()}>
      {error && <Banner tone="danger" icon="alert-circle" title="Não foi possível concluir" text={error} />}
      {vehicles.isPending ? (
        <LoadingState />
      ) : vehicles.isError ? (
        <ErrorState message={messageFor(vehicles.error)} onRetry={() => vehicles.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState icon="car-sport-outline" title="Nenhum veículo" text="Cadastre seu carro para ver os carregadores compatíveis e iniciar uma recarga." />
      ) : (
        list.map((v) => (
          <Card key={v.id}>
            <View style={styles.head}>
              <View style={styles.icon}>
                <Ionicons name="car-sport" size={24} color={palette.ink} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.name}>{v.nickname || `${v.brand} ${v.model}`}</Text>
                <Muted>
                  {v.nickname ? `${v.brand} ${v.model} · ` : ''}
                  {v.year} · {v.version}
                </Muted>
              </View>
              {v.isDefault && <Badge label="Padrão" tone="success" />}
            </View>
            <KeyValue label="Conector" value={`${vehicleCharge[v.connector]} (${connectorLabel[v.connector]})`} />
            <KeyValue
              label="Bateria"
              value={v.batteryKwh != null ? `${v.batteryKwh.toLocaleString('pt-BR')} kWh${v.batterySource === 'driver' ? ' (informada)' : ''}` : 'Não informada'}
            />
            <KeyValue label="Código FIPE" value={v.fipeCode} />
            <View style={styles.actions}>
              {!v.isDefault && (
                <Button
                  label="Tornar padrão"
                  variant="outline"
                  disabled={busy !== null}
                  onPress={() => run(v.id, () => updateVehicle(v.id, { isDefault: true }))}
                  style={{ flex: 1 }}
                />
              )}
              <Button label={busy === v.id ? 'Aguarde…' : 'Remover'} variant="danger" disabled={busy !== null} onPress={() => confirmRemove(v)} style={{ flex: 1 }} />
            </View>
          </Card>
        ))
      )}
      {!vehicles.isPending && list.length < MAX_VEHICLES && (
        <Button label="Adicionar veículo" icon="add" variant="dark" href="/conta/veiculo-novo" />
      )}
      <Muted>O veículo entra só pela Tabela FIPE, para garantir a compatibilidade com os conectores. O padrão é usado nas recargas.</Muted>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  icon: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: palette.paper, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: fonts.displaySemi, fontSize: 17, color: palette.ink },
  actions: { flexDirection: 'row', gap: space.sm },
});
