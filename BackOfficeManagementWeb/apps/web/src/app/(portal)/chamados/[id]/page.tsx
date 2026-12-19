'use client';

/**
 * Clientes › Chamados › detalhe (fluxo 3 do M3). O atendimento vê a mensagem, a sessão com recibo,
 * ajustes e log OCPP, estorna na alçada (o estorno fica ligado ao chamado), escala ao N2 e fecha.
 * Mudar status e notas pedem `tickets.manage`. As notas são internas: o app do motorista mostra
 * só o status do chamado. O problema no carregador de estação de cliente está com o dono dela, no Gestão
 * (`routedTo`); "Escalar ao N2" é o que o cliente vê como "Com a RecarPlug", e "Voltou do N2" o devolve.
 */
import {
  dateTime,
  duration,
  kwh,
  messageFor,
  money,
  pct,
  standardLabel,
  ticketCategoryLabel,
  ticketEventLabel,
  ticketStatusLabel,
  type Receipt,
  type TicketDetail,
  type TicketEvent,
  type TicketPatch,
} from '@plugga/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Paperclip, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { QueryView, SessionStateBadge, SlaBadge, TicketStatusBadge, UnavailableTag } from '@/components/domain';
import { ReasonDialog } from '@/components/reason-dialog';
import { RefundDialog } from '@/components/refund-dialog';
import { CommandsCard, OcppLogList } from '@/components/session-panels';
import { Badge, Banner, Button, Card, CardBody, CardHeader, Field, KeyValue, PageHeader, Textarea } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useNow } from '@/lib/hooks';

const AFFECTED = ['ticket', 'tickets'];

type Action = { status: TicketPatch['status']; title: string; description: string; label: string; placeholder: string; minLength: number; success: string };

const ACTIONS: Record<'escalate' | 'back' | 'close' | 'reopen', Action> = {
  escalate: {
    status: 'pending_n2',
    title: 'Escalar ao N2',
    description: 'Para problema de software ou de equipamento que o atendimento não resolve. O chamado vai para a fila "No N2".',
    label: 'O que o N2 precisa saber',
    placeholder: 'Ex.: o log mostra StopTransaction sem motivo e o recibo saiu antes do último MeterValues',
    minLength: 8,
    success: 'Chamado escalado ao N2.',
  },
  back: {
    status: 'pending_operator',
    title: 'Voltou do N2',
    description: 'O chamado volta para o atendimento.',
    label: 'O que o N2 respondeu',
    placeholder: 'Ex.: falha de firmware confirmada pelo fabricante; seguir com o estorno',
    minLength: 3,
    success: 'Chamado de volta com o atendimento.',
  },
  close: {
    status: 'closed',
    title: 'Fechar chamado',
    description: 'O app do motorista passa a mostrar o chamado como encerrado. A nota fica no andamento, para a equipe.',
    label: 'Como foi resolvido',
    placeholder: 'Ex.: ociosidade estornada; motorista avisado pelo WhatsApp',
    minLength: 3,
    success: 'Chamado fechado.',
  },
  reopen: {
    status: 'pending_operator',
    title: 'Reabrir chamado',
    description: 'O chamado volta para a fila em aberto, com o prazo de resposta original.',
    label: 'Por que reabrir',
    placeholder: 'Ex.: o motorista voltou a contestar o mesmo valor',
    minLength: 3,
    success: 'Chamado reaberto.',
  },
};

export default function TicketDetailPage() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery({ queryKey: ['ticket', id], queryFn: () => api.tickets.get(id) });
  return <QueryView query={q}>{(t) => <TicketView t={t} />}</QueryView>;
}

