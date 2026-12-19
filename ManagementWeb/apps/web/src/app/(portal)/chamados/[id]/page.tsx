'use client';

/**
 * Chamados › detalhe. O cliente vê a mensagem do motorista, a estação e a recarga (se houver), atende,
 * encaminha à RecarPlug (status `pending_n2`, que a equipe devolve pelo portal interno) e fecha. Mudar status
 * e notas pedem `tickets.manage` (dono e admin). As notas são internas: o app do motorista mostra só o status.
 * Estorno e log OCPP ficam com a equipe RecarPlug.
 */
import {
  clientTicketStatusLabel,
  dateTime,
  duration,
  kwh,
  messageFor,
  money,
  pct,
  standardLabel,
  ticketEventLabel,
  type Receipt,
  type TicketDetail,
  type TicketEvent,
  type TicketPatch,
} from '@plugga/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Paperclip } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { QueryView, SessionStateBadge, SlaBadge, TicketStatusBadge } from '@/components/domain';
import { ReasonDialog } from '@/components/reason-dialog';
import { CommandsCard } from '@/components/session-panels';
import { Banner, Button, Card, CardBody, CardHeader, Field, KeyValue, PageHeader, Textarea } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useNow } from '@/lib/hooks';

const AFFECTED = ['ticket', 'tickets'];

type Action = { status: TicketPatch['status']; title: string; description: string; label: string; placeholder: string; minLength: number; success: string };

const ACTIONS: Record<'forward' | 'close' | 'reopen', Action> = {
  forward: {
    status: 'pending_n2',
    title: 'Encaminhar à RecarPlug',
    description: 'Para o que você não resolve na estação, como falha de software do carregador ou cobrança. A equipe RecarPlug assume e devolve o chamado se precisar de você.',
    label: 'O que a RecarPlug precisa saber',
    placeholder: 'Ex.: reiniciamos o carregador e ele continua sem iniciar a recarga no conector 2',
    minLength: 8,
    success: 'Chamado encaminhado à RecarPlug.',
  },
  close: {
    status: 'closed',
    title: 'Fechar chamado',
    description: 'O app do motorista passa a mostrar o chamado como encerrado. A nota fica no andamento, para a equipe.',
    label: 'Como foi resolvido',
    placeholder: 'Ex.: conector trocado pela manutenção; carregador testado e funcionando',
    minLength: 3,
    success: 'Chamado fechado.',
  },
  reopen: {
    status: 'pending_operator',
    title: 'Reabrir chamado',
    description: 'O chamado volta para em atendimento, com o prazo de resposta original.',
    label: 'Por que reabrir',
    placeholder: 'Ex.: o motorista avisou que o problema voltou',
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
  const withNetwork = t.status === 'pending_n2';
  const refresh = () => qc.invalidateQueries({ predicate: (x) => AFFECTED.includes(String(x.queryKey[0])) });

  async function take() {
    setBusy(true);
    try {
      await api.tickets.update(t.id, { status: 'pending_operator' });
      toast.success('Chamado em atendimento. O motorista vê que ele está em análise.');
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
        description={`Protocolo ${t.protocol}${t.station ? ` · ${t.station.name}` : ''} · aberto ${dateTime(t.createdAt)} pelo ${t.channel === 'whatsapp' ? 'WhatsApp' : 'app'}`}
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
            <CardHeader title={t.driver.name ?? 'Motorista'} description="Mensagem do motorista" />
            <CardBody>
              <p className="text-sm whitespace-pre-line text-ink">{t.body}</p>
              {t.attachments.length > 0 && (
                <ul className="mt-4 flex flex-wrap gap-2">
                  {t.attachments.map((x) => (
                    <li key={x.id} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs text-muted">
                      <Paperclip className="size-3" /> {attachmentLabel(x.contentType)} · {Math.max(1, Math.round(x.sizeBytes / 1024))} KB
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          {manage && (
            <Card>
              <CardHeader
                title="Atendimento"
                description={closed ? `Fechado ${dateTime(t.closedAt)}.` : 'Mude o status pelo andamento do chamado. Cada mudança fica no histórico com o seu nome.'}
              />
              <CardBody className="flex flex-col gap-3">
                {withNetwork && (
                  <Banner tone="info" title="Com a RecarPlug">
                    A equipe RecarPlug está com o chamado e devolve para você se precisar. Você pode deixar notas no andamento.
                  </Banner>
                )}
                <div className="flex flex-wrap gap-2">
                  {t.status === 'open' && (
                    <Button variant="dark" loading={busy} onClick={take}>
                      Atender
                    </Button>
                  )}
                  {!closed && !withNetwork && <Button onClick={() => setAction('forward')}>Encaminhar à RecarPlug</Button>}
                  {!closed && !withNetwork && (
                    <Button variant={t.status === 'open' ? 'secondary' : 'dark'} onClick={() => setAction('close')}>
                      Fechar
                    </Button>
                  )}
                  {closed && <Button onClick={() => setAction('reopen')}>Reabrir</Button>}
                </div>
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
                title={t.station ? t.station.name : 'Estação'}
                description="O motorista escolheu a estação sem apontar uma recarga."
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
      <CardHeader title="Andamento" description="Mudanças de status e notas, suas e da equipe RecarPlug. O app do motorista mostra só o status." />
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
            <Field label="Nota interna" htmlFor="ticket-note" hint="Mínimo de 3 caracteres. Fica no andamento com o seu nome; a equipe RecarPlug também vê.">
              <Textarea id="ticket-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="Ex.: técnico agendado para amanhã às 9h" />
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
  if (e.kind === 'status_change' && e.to) return e.from ? `${clientTicketStatusLabel[e.from]} → ${clientTicketStatusLabel[e.to]}` : clientTicketStatusLabel[e.to];
  return ticketEventLabel[e.kind];
}

/** A recarga do chamado: resumo, recibo com ajustes e comandos enviados ao carregador. */
function SessionSide({ t }: { t: TicketDetail }) {
  const s = t.session!;
  const detail = useQuery({ queryKey: ['session', s.sessionId], queryFn: () => api.sessions.get(s.sessionId) });
  const open = !['completed', 'failed'].includes(s.state);

  return (
    <>
      <Card>
        <CardHeader
          title="Recarga do chamado"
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
        </CardBody>
      </Card>
      <ReceiptCard receipt={t.receipt} />
      {detail.data && <CommandsCard commands={detail.data.commands} />}
    </>
  );
}

function ReceiptCard({ receipt: r }: { receipt: Receipt | null }) {
  return (
    <Card>
      <CardHeader title="Recibo" description={r ? `Nº ${r.number} · emitido ${dateTime(r.issuedAt)}` : 'Emitido quando a recarga termina.'} />
      <CardBody>
        {r ? (
          <KeyValue
            items={[
              { label: 'Energia', value: money(r.energyCents) },
              { label: 'Tempo e taxa por sessão', value: money(r.timeCents) },
              { label: 'Ociosidade', value: money(r.idleCents) },
              ...(r.discountCents ? [{ label: 'Abatimento (saldo acabou)', value: `−${money(r.discountCents)}` }] : []),
              { label: 'Total do recibo', value: money(r.totalCents) },
              ...(r.adjustments.length ? [{ label: 'Total com estornos', value: money(r.adjustedTotalCents), strong: true }] : []),
            ]}
          />
        ) : (
          <p className="text-sm text-muted">Sem recibo para esta recarga.</p>
        )}
      </CardBody>
    </Card>
  );
}
