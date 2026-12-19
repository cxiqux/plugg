import { router, useLocalSearchParams } from 'expo-router';

import { PlaceEditor } from '@/components/place-form';
import { ErrorState, LoadingState, Screen } from '@/components/ui';
import { usePlaces } from '@/lib/api/drivers';
import { messageFor } from '@/lib/api/errors';

/** Criar (sem id) ou editar (?id=) um endereço. */
export default function PlaceForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const places = usePlaces();
  const existing = id ? places.data?.find((p) => p.id === id) : undefined;

  if (id && places.isPending) {
    return (
      <Screen edges={['bottom']}>
        <LoadingState />
      </Screen>
    );
  }
  if (id && !existing) {
    return (
      <Screen edges={['bottom']}>
        <ErrorState message={places.isError ? messageFor(places.error) : 'Endereço não encontrado.'} onRetry={() => places.refetch()} />
      </Screen>
    );
  }
  return <PlaceEditor existing={existing} onDone={() => router.back()} />;
}
