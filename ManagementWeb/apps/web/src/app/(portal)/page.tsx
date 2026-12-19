'use client';

/**
 * Painel › Visão geral. O dia e o agora vêm de /v1/operator/overview (a mesma visão da tela inicial
 * do app de gestão); o período de 7 e 30 dias vem de /v1/manage/dashboard. Quem não tem
 * `dashboard.read` (atendimento e técnico) vê só a parte operacional, sem valores.
 */
import { addDays, duration, int, kwh, money, relative, spDate, type NetworkOverview, type Tone } from '@plugga/core';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { AreaChart, RankBars } from '@/components/charts';
import { QueryView, SeverityBadge } from '@/components/domain';
import { Badge, Card, CardBody, CardHeader, EmptyState, PageHeader, Skeleton, Stat, Table, Tabs, Td, Th } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';
import { useNow } from '@/lib/hooks';

type Period = 'today' | '7d' | '30d';

const ONLINE: Record<NetworkOverview['stations'][number]['online'], { tone: Tone; label: string }> = {
  all: { tone: 'success', label: 'Online' },
  partial: { tone: 'warning', label: 'Parte offline' },
  none: { tone: 'danger', label: 'Offline' },
};

export default function OverviewPage() {
  const me = useMe();
  const can = useCan();
  const showMoney = can('dashboard.read');
  const overview = useQuery({ queryKey: ['overview'], queryFn: api.overview, refetchInterval: 15_000 });

  return (
    <>
      <PageHeader title="Visão geral" description="O dia e o agora das estações que você enxerga. Atualiza sozinha a cada 15 segundos." />
      <QueryView query={overview} loading={<OverviewSkeleton />}>
        {(o) => (
          <div className="flex flex-col gap-6">
            <Today o={o} owner={me.client?.name ?? me.network.name} ofClient={!!me.client} showMoney={showMoney} />
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.3fr]">
              <ConnectorsNow o={o} />
              <OpenAlerts o={o} />
            </div>
            <StationsNow o={o} showMoney={showMoney} />
            {showMoney && <PeriodSection />}
          </div>
        )}
      </QueryView>
    </>
  );
}

