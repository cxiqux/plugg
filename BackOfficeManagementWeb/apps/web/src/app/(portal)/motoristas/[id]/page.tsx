'use client';

/**
 * Clientes › Motoristas › detalhe. Dados mascarados; o documento completo só para dono e admin, com
 * motivo e auditado (RN-M3-07). Bloqueio impede sessão nova e derruba o login do app na hora.
 * Sessões vêm de /sessions?driverId e o extrato, de /drivers/{id}/wallet.
 */
import {
  date,
  dateTime,
  duration,
  formatCpf,
  isApiError,
  kwh,
  messageFor,
  money,
  ticketCategoryLabel,
  walletEntryLabel,
  walletStatusLabel,
  type DriverDetail,
  type DriverDocument,
} from '@plugga/core';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Eye, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { DriverStatusBadge, QueryView, SessionStateBadge, TicketStatusBadge, UnavailableTag } from '@/components/domain';
import { ReasonDialog } from '@/components/reason-dialog';
import { Banner, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, KeyValue, Loading, PageHeader, Table, Td, Th, cn } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';

/** Resultado da consulta cadastral do motorista (bureau_status). */
const BUREAU: Record<string, string> = { pending: 'Em análise', approved: 'Aprovada', rejected: 'Recusada' };

export default function DriverDetailPage() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ['driver', id], queryFn: () => api.drivers.get(id) });
  return <QueryView query={q}>{(d) => <DriverView d={d} />}</QueryView>;
}

