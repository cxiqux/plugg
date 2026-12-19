import { router } from 'expo-router';

import { placeKind } from '@/components/domain';
import { Badge, Button, Card, EmptyState, ErrorState, ListRow, LoadingState, Muted, Screen } from '@/components/ui';
import { usePlaces } from '@/lib/api/drivers';
import { messageFor } from '@/lib/api/errors';
import { space } from '@/theme/tokens';

const MAX_PLACES = 20;

/** DriverPlace: casa, trabalho, academia ou outro (RN-M1-15). */
export default function Places() {
  const places = usePlaces();
  const list = places.data ?? [];

  return (
    <Screen edges={['bottom']} onRefresh={() => places.refetch()}>
      {places.isPending ? (
        <LoadingState />
      ) : places.isError ? (
        <ErrorState message={messageFor(places.error)} onRetry={() => places.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState icon="home-outline" title="Nenhum endereço" text="Salve casa, trabalho ou academia para ver carregadores perto da sua rotina." />
      ) : (
        <Card style={{ paddingVertical: space.sm, gap: 0 }}>
          {list.map((p) => (
            <ListRow
              key={p.id}
              icon={placeKind[p.kind].icon}
              title={p.label}
              subtitle={`${p.address.street}, ${p.address.number} · ${p.address.city}/${p.address.state}`}
              right={p.isPrimary ? <Badge label="Principal" tone="success" /> : undefined}
              onPress={() => router.push({ pathname: '/conta/endereco', params: { id: p.id } })}
            />
          ))}
        </Card>
      )}
      {!places.isPending && list.length < MAX_PLACES && (
        <Button label="Adicionar endereço" icon="add" variant="dark" href="/conta/endereco" />
      )}
      <Muted>Usamos seus endereços para sugerir carregadores perto da sua rotina.</Muted>
    </Screen>
  );
}