/** O bloco do protótipo: receita do dia em destaque, três números e a curva por hora. */
function Today({ o, owner, ofClient, showMoney }: { o: NetworkOverview; owner: string | null; ofClient: boolean; showMoney: boolean }) {
  const n = o.stations.length;
  const hours = o.hourly.values.map((v, i) => {
    const h = o.hourly.startHour + i;
    return { key: String(h), label: `${h}h`, value: v };
  });
  return (
    <Card>
      <CardBody className="flex flex-col gap-5 py-5">
        <div>
          {owner && <p className="text-xs font-medium tracking-wider text-brand uppercase">{owner}</p>}
          {showMoney ? (
            <>
              <p className="tnum mt-1 font-display text-4xl font-extrabold tracking-tight">{money(o.day.amountCents)}</p>
              <p className="mt-1 text-sm text-muted">
                Receita de hoje · {n} estaç{n === 1 ? 'ão' : 'ões'} · {ofClient ? 'antes da comissão e das taxas' : 'antes dos 5% da plataforma'}
              </p>
            </>
          ) : (
            <>
              <p className="tnum mt-1 font-display text-4xl font-extrabold tracking-tight">{int(o.day.sessions)} sessões</p>
              <p className="mt-1 text-sm text-muted">
                Hoje · {n} estaç{n === 1 ? 'ão' : 'ões'}
              </p>
            </>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {showMoney && <Stat label="Sessões" value={int(o.day.sessions)} hint="Iniciadas hoje, sem as que falharam" />}
          <Stat label="Energia" value={kwh(o.day.energyWh)} hint="Entregue nas sessões de hoje" />
          <Stat label="Carregando agora" value={int(o.connectors.charging)} hint={`${int(o.connectors.available)} livres de ${int(o.connectors.total)} conectores`} />
          {!showMoney && <Stat label="Fora de uso" value={int(o.connectors.down)} tone={o.connectors.down ? 'danger' : undefined} hint="Falha, indisponível ou offline" />}
        </div>
        {showMoney && (
          <div>
            <p className="mb-2 text-[13px] text-muted">Faturamento por hora de início da sessão</p>
            {hours.some((h) => h.value > 0) ? (
              <AreaChart data={hours} format={(v) => money(v)} caption="Faturamento por hora de hoje" />
            ) : (
              <p className="rounded-md border border-dashed border-line px-4 py-8 text-center text-sm text-muted">Nenhuma recarga faturada hoje ainda. A curva aparece com a primeira sessão do dia.</p>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function ConnectorsNow({ o }: { o: NetworkOverview }) {
  const c = o.connectors;
  const parts = [
    { key: 'charging', label: 'Carregando', value: c.charging, color: 'var(--info)' },
    { key: 'available', label: 'Livres', value: c.available, color: 'var(--brand)' },
    { key: 'down', label: 'Fora de uso', value: c.down, color: 'var(--danger)' },
  ];
  const other = Math.max(0, c.total - c.charging - c.available - c.down);
  return (
    <Card>
      <CardHeader title="Conectores agora" description="Fora de uso: em falha, indisponível ou com o carregador offline." actions={<Link href="/monitor" className="text-[13px] font-medium text-brand hover:underline">Monitor</Link>} />
      <CardBody>
        {c.total === 0 ? (
          <p className="text-sm text-muted">Nenhum conector cadastrado.</p>
        ) : (
          <>
            <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label}: ${p.value}`).join(', ')}>
              {parts
                .filter((p) => p.value > 0)
                .map((p) => (
                  <div key={p.key} className="h-full" style={{ width: `${(p.value / c.total) * 100}%`, background: p.color }} />
                ))}
              {other > 0 && <div className="h-full bg-line-strong" style={{ width: `${(other / c.total) * 100}%` }} />}
            </div>
            <ul className="mt-4 grid grid-cols-3 gap-3">
              {parts.map((p) => (
                <li key={p.key}>
                  <p className="flex items-center gap-1.5 text-[13px] text-muted">
                    <span className="size-2.5 rounded-sm" style={{ background: p.color }} aria-hidden />
                    {p.label}
                  </p>
                  <p className="tnum font-display text-2xl font-bold">{p.value}</p>
                </li>
              ))}
            </ul>
            {other > 0 && <p className="mt-3 text-xs text-muted">{other} reservado{other === 1 ? '' : 's'}.</p>}
          </>
        )}
      </CardBody>
    </Card>
  );
}

/** Alertas abertos: a lista para quem lê alertas; para o financeiro, só a contagem. */
function OpenAlerts({ o }: { o: NetworkOverview }) {
  const can = useCan();
  const now = useNow(30_000);
  const readable = can('alerts.read');
  const alerts = useQuery({ queryKey: ['alerts', 'active'], queryFn: () => api.alerts.list({ status: 'active' }), refetchInterval: 15_000, enabled: readable });
  const desc = `${o.alerts.open} abert${o.alerts.open === 1 ? 'o' : 'os'}${o.alerts.criticalUnowned ? ` · ${o.alerts.criticalUnowned} crítico${o.alerts.criticalUnowned === 1 ? '' : 's'} sem responsável` : ''}`;
  return (
    <Card>
      <CardHeader title="Alertas abertos" description={desc} actions={readable && <Link href="/alertas" className="text-[13px] font-medium text-brand hover:underline">Ver todos</Link>} />
      {!readable ? (
        <CardBody>
          <p className="text-sm text-muted">Seu perfil não acompanha alertas. A equipe de operação cuida deles.</p>
        </CardBody>
      ) : (
        <QueryView query={alerts}>
          {(a) =>
            a.data.length === 0 ? (
              <EmptyState title="Nenhum alerta aberto" text="Offline, falha e ocupação longa aparecem aqui." />
            ) : (
              <ul className="divide-y divide-line">
                {a.data.slice(0, 5).map((x) => (
                  <li key={x.id}>
                    <Link href="/alertas" className="flex items-center gap-3 px-5 py-3 hover:bg-ink/5">
                      <SeverityBadge severity={x.severity} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{x.title}</p>
                        <p className="truncate text-xs text-muted">
                          {x.stationName ?? 'Estação'} · {x.owner ? `com ${x.owner.name}` : 'sem responsável'}
                        </p>
                      </div>
                      <span className="text-xs whitespace-nowrap text-muted">{relative(x.createdAt, now)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )
          }
        </QueryView>
      )}
    </Card>
  );
}

function StationsNow({ o, showMoney }: { o: NetworkOverview; showMoney: boolean }) {
  return (
    <Card>
      <CardHeader title="Estações agora" description="Conectores carregando, livres e fora de uso, e o dia de cada estação." />
      {o.stations.length === 0 ? (
        <EmptyState title="Nenhuma estação no seu escopo" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Estação</Th>
              <Th>Carregadores</Th>
              <Th align="right">Carregando</Th>
              <Th align="right">Livres</Th>
              <Th align="right">Fora</Th>
              <Th align="right">Sessões hoje</Th>
              <Th align="right">Energia</Th>
              {showMoney && <Th align="right">Receita</Th>}
              <Th align="right">Alertas</Th>
            </tr>
          </thead>
          <tbody>
            {o.stations.map((s) => {
              const on = s.connectors.total === 0 ? { tone: 'neutral' as Tone, label: 'Sem carregador' } : ONLINE[s.online];
              return (
                <tr key={s.id} className="hover:bg-ink/[0.03]">
                  <Td>
                    <Link href={`/estacoes/${s.id}`} className="font-medium hover:underline">
                      {s.name}
                    </Link>
                  </Td>
                  <Td>
                    <Badge tone={on.tone} dot>
                      {on.label}
                    </Badge>
                  </Td>
                  <Td align="right">{s.connectors.charging}</Td>
                  <Td align="right">{s.connectors.available}</Td>
                  <Td align="right" className={s.connectors.down ? 'text-danger' : undefined}>
                    {s.connectors.down}
                  </Td>
                  <Td align="right">{int(s.day.sessions)}</Td>
                  <Td align="right">{kwh(s.day.energyWh)}</Td>
                  {showMoney && <Td align="right">{money(s.day.amountCents)}</Td>}
                  <Td align="right">
                    {s.criticalUnowned ? (
                      <Badge tone="danger">{s.openAlerts}</Badge>
                    ) : s.openAlerts ? (
                      <Badge tone="warning">{s.openAlerts}</Badge>
                    ) : (
                      <span className="text-muted">0</span>
                    )}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

/** Período (dias de São Paulo): números do /dashboard e o ranking das estações por receita. */
function PeriodSection() {
  const [period, setPeriod] = useState<Period>('7d');
  const today = spDate();
  const from = period === 'today' ? today : addDays(today, period === '7d' ? -6 : -29);
  const dash = useQuery({ queryKey: ['dashboard', from, today], queryFn: () => api.dashboard({ from, to: today }), refetchInterval: 60_000 });

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-display text-lg font-bold">Período</h2>
          <p className="text-sm text-muted">Sessões iniciadas no período, em dias de São Paulo.</p>
        </div>
        <Tabs
          value={period}
          onChange={setPeriod}
          items={[
            { value: 'today', label: 'Hoje' },
            { value: '7d', label: '7 dias' },
            { value: '30d', label: '30 dias' },
          ]}
        />
      </div>
      <QueryView query={dash} loading={<Skeleton className="h-64" />}>
        {(d) => (
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Receita" value={money(d.revenueCents)} hint={d.idleRevenueCents ? `${money(d.idleRevenueCents)} de ociosidade` : 'Sem ociosidade cobrada'} />
              <Stat label="Sessões" value={int(d.sessions)} hint={d.failedSessions ? `${int(d.failedSessions)} falharam` : 'Nenhuma falhou'} tone={d.failedSessions ? 'warning' : undefined} />
              <Stat label="Energia" value={kwh(d.energyWh)} />
              <Stat label="Ticket médio" value={d.averageTicketCents ? money(d.averageTicketCents) : '—'} hint="Das sessões concluídas" />
            </div>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.4fr]">
              <Card>
                <CardHeader title="Médias das sessões concluídas" />
                <CardBody className="grid grid-cols-1 gap-3">
                  <Avg label="Tempo de carga" value={d.averageChargeSec ? duration(d.averageChargeSec) : '—'} />
                  <Avg label="Tempo parado depois da carga" value={d.averageIdleSec ? duration(d.averageIdleSec) : '—'} />
                  <Avg label="Bateria ganha" value={d.averageSocGainPct ? `${d.averageSocGainPct} p.p.` : '—'} />
                </CardBody>
              </Card>
              <Card>
                <CardHeader title="Receita por estação" description={d.period.from === d.period.to ? 'Hoje.' : `De ${d.period.from.split('-').reverse().join('/')} a ${d.period.to.split('-').reverse().join('/')}.`} />
                <CardBody>
                  <RankBars
                    empty="Nenhuma estação no seu escopo."
                    format={(v) => money(v)}
                    data={d.stations.map((s) => ({ key: s.id, label: s.name, value: s.revenueCents, hint: `${int(s.sessions)} sess${s.sessions === 1 ? 'ão' : 'ões'} · ${kwh(s.energyWh)}` }))}
                  />
                </CardBody>
              </Card>
            </div>
          </div>
        )}
      </QueryView>
    </section>
  );
}

function Avg({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line pb-3 last:border-0 last:pb-0">
      <span className="text-sm text-muted">{label}</span>
      <span className="tnum font-display text-lg font-bold">{value}</span>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-80" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.3fr]">
        <Skeleton className="h-48" />
        <Skeleton className="h-48" />
      </div>
    </div>
  );
}
