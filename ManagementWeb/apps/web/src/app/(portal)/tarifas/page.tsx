'use client';

import {
  activeTariffFor,
  dateTime,
  money,
  relative,
  tariffCurrentLabel,
  tariffTargetLabel,
  messageFor,
  type CurrentType,
  type Station,
  type Tariff,
} from '@plugga/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { QueryView, TariffStatusBadge, useStations } from '@/components/domain';
import { ReasonDialog } from '@/components/reason-dialog';
import { TariffPricesView } from '@/components/tariff-view';
import { Badge, Banner, Button, ButtonLink, Card, CardBody, CardHeader, EmptyState, PageHeader, Table, Tabs, Td, Th } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useNow } from '@/lib/hooks';

type Tab = 'active' | 'draft' | 'approved' | 'history';
const CURRENTS: CurrentType[] = ['ac', 'dc'];

export default function TariffsPage() {
  const can = useCan();
  const tariffs = useQuery({ queryKey: ['tariffs'], queryFn: () => api.tariffs.list(), refetchInterval: 60_000 });
  const stations = useStations();
  const [tab, setTab] = useState<Tab>('active');
  const all = tariffs.data?.data ?? [];
  const drafts = all.filter((t) => t.status === 'draft');
  const scheduled = all.filter((t) => t.status === 'approved');

  return (
    <>
      <PageHeader
        title="Tarifas"
        description="Preço com data para entrar em vigor. Sessão aberta continua no preço em que começou."
        actions={
          can('tariffs.draft') && (
            <ButtonLink href="/tarifas/nova" variant="dark" icon={<Plus className="size-4" />}>
              Nova tarifa
            </ButtonLink>
          )
        }
      />
      <div className="mb-4 flex">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'active', label: 'Vigentes' },
            { value: 'draft', label: 'Aguardando aprovação', count: drafts.length },
            { value: 'approved', label: 'Agendadas', count: scheduled.length },
            { value: 'history', label: 'Histórico' },
          ]}
        />
      </div>
      <QueryView query={tariffs}>
        {({ data }) =>
          tab === 'active' ? (
            <ActiveTariffs tariffs={data} stations={stations.data ?? []} />
          ) : tab === 'draft' ? (
            <DraftTariffs drafts={drafts} all={data} />
          ) : tab === 'approved' ? (
            <ScheduledTariffs scheduled={scheduled} />
          ) : (
            <HistoryTable tariffs={data} />
          )
        }
      </QueryView>
    </>
  );
}

/** Nome, preço e origem (própria da estação ou da rede) da tarifa vigente de um conector. */
function EffectiveCell({ t, stationId }: { t: Tariff | null; stationId: string }) {
  if (!t) return <span className="text-sm text-danger">Sem tarifa vigente</span>;
  return (
    <div className="text-sm">
      <p>
        <span className="tnum font-semibold">{money(t.prices.kwhCents)}</span>
        <span className="text-muted">/kWh</span>
        {t.periods.length > 0 && <span className="text-muted"> · {t.periods.length} janela{t.periods.length === 1 ? '' : 's'}</span>}
      </p>
      <p className="text-xs text-muted">
        {t.name} · {t.stationId === stationId ? 'própria' : 'da rede'}
      </p>
    </div>
  );
}

