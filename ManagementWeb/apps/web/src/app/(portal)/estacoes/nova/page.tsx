'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { StationForm, emptyStation } from '@/components/station-form';
import { Banner, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';

export default function NewStationPage() {
  const can = useCan();
  const router = useRouter();
  const qc = useQueryClient();
  // O Next guarda a página escondida (Cache Components) com o que foi digitado; a chave nova zera o formulário depois de criar.
  const [round, setRound] = useState(0);
  if (!can('network.manage')) return <Banner tone="warning">Só dono e admin cadastram estação.</Banner>;
  return (
    <>
      <PageHeader title="Nova estação" description="Depois de salvar, cadastre os carregadores e imprima o QR de cada conector." back={{ href: '/estacoes', label: 'Estações' }} />
      <StationForm
        key={round}
        initial={emptyStation()}
        submitLabel="Criar estação"
        onSubmit={async ({ address, ...rest }) => {
          // No cadastro o formulário sempre manda o endereço.
          if (!address) throw new Error('Endereço obrigatório');
          const st = await api.stations.create({ ...rest, address });
          await qc.invalidateQueries({ predicate: (q) => ['stations', 'map', 'monitor', 'clients', 'client'].includes(String(q.queryKey[0])) });
          toast.success('Estação criada. Agora cadastre os carregadores.');
          setRound((r) => r + 1);
          router.push(`/estacoes/${st.id}`);
        }}
      />
    </>
  );
}
