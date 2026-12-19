'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { ClientForm } from '@/components/client-form';
import { useRefreshClients } from '@/components/client-panels';
import { QueryView } from '@/components/domain';
import { Banner, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';

export default function EditClientPage() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const router = useRouter();
  const refresh = useRefreshClients();
  const client = useQuery({ queryKey: ['client', id], queryFn: () => api.clients.get(id), enabled: can('clients.manage') });
  if (!can('clients.manage')) return <Banner tone="warning">Só dono e admin editam cliente.</Banner>;
  return (
    <QueryView query={client}>
      {(c) => (
        <>
          <PageHeader title={`Editar ${c.displayName}`} description="Comissão, prazos e conta do repasse mudam na ficha do cliente." back={{ href: `/clientes/${id}`, label: c.displayName }} />
          <ClientForm
            key={c.updatedAt}
            client={c}
            submitLabel="Salvar alterações"
            onSubmit={async (patch) => {
              await api.clients.update(id, patch);
              await refresh();
              toast.success('Cliente atualizado.');
              router.push(`/clientes/${id}`);
            }}
          />
        </>
      )}
    </QueryView>
  );
}
