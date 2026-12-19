'use client';

/** Clientes › Clientes RecarPlug. Donos das estações: eletropostos, condomínios, autônomos e administradoras. */
import { bps, formatDoc, messageFor, type ClientStatus } from '@plugga/core';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ClientStatusBadge } from '@/components/domain';
import { Badge, Button, ButtonLink, Card, EmptyState, ErrorState, Input, Loading, PageHeader, Select, Table, Td, Th } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useDebounced } from '@/lib/hooks';

export default function ClientsPage() {
  const can = useCan();
  const [text, setText] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState<ClientStatus | ''>('');
  const q = useDebounced(text.trim(), 300);
  const types = useQuery({ queryKey: ['client-types'], queryFn: api.clients.types, staleTime: Infinity, select: (p) => p.data });
  const list = useInfiniteQuery({
    queryKey: ['clients', 'list', q, type, status],
    queryFn: ({ pageParam }) => api.clients.list({ q: q || undefined, type: type || undefined, status: status || undefined, cursor: pageParam, limit: 50 }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.cursor,
  });
  const rows = list.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <>
      <PageHeader
        title="Clientes RecarPlug"
        description="Donos das estações, com a comissão, a conta do repasse e o extrato de cada um."
        actions={
          can('clients.manage') && (
            <ButtonLink href="/clientes/novo" variant="dark" icon={<Plus className="size-4" />}>
              Novo cliente
            </ButtonLink>
          )
        }
      />
      <Card className="mb-4 flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input aria-label="Buscar" value={text} onChange={(e) => setText(e.target.value)} placeholder="Nome, CPF ou CNPJ" className="pl-9" />
        </div>
        <Select aria-label="Tipo" value={type} onChange={(e) => setType(e.target.value)} className="sm:w-56">
          <option value="">Todos os tipos</option>
          {(types.data ?? []).map((t) => (
            <option key={t.code} value={t.code}>
              {t.label}
            </option>
          ))}
        </Select>
        <Select aria-label="Situação" value={status} onChange={(e) => setStatus(e.target.value as ClientStatus | '')} className="sm:w-52">
          <option value="">Todas as situações</option>
          <option value="active">Ativos</option>
          <option value="suspended">Suspensos</option>
          <option value="closed">Encerrados</option>
        </Select>
      </Card>
      <Card>
        {list.isPending ? (
          <Loading />
        ) : list.isError ? (
          <ErrorState message={messageFor(list.error)} onRetry={() => void list.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState title="Nenhum cliente encontrado" />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Cliente</Th>
                  <Th>Tipo</Th>
                  <Th align="right">Comissão</Th>
                  <Th align="right">Estações</Th>
                  <Th>Conta do repasse</Th>
                  <Th>Situação</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="hover:bg-ink/[0.03]">
                    <Td>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <Link href={`/clientes/${c.id}`} className="font-medium hover:underline">
                          {c.displayName}
                        </Link>
                        {c.isDefault && <Badge>Padrão da rede</Badge>}
                      </div>
                      <p className="text-xs text-muted">{c.doc ? formatDoc(c.doc) : 'Sem CPF ou CNPJ'}</p>
                    </Td>
                    <Td>
                      {c.type.label}
                      {c.parent && <p className="text-xs text-muted">{c.parent.name}</p>}
                    </Td>
                    <Td align="right">{bps(c.commissionBps)}</Td>
                    <Td align="right">{c.stations}</Td>
                    <Td className="text-sm">{c.payoutTarget === 'parent' ? 'Pela administradora' : c.bankVerified ? 'Conferida' : <span className="text-warning">Sem conta conferida</span>}</Td>
                    <Td>
                      <ClientStatusBadge status={c.status} />
                    </Td>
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
