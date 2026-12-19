'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { QueryView } from '@/components/domain';
import { StationForm, stationToForm } from '@/components/station-form';
import { Banner, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';

export default function EditStationPage() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const router = useRouter();
  const qc = useQueryClient();
  const station = useQuery({ queryKey: ['station', id], queryFn: () => api.stations.get(id), enabled: can('network.manage') });
  if (!can('network.manage')) return <Banner tone="warning">Só dono e admin editam estação.</Banner>;
  return (
    <QueryView query={station}>
      {(s) => {
        const { value, origin } = stationToForm(s);
        return (
          <>
            <PageHeader title={`Editar ${s.name}`} description="Toda alteração fica no histórico da estação e na auditoria." back={{ href: `/estacoes/${id}`, label: s.name }} />
            <StationForm
              key={s.updatedAt}
              editing
              initial={value}
              origin={origin}
              submitLabel="Salvar alterações"
              onSubmit={async (p) => {
                await api.stations.update(id, p);
                await qc.invalidateQueries({ predicate: (q) => ['station', 'stations', 'map', 'monitor', 'clients', 'client'].includes(String(q.queryKey[0])) });
                toast.success('Estação atualizada.');
                router.push(`/estacoes/${id}`);
              }}
            />
          </>
        );
      }}
    </QueryView>
  );
}