function DriverView({ d }: { d: DriverDetail }) {
  const can = useCan();
  const qc = useQueryClient();
  const [blocking, setBlocking] = useState<'block' | 'unblock' | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [doc, setDoc] = useState<DriverDocument | null>(null);
  const deleted = d.status === 'deleted';
  const lastBlock = d.blockHistory.find((b) => b.action === 'block');
  const refresh = () => qc.invalidateQueries({ predicate: (x) => ['driver', 'drivers'].includes(String(x.queryKey[0])) });

  return (
    <>
      <PageHeader
        back={{ href: '/motoristas', label: 'Motoristas' }}
        title={
          <span className="inline-flex flex-wrap items-center gap-2">
            {d.name ?? 'Sem nome'} <DriverStatusBadge status={d.status} />
          </span>
        }
        description={deleted ? 'Conta excluída pelo próprio motorista. Sessões e recibos continuam no histórico.' : `Cliente desde ${date(d.createdAt)} · ${d.sessions} recarga${d.sessions === 1 ? '' : 's'}${d.lastSessionAt ? ` · a última em ${dateTime(d.lastSessionAt)}` : ''}`}
        actions={
          !deleted &&
          can('drivers.block') &&
          (d.status === 'blocked' ? (
            <Button variant="dark" icon={<ShieldCheck className="size-4" />} onClick={() => setBlocking('unblock')}>
              Desbloquear
            </Button>
          ) : (
            <Button variant="danger-soft" icon={<Ban className="size-4" />} onClick={() => setBlocking('block')}>
              Bloquear
            </Button>
          ))
        }
      />

      {d.status === 'blocked' && (
        <div className="mb-6">
          <Banner tone="danger" title={lastBlock ? `Bloqueado ${dateTime(lastBlock.at)} por ${lastBlock.actor ?? 'alguém da equipe'}` : 'Bloqueado'}>
            {lastBlock?.reason ? `“${lastBlock.reason}” · ` : ''}O motorista não consegue entrar no app nem iniciar recarga.
          </Banner>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          <SessionsCard driverId={d.id} />
          <Card>
            <CardHeader title="Chamados" description="Os 20 mais recentes." />
            {d.tickets.length === 0 ? (
              <EmptyState title="Nenhum chamado" />
            ) : (
              <ul className="divide-y divide-line">
                {d.tickets.map((t) => {
                  const body = (
                    <>
                      <span className="text-sm">
                        <span className="font-medium">Protocolo {t.protocol}</span>
                        <span className="text-muted">
                          {' '}
                          · {ticketCategoryLabel[t.category]} · {dateTime(t.createdAt)}
                        </span>
                      </span>
                      <TicketStatusBadge status={t.status} />
                    </>
                  );
                  return (
                    <li key={t.id}>
                      {can('tickets.read') ? (
                        <Link href={`/chamados/${t.id}`} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 hover:bg-ink/[0.03]">
                          {body}
                        </Link>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <StatementCard driverId={d.id} />
        </div>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader title="Dados" />
            <CardBody>
              <KeyValue
                items={[
                  { label: 'E-mail', value: d.email ?? '—' },
                  { label: 'Celular', value: d.phone ?? '—' },
                  {
                    label: 'CPF',
                    value: (
                      <span className="inline-flex items-center gap-2">
                        <span className="font-mono">{doc?.cpf ? formatCpf(doc.cpf) : (d.document ?? '—')}</span>
                        {can('drivers.document') && !doc && d.document && (
                          <Button size="sm" variant="ghost" icon={<Eye className="size-3.5" />} onClick={() => setRevealing(true)}>
                            Revelar
                          </Button>
                        )}
                        {doc && (
                          <Button size="sm" variant="ghost" onClick={() => setDoc(null)}>
                            Ocultar
                          </Button>
                        )}
                      </span>
                    ),
                  },
                  ...(doc?.fiscalDoc ? [{ label: `Documento fiscal${doc.fiscalDocType ? ` (${doc.fiscalDocType.toUpperCase()})` : ''}`, value: <span className="font-mono">{doc.fiscalDoc}</span> }] : []),
                  { label: 'Análise cadastral', value: d.bureauStatus ? (BUREAU[d.bureauStatus] ?? d.bureauStatus) : '—' },
                ]}
              />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Veículos" />
            <CardBody>
              {d.vehicles.length === 0 ? (
                <p className="text-sm text-muted">Nenhum veículo cadastrado.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {d.vehicles.map((v) => (
                    <li key={`${v.fipeCode}-${v.year}`} className="text-sm">
                      <p className="font-medium">
                        {v.brand} {v.model} {v.year}
                      </p>
                      <p className="text-xs text-muted">{[v.version, v.connector, `FIPE ${v.fipeCode}`].filter(Boolean).join(' · ')}</p>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
          <WalletCard driverId={d.id} />
          <Card>
            <CardHeader title="Bloqueios" description="Quem bloqueou e desbloqueou, com o motivo." />
            {d.blockHistory.length === 0 ? (
              <CardBody>
                <p className="text-sm text-muted">Nunca foi bloqueado.</p>
              </CardBody>
            ) : (
              <ul className="divide-y divide-line">
                {d.blockHistory.map((h, i) => (
                  <li key={i} className="px-5 py-3 text-sm">
                    <p className={cn('font-medium', h.action === 'block' ? 'text-danger' : 'text-success')}>{h.action === 'block' ? 'Bloqueou' : 'Desbloqueou'}</p>
                    <p className="text-xs text-muted">
                      {h.actor ?? 'Alguém da equipe'} · {dateTime(h.at)}
                    </p>
                    <p className="mt-0.5 text-[13px] text-slate">“{h.reason}”</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <ReasonDialog
        open={blocking !== null}
        onOpenChange={(v) => !v && setBlocking(null)}
        title={blocking === 'block' ? 'Bloquear motorista' : 'Desbloquear motorista'}
        description={
          blocking === 'block'
            ? 'O motorista sai do app na hora e não consegue iniciar recarga nova. Fica no histórico com o seu nome.'
            : 'O motorista volta à situação de antes do bloqueio e pode entrar no app de novo.'
        }
        placeholder={blocking === 'block' ? 'Ex.: três contestações no mês com cartão de outra pessoa' : 'Ex.: documento conferido pelo atendimento'}
        confirmLabel={blocking === 'block' ? 'Bloquear' : 'Desbloquear'}
        danger={blocking === 'block'}
        onConfirm={async (reason) => {
          if (blocking === 'block') await api.drivers.block(d.id, reason);
          else await api.drivers.unblock(d.id, reason);
          toast.success(blocking === 'block' ? 'Motorista bloqueado.' : 'Motorista desbloqueado.');
          await refresh();
        }}
      />
      <ReasonDialog
        open={revealing}
        onOpenChange={setRevealing}
        title="Revelar CPF completo"
        description="O pedido fica na auditoria com o seu nome e o motivo."
        placeholder="Ex.: pedido do jurídico no processo 0012345"
        confirmLabel="Revelar"
        confirmText="Confirmo que preciso do documento completo para esta finalidade."
        onConfirm={async (reason) => {
          setDoc(await api.drivers.document(d.id, reason));
        }}
      />
    </>
  );
}

function SessionsCard({ driverId }: { driverId: string }) {
  const q = useInfiniteQuery({
    queryKey: ['sessions', 'driver', driverId],
    queryFn: ({ pageParam }) => api.sessions.list({ driverId, cursor: pageParam, limit: 10 }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.cursor,
  });
  const rows = q.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <Card>
      <CardHeader title="Recargas" description="As mais recentes primeiro." />
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={messageFor(q.error)} onRetry={() => void q.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title="Nenhuma recarga ainda" />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Início</Th>
                <Th>Estação</Th>
                <Th>Estado</Th>
                <Th align="right">Energia</Th>
                <Th align="right">Tempo</Th>
                <Th align="right">Valor</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.sessionId} className="hover:bg-ink/[0.03]">
                  <Td className="text-sm whitespace-nowrap">
                    <Link href={`/sessoes/${s.sessionId}`} className="hover:underline">
                      {dateTime(s.startedAt ?? s.createdAt)}
                    </Link>
                  </Td>
                  <Td className="text-sm">
                    {s.stationName}
                    <p className="text-xs text-muted">{s.connectorCode}</p>
                  </Td>
                  <Td>
                    <SessionStateBadge state={s.state} />
                  </Td>
                  <Td align="right">{kwh(s.energyWh)}</Td>
                  <Td align="right">{duration(s.dwellSec)}</Td>
                  <Td align="right">{money(s.amountCents)}</Td>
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
  );
}

function useWallet(driverId: string) {
  return useInfiniteQuery({
    queryKey: ['driver', driverId, 'wallet'],
    queryFn: ({ pageParam }) => api.drivers.wallet(driverId, { cursor: pageParam, limit: 10 }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.cursor,
    // Motorista sem carteira aberta: a API responde 404, que não vale repetir.
    retry: (n, e) => !isNotFound(e) && n < 2,
  });
}

const isNotFound = (e: unknown) => isApiError(e, 'not_found');

function WalletCard({ driverId }: { driverId: string }) {
  const q = useWallet(driverId);
  const w = q.data?.pages[0]?.wallet;
  return (
    <Card>
      <CardHeader title="Carteira" />
      <CardBody className="flex flex-col gap-3">
        {q.isPending ? (
          <Loading />
        ) : isNotFound(q.error) ? (
          <p className="text-sm text-muted">O motorista ainda não abriu a carteira.</p>
        ) : q.isError ? (
          <ErrorState message={messageFor(q.error)} onRetry={() => void q.refetch()} />
        ) : (
          w && (
            <KeyValue
              items={[
                { label: 'Situação', value: walletStatusLabel[w.status] },
                { label: 'Saldo', value: money(w.balanceCents), strong: true },
                { label: 'Bloqueado por MED', value: money(w.blockedCents) },
                { label: 'Disponível', value: money(w.availableCents) },
              ]}
            />
          )
        )}
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
          Saldo mínimo próprio para iniciar recarga <UnavailableTag />
        </p>
      </CardBody>
    </Card>
  );
}

function StatementCard({ driverId }: { driverId: string }) {
  const q = useWallet(driverId);
  const rows = q.data?.pages.flatMap((p) => p.data) ?? [];
  if (isNotFound(q.error)) return null;
  return (
    <Card>
      <CardHeader title="Extrato da carteira" description="Pix, recargas, estornos e créditos, os mais recentes primeiro." />
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={messageFor(q.error)} onRetry={() => void q.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title="Nenhuma movimentação" />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Quando</Th>
                <Th>Movimento</Th>
                <Th align="right">Valor</Th>
                <Th align="right">Saldo depois</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <Td className="text-sm whitespace-nowrap">{dateTime(e.createdAt)}</Td>
                  <Td className="text-sm">
                    {walletEntryLabel[e.kind] ?? e.kind}
                    {(e.description || e.sessionId) && (
                      <p className="text-xs text-muted">
                        {e.description}
                        {e.sessionId && (
                          <>
                            {e.description ? ' · ' : ''}
                            <Link href={`/sessoes/${e.sessionId}`} className="text-brand hover:underline">
                              ver sessão
                            </Link>
                          </>
                        )}
                      </p>
                    )}
                  </Td>
                  <Td align="right" className={e.amountCents < 0 ? 'text-ink' : 'text-success'}>
                    {e.amountCents < 0 ? `−${money(-e.amountCents)}` : `+${money(e.amountCents)}`}
                  </Td>
                  <Td align="right" className="text-muted">
                    {money(e.balanceAfterCents)}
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
  );
}