function ActiveTariffs({ tariffs, stations }: { tariffs: Tariff[]; stations: Station[] }) {
  const network = CURRENTS.map((c) => ({ current: c, t: activeTariffFor(tariffs, null, c) }));
  // A mesma tarifa da rede pode valer para AC e DC (sem corrente): aparece uma vez só.
  const shown = network.filter((n, i) => !n.t || network.findIndex((m) => m.t?.id === n.t?.id) === i);
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader title="Preço padrão da RecarPlug" description="Vale para toda estação sem preço próprio, pela corrente do conector." />
        <CardBody className="flex flex-col divide-y divide-line">
          {shown.map(({ current, t }) => (
            <div key={current} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {t ? t.name : `Corrente ${tariffCurrentLabel(current)}`}
                  {t && <Badge>{tariffCurrentLabel(t.current)}</Badge>}
                </p>
                {t && <Badge tone="success">Vigente desde {dateTime(t.activatedAt ?? t.validFrom)}</Badge>}
              </div>
              {t ? (
                <TariffPricesView prices={t.prices} periods={t.periods} />
              ) : (
                <p className="text-sm text-danger">
                  Sem tarifa vigente da rede para {tariffCurrentLabel(current)}. Só dá para cadastrar conector {tariffCurrentLabel(current)} em estação com tarifa própria.
                </p>
              )}
            </div>
          ))}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Por estação" description="A tarifa da estação vence a da rede; a da corrente vence a que vale para as duas." />
        <Table>
          <thead>
            <tr>
              <Th>Estação</Th>
              <Th>AC</Th>
              <Th>DC</Th>
            </tr>
          </thead>
          <tbody>
            {stations.map((s) => (
              <tr key={s.id}>
                <Td className="font-medium">{s.name}</Td>
                {CURRENTS.map((c) => (
                  <Td key={c}>
                    <EffectiveCell t={activeTariffFor(tariffs, s.id, c)} stationId={s.id} />
                  </Td>
                ))}
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}

function DraftTariffs({ drafts, all }: { drafts: Tariff[]; all: Tariff[] }) {
  const can = useCan();
  const qc = useQueryClient();
  const now = useNow(30_000);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Tariff | null>(null);
  const canApprove = can('tariffs.approve');

  async function approve(t: Tariff) {
    setBusy(t.id);
    try {
      await api.tariffs.approve(t.id);
      toast.success(`Tarifa aprovada. Entra em vigor em ${dateTime(t.validFrom)} para sessões novas.`);
      await qc.invalidateQueries({ queryKey: ['tariffs'] });
    } catch (e) {
      toast.error(messageFor(e));
    } finally {
      setBusy(null);
    }
  }

  if (drafts.length === 0) {
    return (
      <Card>
        <EmptyState title="Nenhuma tarifa aguardando aprovação" text="O preço proposto pelo financeiro aparece aqui para o dono ou um administrador aprovar." />
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {!canApprove && <Banner tone="info">Só dono e admin aprovam tarifa. Você acompanha as propostas aqui.</Banner>}
      {drafts.map((t) => {
        const past = new Date(t.validFrom).getTime() < now;
        const compare = (t.current ? [t.current] : CURRENTS).map((c) => ({ c, cur: activeTariffFor(all, t.stationId, c) }));
        return (
          <Card key={t.id} data-testid="pending-tariff">
            <CardHeader
              title={t.name}
              description={`${tariffTargetLabel(t)} · ${tariffCurrentLabel(t.current)} · proposta por ${t.createdBy?.name ?? 'sistema'} ${relative(t.createdAt, now)} · vigência a partir de ${dateTime(t.validFrom)}`}
              actions={<TariffStatusBadge status={t.status} />}
            />
            <CardBody className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-medium tracking-wide text-muted uppercase">Proposta</p>
                <TariffPricesView prices={t.prices} periods={t.periods} />
              </div>
              <div className="flex flex-col gap-3">
                <p className="text-xs font-medium tracking-wide text-muted uppercase">Hoje</p>
                {compare.map(({ c, cur }) => (
                  <div key={c}>
                    {compare.length > 1 && <p className="mb-1 text-xs text-muted">{tariffCurrentLabel(c)}</p>}
                    {cur ? (
                      <>
                        <TariffPricesView prices={cur.prices} periods={cur.periods} compact />
                        <p className="mt-1 text-xs text-muted">{cur.name}</p>
                      </>
                    ) : (
                      <p className="text-sm text-muted">Sem tarifa vigente.</p>
                    )}
                  </div>
                ))}
              </div>
            </CardBody>
            {canApprove && (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">
                {past && <p className="mr-auto text-[13px] text-warning">A vigência já passou. Recuse e crie outra com vigência futura.</p>}
                <Button variant="ghost" icon={<X className="size-4" />} onClick={() => setRejecting(t)}>
                  Recusar
                </Button>
                <Button variant="dark" icon={<Check className="size-4" />} loading={busy === t.id} disabled={past} onClick={() => approve(t)}>
                  Aprovar
                </Button>
              </div>
            )}
          </Card>
        );
      })}
      <ReasonDialog
        open={!!rejecting}
        onOpenChange={(v) => !v && setRejecting(null)}
        title="Recusar tarifa"
        description={rejecting ? `${rejecting.name} · proposta por ${rejecting.createdBy?.name ?? 'sistema'}` : undefined}
        label="Motivo da recusa"
        placeholder="Ex.: preço abaixo do custo de energia da distribuidora"
        confirmLabel="Recusar"
        danger
        onConfirm={async (reason) => {
          if (!rejecting) return;
          await api.tariffs.reject(rejecting.id, reason);
          toast.success('Tarifa recusada. O motivo fica no histórico.');
          await qc.invalidateQueries({ queryKey: ['tariffs'] });
        }}
      />
    </div>
  );
}

function ScheduledTariffs({ scheduled }: { scheduled: Tariff[] }) {
  const can = useCan();
  const qc = useQueryClient();
  const now = useNow(30_000);
  const [canceling, setCanceling] = useState<Tariff | null>(null);

  if (scheduled.length === 0) {
    return (
      <Card>
        <EmptyState title="Nenhuma tarifa agendada" text="Tarifa aprovada fica aqui até a data de vigência. Na hora, ela substitui a anterior nos conectores." />
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {scheduled.map((t) => (
        <Card key={t.id}>
          <CardHeader
            title={t.name}
            description={`${tariffTargetLabel(t)} · ${tariffCurrentLabel(t.current)} · entra em vigor ${relative(t.validFrom, now)} (${dateTime(t.validFrom)})`}
            actions={<TariffStatusBadge status={t.status} />}
          />
          <CardBody className="flex flex-col gap-3">
            <TariffPricesView prices={t.prices} periods={t.periods} />
            <p className="text-[13px] text-muted">
              Proposta por {t.createdBy?.name ?? 'sistema'} · aprovada por {t.approvedBy?.name ?? '—'} em {dateTime(t.approvedAt)}
            </p>
          </CardBody>
          {can('tariffs.approve') && (
            <div className="flex justify-end border-t border-line px-5 py-3">
              <Button variant="ghost" icon={<X className="size-4" />} onClick={() => setCanceling(t)}>
                Cancelar agendamento
              </Button>
            </div>
          )}
        </Card>
      ))}
      <ReasonDialog
        open={!!canceling}
        onOpenChange={(v) => !v && setCanceling(null)}
        title="Cancelar tarifa agendada"
        description={canceling ? `${canceling.name} · vigência em ${dateTime(canceling.validFrom)}` : undefined}
        label="Motivo do cancelamento"
        placeholder="Ex.: reajuste adiado pela diretoria"
        confirmLabel="Cancelar agendamento"
        danger
        onConfirm={async (reason) => {
          if (!canceling) return;
          await api.tariffs.reject(canceling.id, reason);
          toast.success('Agendamento cancelado. A tarifa vigente continua valendo.');
          await qc.invalidateQueries({ queryKey: ['tariffs'] });
        }}
      />
    </div>
  );
}

function HistoryTable({ tariffs }: { tariffs: Tariff[] }) {
  return (
    <Card>
      <Table>
        <thead>
          <tr>
            <Th>Tarifa</Th>
            <Th align="right">kWh</Th>
            <Th>Vigência</Th>
            <Th>Situação</Th>
            <Th>Trilha</Th>
          </tr>
        </thead>
        <tbody>
          {[...tariffs]
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .map((t) => (
              <tr key={t.id}>
                <Td>
                  <p className="font-medium">{t.name}</p>
                  <p className="text-xs text-muted">
                    {tariffTargetLabel(t)} · {tariffCurrentLabel(t.current)}
                    {t.connectorsUsing > 0 ? ` · ${t.connectorsUsing} conector${t.connectorsUsing === 1 ? '' : 'es'}` : ''}
                  </p>
                </Td>
                <Td align="right">{money(t.prices.kwhCents)}</Td>
                <Td className="text-sm whitespace-nowrap">{dateTime(t.validFrom)}</Td>
                <Td>
                  <TariffStatusBadge status={t.status} />
                </Td>
                <Td className="text-[13px]">
                  <p>
                    Proposta: {t.createdBy?.name ?? 'sistema'} · {dateTime(t.createdAt)}
                  </p>
                  {t.approvedBy && (
                    <p className="text-muted">
                      Aprovada: {t.approvedBy.name ?? '—'} · {dateTime(t.approvedAt)}
                    </p>
                  )}
                  {t.supersededAt && <p className="text-muted">Substituída em {dateTime(t.supersededAt)}</p>}
                  {t.rejectedReason && <p className="text-danger">Recusada: {t.rejectedReason}</p>}
                </Td>
              </tr>
            ))}
        </tbody>
      </Table>
      <p className="border-t border-line px-5 py-3 text-xs text-muted">
        Tarifa aprovada não muda: a correção é uma tarifa nova. Veja também a{' '}
        <Link href="/auditoria" className="text-info hover:underline">
          auditoria
        </Link>
        .
      </p>
    </Card>
  );
}
