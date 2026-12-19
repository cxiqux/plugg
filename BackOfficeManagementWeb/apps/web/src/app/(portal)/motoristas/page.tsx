'use client';

/**
 * Clientes › Motoristas. A API busca por parte do nome, e-mail exato ou CPF completo (11 dígitos);
 * documento, e-mail e celular voltam sempre mascarados (RN-M3-07).
 */
import { date, messageFor, money, type DriverStatus } from '@plugga/core';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { DriverStatusBadge } from '@/components/domain';
import { Button, Card, EmptyState, ErrorState, Input, Loading, PageHeader, Select, Table, Td, Th } from '@/components/ui';
import { api } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';

export default function DriversPage() {
  const [text, setText] = useState('');
  const [status, setStatus] = useState<DriverStatus | ''>('');
  const typed = useDebounced(text.trim(), 300);
  // A API pede pelo menos 2 caracteres na busca.
  const q = typed.length >= 2 ? typed : '';
  const list = useInfiniteQuery({
    queryKey: ['drivers', q, status],
    queryFn: ({ pageParam }) => api.drivers.list({ q: q || undefined, status: status || undefined, cursor: pageParam, limit: 50 }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.cursor,
  });
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <>
      <PageHeader title="Motoristas" description="Dados para atendimento. CPF, e-mail e celular aparecem mascarados; só dono e admin revelam o documento, com motivo registrado." />
      <Card className="mb-4 flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input aria-label="Buscar" value={text} onChange={(e) => setText(e.target.value)} placeholder="Parte do nome, e-mail completo ou CPF" className="pl-9" />
        </div>
        <Select aria-label="Situação" value={status} onChange={(e) => setStatus(e.target.value as DriverStatus | '')} className="sm:w-52">
          <option value="">Todas as situações</option>
          <option value="active">Ativos</option>
          <option value="blocked">Bloqueados</option>
          <option value="pending_bureau">Em análise</option>
          <option value="pending_profile">Perfil incompleto</option>
          <option value="deleted">Excluídos</option>
        </Select>
      </Card>
      <Card>
        {list.isPending ? (
          <Loading />
        ) : list.isError ? (
          <ErrorState message={messageFor(list.error)} onRetry={() => void list.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState title="Nenhum motorista encontrado" text="A busca aceita parte do nome, o e-mail completo ou o CPF com 11 dígitos." />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Motorista</Th>
                  <Th>CPF</Th>
                  <Th>Celular</Th>
                  <Th>Situação</Th>
                  <Th align="right">Saldo</Th>
                  <Th>Cadastro</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.id} className="hover:bg-ink/[0.03]">
                    <Td>
                      <Link href={`/motoristas/${d.id}`} className="font-medium hover:underline">
                        {d.name ?? 'Sem nome'}
                      </Link>
                      {d.email && <p className="text-xs text-muted">{d.email}</p>}
                    </Td>
                    <Td className="font-mono text-[13px]">{d.document ?? '—'}</Td>
                    <Td className="font-mono text-[13px]">{d.phone ?? '—'}</Td>
                    <Td>
                      <DriverStatusBadge status={d.status} />
                    </Td>
                    <Td align="right">{d.wallet ? money(d.wallet.balanceCents) : <span className="text-muted">Sem carteira</span>}</Td>
                    <Td className="text-sm whitespace-nowrap text-muted">{date(d.createdAt)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            {list.hasNextPage && (
              <div className="flex justify-center border-t border-line p-3">
                <Button size="sm" loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                  Carregar mais
                </Button>
              </div>
            )}
          </>
        )}
      </Card>
    </>
  );
}
