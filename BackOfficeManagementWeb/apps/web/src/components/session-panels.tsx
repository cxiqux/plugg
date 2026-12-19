'use client';

/** Blocos da sessão, usados no detalhe da sessão (e, na etapa 4, no detalhe do chamado). */
import { commandLabel, dateTime, money, ocppResultLabel, refundStatusLabel, time, type Command, type OcppLogEntry, type SessionDetail, type Tone } from '@plugga/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { CommandStatusBadge, QueryView } from './domain';
import { Badge, Card, CardBody, CardHeader, EmptyState, KeyValue, cn } from './ui';
import { api } from '@/lib/api';

const REFUND_TONE: Record<SessionDetail['refunds'][number]['status'], Tone> = { completed: 'success', pending: 'warning', sent: 'info', failed: 'danger' };

/** Composição do valor e os estornos já feitos. */
export function ValuesCard({ s }: { s: SessionDetail }) {
  const open = !['completed', 'failed'].includes(s.state);
  return (
    <Card>
      <CardHeader title="Valores" description={open ? 'Parcial: muda até a sessão encerrar.' : s.receiptId ? 'Os mesmos do recibo do motorista.' : 'Sessão sem recibo.'} />
      <CardBody>
        <KeyValue
          items={[
            { label: 'Energia', value: money(s.energyCents) },
            { label: 'Tempo e taxa por sessão', value: money(s.timeCents) },
            { label: 'Ociosidade', value: money(s.idleCents) },
            ...(s.discountCents ? [{ label: 'Abatimento (saldo acabou)', value: `−${money(s.discountCents)}` }] : []),
            { label: open ? 'Total parcial' : 'Total cobrado', value: money(s.amountCents), strong: true },
            ...(s.refundedCents ? [{ label: 'Estornado', value: `−${money(s.refundedCents)}` }] : []),
          ]}
        />
        {s.refunds.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 text-xs font-medium tracking-wide text-muted uppercase">Estornos</p>
            <ul className="flex flex-col gap-2">
              {s.refunds.map((r) => (
                <li key={r.id} className="rounded-md border border-line px-3 py-2 text-sm">
                  <p className="flex items-center justify-between gap-2">
                    <span className="tnum font-medium">−{money(r.amountCents)}</span>
                    <Badge tone={REFUND_TONE[r.status]}>{refundStatusLabel[r.status]}</Badge>
                  </p>
                  <p className="mt-0.5 text-slate">{r.reason}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    {r.method === 'card' ? 'Cartão' : 'Carteira'} · {dateTime(r.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

export function CommandsCard({ commands }: { commands: Command[] }) {
  return (
    <Card>
      <CardHeader title="Comandos ao carregador" description="Os comandos ligados a esta sessão, com quem enviou, o motivo e a resposta." />
      {commands.length === 0 ? (
        <EmptyState title="Nenhum comando nesta sessão" />
      ) : (
        <ul className="divide-y divide-line">
          {commands.map((c) => (
            <li key={c.commandId} className="px-5 py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{commandLabel[c.command]}</span>
                <CommandStatusBadge status={c.status} />
              </div>
              <p className="text-xs text-muted">
                {c.actor?.name ?? 'Sistema'} · {dateTime(c.createdAt)}
                {c.ocppResult && ` · ${ocppResultLabel[c.ocppResult]}`}
                {c.completedAt && ` às ${time(c.completedAt)}`}
              </p>
              {c.reason && <p className="mt-1 text-[13px] text-slate">“{c.reason}”</p>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/**
 * Log OCPP do carregador durante a sessão (GET /v1/manage/ocpp-logs, janela do início ao fim da
 * sessão com 2 min de folga). Só para quem tem `ocpp_logs.read`.
 */
export function OcppLogCard({ s }: { s: SessionDetail }) {
  const start = new Date(s.startedAt ?? s.createdAt).getTime() - 120_000;
  const endIso = s.unpluggedAt ?? (s.state === 'failed' ? s.chargingEndedAt : null);
  const end = endIso ? new Date(endIso).getTime() + 120_000 : null;
  const from = new Date(start).toISOString();
  const to = end ? new Date(end).toISOString() : undefined;
  const log = useQuery({
    queryKey: ['ocpp-log', s.chargerId, from, to ?? 'agora'],
    queryFn: () => api.ocppLogs({ chargerId: s.chargerId, from, to, limit: 500 }),
    refetchInterval: to ? false : 10_000,
  });
  return (
    <Card>
      <CardHeader title="Log OCPP" description="Mensagens trocadas com o carregador durante a sessão, as mais recentes primeiro. Retido para auditoria." />
      <QueryView query={log}>{({ data }) => <OcppLogList entries={data} />}</QueryView>
    </Card>
  );
}

/** Lista do log OCPP; cada linha abre o payload cru. */
export function OcppLogList({ entries }: { entries: OcppLogEntry[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (entries.length === 0) return <EmptyState title="Sem mensagens no período" text="O log chega pelo servidor OCPP; carregador sem conexão não gera mensagens." />;
  return (
    <ol className="max-h-[480px] divide-y divide-line overflow-y-auto font-mono text-[12px]">
      {entries.map((e, i) => {
        const id = e.id ?? `${e.at}-${i}`;
        return (
          <li key={id}>
            <button className="flex w-full items-center gap-3 px-5 py-2 text-left hover:bg-ink/5" onClick={() => setOpenId(openId === id ? null : id)} aria-expanded={openId === id}>
              <span className="w-16 shrink-0 text-muted">{time(e.at)}</span>
              <Direction e={e} />
              <span className="truncate text-ink">{entryName(e)}</span>
              {e.messageType === 4 && <Badge tone="danger">erro</Badge>}
            </button>
            {openId === id && <pre className="overflow-x-auto bg-paper px-5 py-2 text-[11px] text-slate">{JSON.stringify(e.payload, null, 2)}</pre>}
          </li>
        );
      })}
    </ol>
  );
}

function Direction({ e }: { e: OcppLogEntry }) {
  const label = e.direction === 'in' ? 'Do carregador' : e.direction === 'out' ? 'Para o carregador' : 'Evento da conexão';
  return (
    <span className={cn('w-4 shrink-0', e.direction === 'in' ? 'text-info' : e.direction === 'out' ? 'text-accent' : 'text-muted')} title={label} aria-label={label}>
      {e.direction === 'in' ? '←' : e.direction === 'out' ? '→' : '•'}
    </span>
  );
}

const EVENT_LABEL: Record<string, string> = { connected: 'Carregador conectou', disconnected: 'Carregador desconectou', auth_failed: 'Senha OCPP recusada' };

/** Nome da linha: a ação OCPP, o evento da conexão ou, na resposta, "Resposta" com o id da mensagem. */
function entryName(e: OcppLogEntry): string {
  if (e.direction === 'event') return EVENT_LABEL[e.action ?? ''] ?? e.action ?? 'Evento';
  if (e.action) return e.action;
  const kind = e.messageType === 4 ? 'Erro' : 'Resposta';
  return e.messageId ? `${kind} · ${e.messageId.slice(0, 8)}` : kind;
}
