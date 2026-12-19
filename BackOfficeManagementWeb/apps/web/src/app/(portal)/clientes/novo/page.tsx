'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { ClientForm } from '@/components/client-form';
import { useRefreshClients } from '@/components/client-panels';
import { Banner, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';

export default function NewClientPage() {
  const can = useCan();
  const router = useRouter();
  const refresh = useRefreshClients();
  // O Next guarda a página escondida (Cache Components) com o que foi digitado; a chave nova zera o formulário depois de criar.
  const [round, setRound] = useState(0);
  if (!can('clients.manage')) return <Banner tone="warning">Só dono e admin cadastram cliente.</Banner>;
  return (
    <>
      <PageHeader title="Novo cliente" description="Depois de salvar, cadastre a conta do repasse e ligue as estações a ele." back={{ href: '/clientes', label: 'Clientes RecarPlug' }} />
      <ClientForm
        key={round}
        client={null}
        submitLabel="Criar cliente"
        onSubmit={async (input) => {
          const c = await api.clients.create(input);
          await refresh();
          toast.success('Cliente criado. Agora cadastre a conta do repasse.');
          setRound((r) => r + 1);
          router.push(`/clientes/${c.id}`);
        }}
      />
    </>
  );
}
