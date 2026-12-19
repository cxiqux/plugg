'use client';

/**
 * Chamados. Só os de problema no carregador das estações do cliente: a API filtra o resto (contestação,
 * conta e pagamento ficam com a equipe RecarPlug, no portal interno). Os vencidos vêm primeiro, depois os
 * mais perto de vencer.
 */
import { dateTime, messageFor, type TicketStatus } from '@plugga/core';
import { useInfiniteQuery } from '@tanstack/react-query';
import { MessageSquare } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { SlaBadge, TicketStatusBadge } from '@/components/domain';
import { Badge, Button, Card, EmptyState, ErrorState, Loading, PageHeader, Tabs } from '@/components/ui';
import { api } from '@/lib/api';
import { useNow } from '@/lib/hooks';

type View = 'active' | 'overdue' | 'network' | 'closed';

const VIEWS = ['active', 'overdue', 'network', 'closed'] as const;

const QUERY: Record<View, { status: TicketStatus | 'active'; slaBreached?: boolean }> = {
  active: { status: 'active' },
  overdue: { status: 'active', slaBreached: true },
  network: { status: 'pending_n2' },
  closed: { status: 'closed' },
};

const EMPTY: Record<View, string> = {
  active: 'Nenhum chamado em aberto',
  overdue: 'Nenhum chamado com o prazo vencido',
  network: 'Nenhum chamado com a RecarPlug',
  closed: 'Nenhum chamado fechado',
};

export default function TicketsPage() {
  const router = useRouter();
  const params = useSearchParams();
  const view = VIEWS.find((v) => v === params.get('fila')) ?? 'active';
  const now = useNow(30_000);

  const q = useInfiniteQuery({
    queryKey: ['tickets', view],
    queryFn: ({ pageParam }) => api.tickets.list({ ...QUERY[view], cursor: pageParam, limit: 50 }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.cursor,
    refetchInterval: 30_000,
  });
  const rows = q.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <>
      <PageHeader
        title="Chamados"
        description="Problemas nos carregadores das suas estações, abertos pelos motoristas no app, com o prazo de resposta. O motorista acompanha o status no app."
      />
      <div className="mb-4">
        <Tabs
          value={view}
          onChange={(v) => router.replace(v === 'active' ? '/chamados' : `/chamados?fila=${v}`)}
          items={[
            { value: 'active', label: 'Em aberto' },
            { value: 'overdue', label: 'Prazo vencido' },
            { value: 'network', label: 'Com a RecarPlug' },
            { value: 'closed', label: 'Fechados' },
          ]}
        />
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
                      {t.station && <Badge>{t.station.name}</Badge>}
                      {t.sessionId && <Badge tone="info">Com recarga</Badge>}
                    </div>
                    <p className="mt-0.5 text-sm text-muted">
                      Protocolo {t.protocol} · {t.driver.name ?? 'Motorista'} · aberto {dateTime(t.createdAt)}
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
