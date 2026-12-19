'use client';

/**
 * Monitor › Sessões. Filtros na URL (estação, estado e dias de São Paulo, convertidos em instantes
 * com -03:00) e paginação por cursor. O nome do motorista só vem para quem a API mostra; o técnico
 * vê o apelido da sessão.
 */
import { addDays, dateTime, duration, kwh, messageFor, money, spDate, spDayEnd, spDayStart, standardLabel, stopReasonLabel, type SessionState } from '@plugga/core';
import { useInfiniteQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { SessionStateBadge, useStations } from '@/components/domain';
import { Button, Card, EmptyState, ErrorState, Input, Loading, PageHeader, Select, Table, Td, Th } from '@/components/ui';
import { api } from '@/lib/api';

export default function SessionsPage() {
  const router = useRouter();
  const params = useSearchParams();
  const stations = useStations();
  const today = spDate();
  const stationId = params.get('estacao') ?? '';
  const state = (params.get('estado') ?? '') as SessionState | 'active' | '';
  const from = params.get('de') ?? addDays(today, -6);
  const to = params.get('ate') ?? today;

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params.toString());
    if (v) next.set(k, v);
    else next.delete(k);
    router.replace(`/sessoes?${next.toString()}`);
  };

  const q = useInfiniteQuery({
    queryKey: ['sessions', stationId, state, from, to],
    queryFn: ({ pageParam }) =>
      api.sessions.list({ stationId: stationId || undefined, state: state || undefined, from: spDayStart(from), to: spDayEnd(to), cursor: pageParam, limit: 50 }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.cursor,
    refetchInterval: state === 'active' ? 5_000 : false,
  });
  const rows = q.data?.pages.flatMap((p) => p.data) ?? [];

  return (
    <>
      <PageHeader title="Sessões" description="Cada recarga com bateria na chegada e na saída, tempo de carga, tempo parado e valor. As mais recentes primeiro." />
      <Card className="mb-4 grid grid-cols-2 gap-3 p-4 md:grid-cols-4">
        <Select aria-label="Estação" value={stationId} onChange={(e) => setParam('estacao', e.target.value)}>
          <option value="">Todas as estações</option>
          {(stations.data ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <Select aria-label="Estado" value={state} onChange={(e) => setParam('estado', e.target.value)}>
          <option value="">Todos os estados</option>
          <option value="active">Em andamento</option>
          <option value="completed">Concluídas</option>
          <option value="failed">Falharam</option>
        </Select>
        <Input aria-label="De" type="date" value={from} max={to} onChange={(e) => setParam('de', e.target.value)} />
        <Input aria-label="Até" type="date" value={to} min={from} max={today} onChange={(e) => setParam('ate', e.target.value)} />
      </Card>
      <Card>
        {q.isPending ? (
          <Loading />
        ) : q.isError ? (
          <ErrorState message={messageFor(q.error)} onRetry={() => void q.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState title="Nenhuma sessão com esses filtros" text="Ajuste o período ou o estado." />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Início</Th>
                  <Th>Estação</Th>
                  <Th>Sessão</Th>
                  <Th>Estado</Th>
                  <Th align="right">Energia</Th>
                  <Th align="right">Tempo</Th>
                  <Th align="right">Valor</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.sessionId} className="hover:bg-ink/[0.03]">
                    <Td className="text-sm whitespace-nowrap">{dateTime(s.startedAt ?? s.createdAt)}</Td>
                    <Td>
                      <p className="text-sm">{s.stationName}</p>
                      <p className="text-xs text-muted">
                        {s.connectorCode} · {standardLabel[s.connectorStandard]}
                      </p>
                    </Td>
                    <Td>
                      <Link href={`/sessoes/${s.sessionId}`} className="text-sm font-medium hover:underline">
                        {s.nickname}
                      </Link>
                      <p className="text-xs text-muted">{[s.driver?.name, s.stopReason ? stopReasonLabel[s.stopReason] : s.failureReason].filter(Boolean).join(' · ')}</p>
                    </Td>
                    <Td>
                      <SessionStateBadge state={s.state} />
                    </Td>
                    <Td align="right">{kwh(s.energyWh)}</Td>
                    <Td align="right">
                      {duration(s.chargeDurationSec)}
                      {s.idleDurationSec > 0 && <p className="text-xs text-muted">+{duration(s.idleDurationSec)} parado</p>}
                    </Td>
                    <Td align="right">
                      {money(s.amountCents)}
                      {s.idleCents > 0 && <p className="text-xs text-warning">{money(s.idleCents)} ociosidade</p>}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            {q.hasNextPage && (
              <div className="flex justify-center border-t border-line p-3">
                <Button size="sm" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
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
