'use client';

/**
 * Clientes › Chamados. Filas que a API filtra: em aberto, SLA vencido, no N2 e fechados (a API
 * põe os vencidos primeiro e depois os mais perto de vencer). "Com quem" separa o problema no carregador
 * de estação de cliente, que o dono dela responde no Gestão, do que é da equipe (`routedTo`).
 */
import { dateTime, messageFor, ticketCategoryLabel, type TicketCategory, type TicketStatus } from '@plugga/core';
import { useInfiniteQuery } from '@tanstack/react-query';
import { MessageSquare } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { SlaBadge, TicketStatusBadge } from '@/components/domain';
import { Badge, Button, Card, EmptyState, ErrorState, Loading, PageHeader, Select, Tabs } from '@/components/ui';
import { api } from '@/lib/api';
import { useNow } from '@/lib/hooks';

type View = 'active' | 'overdue' | 'n2' | 'closed';

const QUERY: Record<View, { status: TicketStatus | 'active'; slaBreached?: boolean }> = {
  active: { status: 'active' },
  overdue: { status: 'active', slaBreached: true },
  n2: { status: 'pending_n2' },
  closed: { status: 'closed' },
};

const EMPTY: Record<View, string> = {
  active: 'Nenhum chamado em aberto',
  overdue: 'Nenhum chamado com SLA vencido',
  n2: 'Nenhum chamado no N2',
  closed: 'Nenhum chamado fechado',
};

export default function TicketsPage() {
  const router = useRouter();
  const params = useSearchParams();
  const view = (['active', 'overdue', 'n2', 'closed'] as const).find((v) => v === params.get('fila')) ?? 'active';
  const category = (params.get('tipo') ?? '') as TicketCategory | '';
  const routedTo = (['client', 'network'] as const).find((r) => r === params.get('com'));
  const now = useNow(30_000);

  const go = (next: { fila?: View; tipo?: string; com?: string }) => {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    router.replace(`/chamados?${p.toString()}`);
  };

  const q = useInfiniteQuery({
    queryKey: ['tickets', view, category, routedTo],
    queryFn: ({ pageParam }) => api.tickets.list({ ...QUERY[view], category: category || undefined, routedTo, cursor: pageParam, limit: 50 }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.cursor,
    refetchInterval: 30_000,
  });
  const rows = q.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <>
      <PageHeader title="Chamados" description="Contestação, defeito de carregador e dúvidas de conta, com o prazo de resposta (SLA). O motorista acompanha o status no app." />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={view}
          onChange={(v) => go({ fila: v === 'active' ? undefined : v })}
          items={[
            { value: 'active', label: 'Em aberto' },
            { value: 'overdue', label: 'SLA vencido' },
            { value: 'n2', label: 'No N2' },
            { value: 'closed', label: 'Fechados' },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Select aria-label="Com quem" value={routedTo ?? ''} onChange={(e) => go({ com: e.target.value })} className="w-52">
            <option value="">Com todos</option>
            <option value="network">Com a RecarPlug</option>
            <option value="client">Com o cliente</option>
          </Select>
          <Select aria-label="Tipo" value={category} onChange={(e) => go({ tipo: e.target.value })} className="w-52">
            <option value="">Todos os tipos</option>
            {(Object.keys(ticketCategoryLabel) as TicketCategory[]).map((c) => (
              <option key={c} value={c}>
                {ticketCategoryLabel[c]}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <Card>
        {q.isPending ? (
          <Loading />
        ) : q.isError ? (
          <ErrorState message={messageFor(q.error)} onRetry={() => void q.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState icon={<MessageSquare className="size-8" />} title={EMPTY[view]} />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((t) => (
              <li key={t.id}>
                <Link href={`/chamados/${t.id}`} className="flex flex-col gap-2 px-5 py-4 hover:bg-ink/[0.03] sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">{t.subject}</span>
                      <Badge>{ticketCategoryLabel[t.category]}</Badge>
                      {t.channel === 'whatsapp' && <Badge tone="success">WhatsApp</Badge>}
                      {t.sessionId && <Badge tone="info">Com sessão</Badge>}
                      {t.routedTo === 'client' && t.client && <Badge tone="accent">Com o cliente {t.client.name}</Badge>}
                    </div>
                    <p className="mt-0.5 text-sm text-muted">
                      Protocolo {t.protocol} · {t.driver.name ?? 'Motorista'}
                      {t.station ? ` · ${t.station.name}` : ''} · aberto {dateTime(t.createdAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <TicketStatusBadge status={t.status} />
                    <SlaBadge ticket={t} now={now} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {q.hasNextPage && (
          <div className="flex justify-center border-t border-line p-3">
            <Button size="sm" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
              Carregar mais
            </Button>
          </div>
        )}
      </Card>
    </>
  );
}