function TicketView({ t }: { t: TicketDetail }) {
  const can = useCan();
  const qc = useQueryClient();
  const now = useNow(30_000);
  const [action, setAction] = useState<keyof typeof ACTIONS | null>(null);
  const [busy, setBusy] = useState(false);
  const manage = can('tickets.manage');
  const closed = t.status === 'closed';
  const refresh = () => qc.invalidateQueries({ predicate: (x) => AFFECTED.includes(String(x.queryKey[0])) });

  async function take() {
    setBusy(true);
    try {
      await api.tickets.update(t.id, { status: 'pending_operator' });
      toast.success('Chamado em atendimento. O motorista vê "Em análise pelo operador".');
      await refresh();
    } catch (e) {
      toast.error(messageFor(e));
    } finally {
      setBusy(false);
    }
  }

  const a = action ? ACTIONS[action] : null;

  return (
    <>
      <PageHeader
        back={{ href: '/chamados', label: 'Chamados' }}
        title={t.subject}
        description={`Protocolo ${t.protocol} · ${ticketCategoryLabel[t.category]}${t.station ? ` · ${t.station.name}` : ''} · aberto ${dateTime(t.createdAt)} pelo ${t.channel === 'whatsapp' ? 'WhatsApp' : 'app'}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <TicketStatusBadge status={t.status} />
            <SlaBadge ticket={t} now={now} />
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_420px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader
              title={
                can('drivers.read') ? (
                  <Link href={`/motoristas/${t.driver.id}`} className="hover:underline">
                    {t.driver.name ?? 'Motorista'}
                  </Link>
                ) : (
                  (t.driver.name ?? 'Motorista')
                )
              }
              description={`Mensagem do motorista${t.driver.document ? ` · CPF ${t.driver.document}` : ''}`}
            />
            <CardBody>
              <p className="text-sm whitespace-pre-line text-ink">{t.body}</p>
              {t.attachments.length > 0 && (
                <div className="mt-4">
                  <p className="mb-2 flex items-center gap-2">
                    <span className="text-xs font-medium tracking-wide text-muted uppercase">Anexos</span>
                    <UnavailableTag />
                  </p>
                  <ul className="flex flex-wrap gap-2">
                    {t.attachments.map((x) => (
                      <li key={x.id} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs text-muted" title="O download do anexo ainda não existe na API">
                        <Paperclip className="size-3" /> {attachmentLabel(x.contentType)} · {Math.max(1, Math.round(x.sizeBytes / 1024))} KB
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardBody>
          </Card>

          {manage && (
            <Card>
              <CardHeader
                title="Atendimento"
                description={closed ? `Fechado ${dateTime(t.closedAt)}.` : 'Mude o status pelo andamento do chamado. Cada mudança fica no histórico com o seu nome.'}
                actions={<Badge tone={t.routedTo === 'client' ? 'accent' : 'neutral'}>{routeLabel(t)}</Badge>}
              />
              {t.routedTo === 'client' && !closed && (
                <div className="px-5 pt-4">
                  <Banner tone="info" title={`Com o cliente ${t.client?.name ?? ''}`}>
                    O dono da estação responde este chamado no Gestão. Acompanhe o prazo e, se ele encaminhar à RecarPlug, o chamado aparece no N2.
                  </Banner>
                </div>
              )}
              <CardBody className="flex flex-wrap gap-2">
                {t.status === 'open' && (
                  <Button variant="dark" loading={busy} onClick={take}>
                    Atender
                  </Button>
                )}
                {t.status === 'pending_n2' && <Button onClick={() => setAction('back')}>Voltou do N2</Button>}
                {!closed && t.status !== 'pending_n2' && <Button onClick={() => setAction('escalate')}>Escalar ao N2</Button>}
                {!closed && (
                  <Button variant={t.status === 'open' ? 'secondary' : 'dark'} onClick={() => setAction('close')}>
                    Fechar
                  </Button>
                )}
                {closed && <Button onClick={() => setAction('reopen')}>Reabrir</Button>}
              </CardBody>
            </Card>
          )}

          <Timeline t={t} manage={manage} onSaved={refresh} />
        </div>

        <div className="flex flex-col gap-6">
          {t.session ? (
            <SessionSide t={t} />
          ) : (
            <Card>
              <CardHeader
                title={t.station ? t.station.name : 'Sem sessão ligada'}
                description={
                  t.station
                    ? `O motorista escolheu a estação sem apontar uma recarga${t.client ? ` · cliente ${t.client.name}` : ''}.`
                    : 'O motorista não apontou uma recarga nem a estação neste chamado.'
                }
                actions={
                  t.station && (
                    <Link href={`/estacoes/${t.station.id}`} className="inline-flex items-center gap-1 text-[13px] font-medium text-brand hover:underline">
                      Abrir <ArrowUpRight className="size-3.5" />
                    </Link>
                  )
                }
              />
            </Card>
          )}
        </div>
      </div>

      {a && (
        <ReasonDialog
          open
          onOpenChange={(v) => !v && setAction(null)}
          title={a.title}
          description={a.description}
          label={a.label}
          placeholder={a.placeholder}
          minLength={a.minLength}
          confirmLabel={a.title}
          onConfirm={async (note) => {
            await api.tickets.update(t.id, { status: a.status, note });
            toast.success(a.success);
            await refresh();
          }}
        />
      )}
    </>
  );
}

function routeLabel(t: TicketDetail): string {
  return t.routedTo === 'client' ? `Com o cliente${t.client ? ` ${t.client.name}` : ''}` : 'Com a RecarPlug';
}

function attachmentLabel(type: string): string {
  if (type.startsWith('image/')) return 'Foto';
  if (type === 'application/pdf') return 'PDF';
  return 'Arquivo';
}

/** Andamento do chamado, do mais antigo ao mais recente, e a nota interna. */
function Timeline({ t, manage, onSaved }: { t: TicketDetail; manage: boolean; onSaved: () => Promise<unknown> }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    setBusy(true);
    setError(null);
    try {
      await api.tickets.addNote(t.id, note.trim());
      setNote('');
      toast.success('Nota adicionada ao andamento.');
      await onSaved();
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader title="Andamento" description="Mudanças de status, notas e estornos. Só a equipe vê; o app do motorista mostra o status." />
      <CardBody className="flex flex-col gap-4">
        <ol className="flex flex-col gap-3">
          <li className="text-sm">
            <p className="font-medium">Chamado aberto</p>
            <p className="text-xs text-muted">
              {t.driver.name ?? 'Motorista'} · {dateTime(t.createdAt)}
            </p>
          </li>
          {t.events.map((e) => (
            <li key={e.id} className="border-l-2 border-line pl-3 text-sm">
              <p className="font-medium">{eventTitle(e)}</p>
              <p className="text-xs text-muted">
                {e.actor ?? 'Sistema'} · {dateTime(e.at)}
              </p>
              {e.note && <p className="mt-1 text-[13px] whitespace-pre-line text-slate">{e.note}</p>}
            </li>
          ))}
        </ol>
        {manage && (
          <div className="flex flex-col gap-2 border-t border-line pt-4">
            <Field label="Nota interna" htmlFor="ticket-note" hint="Mínimo de 3 caracteres. Fica no andamento com o seu nome.">
              <Textarea id="ticket-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="Ex.: liguei para o motorista, ele confirmou que o cabo travou às 18h" />
            </Field>
            {error && (
              <p className="text-sm text-danger" role="alert">
                {error}
              </p>
            )}
            <div className="flex justify-end">
              <Button loading={busy} disabled={note.trim().length < 3} onClick={add}>
                Adicionar nota
              </Button>
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function eventTitle(e: TicketEvent): string {
  if (e.kind === 'status_change' && e.to) return e.from ? `${ticketStatusLabel[e.from]} → ${ticketStatusLabel[e.to]}` : ticketStatusLabel[e.to];
  return ticketEventLabel[e.kind];
}

/** A sessão do chamado: resumo, recibo com ajustes, estorno ligado ao chamado, comandos e log OCPP. */
function SessionSide({ t }: { t: TicketDetail }) {
  const can = useCan();
  const s = t.session!;
  // O detalhe da sessão traz estornos e comandos; o chamado traz o recibo e o log.
  const detail = useQuery({ queryKey: ['session', s.sessionId], queryFn: () => api.sessions.get(s.sessionId) });
  const [refund, setRefund] = useState(false);
  const d = detail.data;
  const refundable = d ? d.amountCents - d.refundedCents : 0;
  const open = !['completed', 'failed'].includes(s.state);

  return (
    <>
      <Card>
        <CardHeader
          title="Sessão do chamado"
          description={`${s.stationName} · ${s.connectorCode} (${standardLabel[s.connectorStandard]}) · ${dateTime(s.startedAt ?? s.createdAt)}`}
          actions={
            <Link href={`/sessoes/${s.sessionId}`} className="inline-flex items-center gap-1 text-[13px] font-medium text-brand hover:underline">
              Abrir <ArrowUpRight className="size-3.5" />
            </Link>
          }
        />
        <CardBody className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-sm">{s.nickname}</span>
            <SessionStateBadge state={s.state} />
          </div>
          <KeyValue
            items={[
              { label: 'Energia', value: kwh(s.energyWh) },
              { label: 'Tempo de carga', value: duration(s.chargeDurationSec) },
              { label: 'Tempo parado', value: duration(s.idleDurationSec) },
              { label: 'Bateria', value: `${pct(s.socStartPct)} → ${pct(s.socEndPct ?? s.socNowPct)}` },
              { label: 'Ociosidade cobrada', value: money(s.idleCents) },
              { label: open ? 'Valor parcial' : 'Valor', value: money(s.amountCents), strong: true },
            ]}
          />
          {d && !open && can('refunds.create', s.stationId) && refundable > 0 && (
            <Button variant="dark" icon={<Undo2 className="size-4" />} onClick={() => setRefund(true)}>
              Estornar na alçada
            </Button>
          )}
          {d && d.refundedCents > 0 && refundable === 0 && <Badge tone="success">Sessão estornada por completo</Badge>}
          {open && <Banner tone="info">A sessão ainda está aberta: o estorno fica disponível quando ela encerrar.</Banner>}
        </CardBody>
      </Card>
      <ReceiptCard receipt={t.receipt} />
      {d && <CommandsCard commands={d.commands} />}
      {can('ocpp_logs.read', s.stationId) && (
        <Card>
          <CardHeader title="Log OCPP" description="Mensagens do carregador na janela da sessão, 2 minutos antes e depois." />
          <OcppLogList entries={[...t.ocppLog].reverse()} />
        </Card>
      )}
      {d && <RefundDialog session={d} ticketId={t.id} open={refund} onOpenChange={setRefund} />}
    </>
  );
}

function ReceiptCard({ receipt: r }: { receipt: Receipt | null }) {
  return (
    <Card>
      <CardHeader title="Recibo" description={r ? `Nº ${r.number} · emitido ${dateTime(r.issuedAt)}` : 'Emitido quando a sessão termina.'} />
      <CardBody>
        {r ? (
          <>
            <KeyValue
              items={[
                { label: 'Energia', value: money(r.energyCents) },
                { label: 'Tempo e taxa por sessão', value: money(r.timeCents) },
                { label: 'Ociosidade', value: money(r.idleCents) },
                ...(r.discountCents ? [{ label: 'Abatimento (saldo acabou)', value: `−${money(r.discountCents)}` }] : []),
                { label: 'Total do recibo', value: money(r.totalCents) },
                ...(r.adjustments.length ? [{ label: 'Total com ajustes', value: money(r.adjustedTotalCents), strong: true }] : []),
              ]}
            />
            {r.adjustments.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-xs font-medium tracking-wide text-muted uppercase">Ajustes</p>
                <ul className="flex flex-col gap-2">
                  {r.adjustments.map((x) => (
                    <li key={x.id} className="rounded-md border border-line px-3 py-2 text-sm">
                      <p className="flex justify-between gap-2 font-medium">
                        <span>{x.amountCents < 0 ? 'Estorno' : 'Ajuste'}</span>
                        <span className="tnum">{x.amountCents < 0 ? `−${money(-x.amountCents)}` : money(x.amountCents)}</span>
                      </p>
                      <p className="text-slate">{x.reason}</p>
                      <p className="mt-0.5 text-xs text-muted">{dateTime(x.createdAt)}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <p className="text-sm text-muted">Sem recibo para esta sessão.</p>
        )}
      </CardBody>
    </Card>
  );
}
