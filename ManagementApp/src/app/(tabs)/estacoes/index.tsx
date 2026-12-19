import { Redirect } from 'expo-router';
import { View } from 'react-native';

import { StationCard, stationRank } from '@/components/domain';
import { EmptyState, ErrorState, LoadingState, Muted, Screen, Title } from '@/components/ui';
import { messageFor } from '@/lib/api/errors';
import { useOverview } from '@/lib/api/live';
import { space } from '@/theme/tokens';

/** Aba Estações: um cartão por estação do escopo. Com uma estação só, abre direto o detalhe dela. */
export default function Estacoes() {
  const overview = useOverview();
  const stations = [...(overview.data?.stations ?? [])].sort(stationRank);

  if (stations.length === 1) return <Redirect href={{ pathname: '/estacoes/[id]', params: { id: stations[0]!.id } }} />;

  return (
    <Screen onRefresh={overview.refetch}>
      <Title>Estações</Title>
      {overview.isPending ? (
        <LoadingState />
      ) : overview.error ? (
        <ErrorState message={messageFor(overview.error)} onRetry={overview.refetch} />
      ) : !stations.length ? (
        <EmptyState icon="business-outline" title="Nenhuma estação no seu escopo" text="Peça ao dono da rede para incluir você numa estação." />
      ) : (
        <>
          <Muted>{stations.length} estações · o que pede atenção aparece primeiro · atualiza sozinho</Muted>
          <View style={{ gap: space.md }}>
            {stations.map((s) => (
              <StationCard key={s.id} station={s} />
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}
