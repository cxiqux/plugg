'use client';

/**
 * Monitor › Ao vivo. Conectores, sessões em andamento e incidentes de /v1/manage/monitor; os totais
 * do dia vêm de /v1/operator/stations/{id}/live (uma estação) ou do /overview (todas). A estação
 * troca no topo, no mesmo lugar. Atualiza a cada 5 segundos.
 */
import { int, kw, kwh, money, pct, relative, standardLabel, duration, type CommandName, type Connector, type Incident, type Session } from '@plugga/core';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, LockOpen, Power, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { CommandDialog, type CommandTarget } from '@/components/command-dialog';
import { ConnectorBadge, QueryView, SeverityBadge } from '@/components/domain';
import { Badge, Banner, Button, Card, EmptyState, Meter, PageHeader, Select, Skeleton, Stat, cn } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useNow } from '@/lib/hooks';

const ALL = 'todas';

export default function MonitorPage() {
  const router = useRouter();
  const params = useSearchParams();
  const can = useCan();
  const overview = useQuery({ queryKey: ['overview'], queryFn: api.overview, refetchInterval: 15_000 });
  const stations = (overview.data?.stations ?? []).filter((s) => s.connectors.total > 0);
  const chosen = params.get('estacao');
  const stationId = chosen === ALL ? ALL : stations.some((s) => s.id === chosen) ? chosen! : stations[0]?.id;
  const one = stationId && stationId !== ALL ? stationId : undefined;

  const monitor = useQuery({
    queryKey: ['monitor', stationId],
    queryFn: () => api.monitor(one ? { stationId: one } : {}),
    enabled: !!stationId,
    refetchInterval: 5_000,
  });
  const live = useQuery({ queryKey: ['live', one], queryFn: () => api.stations.live(one!), enabled: !!one, refetchInterval: 15_000 });
  const day = one ? live.data?.day : overview.data?.day;
  const names = new Map((overview.data?.stations ?? []).map((s) => [s.id, s.name]));

  return (
    <>
      <PageHeader
        title="Monitor ao vivo"
        description="Conectores, sessões em andamento e incidentes. Atualiza a cada 5 segundos."
        actions={
          <Select aria-label="Estação" className="w-72 max-w-full" value={stationId ?? ''} onChange={(e) => router.replace(`/monitor?estacao=${e.target.value}`)} disabled={!stations.length}>
            {stations.length > 1 && <option value={ALL}>Todas as estações</option>}
            {stations.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.online === 'none' ? ' · offline' : s.online === 'partial' ? ' · parte offline' : s.connectors.down ? ' · conector fora' : ''}
              </option>
            ))}
          </Select>
        }
      />
      {overview.isSuccess && !stationId ? (
        <Card>
          <EmptyState title="Nenhuma estação com carregador no seu escopo" text="Cadastre um carregador na estação para acompanhar aqui." />
        </Card>
      ) : (
        <QueryView query={monitor} loading={<Skeleton className="h-96" />}>
          {(m) => (
            <div className="flex flex-col gap-6">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Sessões hoje" value={day ? int(day.sessions) : '—'} />
                <Stat label="Energia hoje" value={day ? kwh(day.energyWh) : '—'} />
                {can('dashboard.read') ? <Stat label="Faturamento hoje" value={day ? money(day.amountCents) : '—'} /> : <Stat label="Incidentes abertos" value={int(m.incidents.length)} />}
                <Stat label="Carregando agora" value={int(m.activeSessions.length)} hint={`${m.connectors.filter((c) => c.status === 'available' && c.charger?.online !== false).length} conector(es) livre(s)`} />
              </div>

              {m.incidents.length > 0 && (
                <div className="flex flex-col gap-2">
                  {m.incidents.map((a) => (
                    <IncidentBanner key={a.id} incident={a} station={stationId === ALL ? names.get(a.stationId) : undefined} />
                  ))}
                </div>
              )}

              {m.connectors.length === 0 ? (
                <Card>
                  <EmptyState title="Nenhum conector nesta estação" />
                </Card>
              ) : (
                groupByStation(m.connectors).map(([sid, list]) => (
                  <section key={sid} className="flex flex-col gap-3">
                    {stationId === ALL && (
                      <h2 className="font-display text-base font-semibold">
                        <Link href={`/monitor?estacao=${sid}`} className="hover:underline">
                          {names.get(sid) ?? 'Estação'}
                        </Link>
                      </h2>
                    )}
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
                      {list.map((c) => (
                        <ConnectorCard key={c.id} connector={c} session={m.activeSessions.find((s) => s.connectorId === c.id)} />
                      ))}
                    </div>
                  </section>
                ))
              )}
            </div>
          )}
        </QueryView>
      )}
    </>
  );
}

function groupByStation(list: Connector[]): [string, Connector[]][] {
  const out = new Map<string, Connector[]>();
  for (const c of list) out.set(c.stationId, [...(out.get(c.stationId) ?? []), c]);
  return [...out.entries()];
}

function IncidentBanner({ incident: a, station }: { incident: Incident; station?: string }) {
  const can = useCan();
  const now = useNow(30_000);
  return (
    <Banner
      tone={a.severity === 'critical' ? 'danger' : a.severity === 'high' ? 'warning' : 'info'}
      icon={<SeverityBadge severity={a.severity} />}
      title={station ? `${a.title} · ${station}` : a.title}
      action={
        can('alerts.read') && (
          <Link href="/alertas" className="text-[13px] font-medium underline-offset-2 hover:underline">
            {a.status === 'assumed' ? 'Assumido · ver' : 'Assumir'}
          </Link>
        )
      }
    >
      Aberto {relative(a.createdAt, now)}
      {a.status === 'assumed' ? ' · já tem responsável' : ' · sem responsável'}
      {a.conditionCleared ? ' · a condição normalizou, falta alguém resolver' : ''}
    </Banner>
  );
}

function ConnectorCard({ connector: c, session: s }: { connector: Connector; session?: Session }) {
  const can = useCan();
  const now = useNow(30_000);
  const [cmd, setCmd] = useState<CommandName | null>(null);
  const canCommand = can('commands.send', c.stationId);
  const offline = c.charger?.online === false;
  const who = s ? (s.driver?.name ? `${s.driver.name} · ${s.nickname}` : s.nickname) : undefined;
  const target: CommandTarget = {
    chargerId: c.chargerId,
    chargerOcppId: c.charger?.ocppId ?? 'carregador',
    connectorId: c.id,
    ocppConnectorId: c.ocppConnectorId,
    sessionId: s?.sessionId,
    context: who,
  };
  const ended = !!s?.chargingEndedAt;

  return (
    <Card className={cn('flex flex-col', offline && 'border-danger/40')}>
      <div className="flex items-start justify-between gap-3 px-5 pt-4">
        <div className="min-w-0">
          <p className="font-display font-semibold">
            {c.publicCode} · {standardLabel[c.standard]}
          </p>
          <p className="text-xs text-muted">
            {c.charger?.ocppId ?? 'Carregador'} · conector {c.ocppConnectorId} · {c.current.toUpperCase()} · {kw(c.powerW)}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <ConnectorBadge status={c.status} />
          {offline && (
            <Badge tone="danger">
              <WifiOff className="size-3" /> Carregador offline
            </Badge>
          )}
        </div>
      </div>

      <div className="flex-1 px-5 py-4">
        {s ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <Link href={`/sessoes/${s.sessionId}`} className="truncate text-sm font-medium hover:underline">
                {who}
              </Link>
              <span className="tnum font-display text-lg font-bold">{money(s.amountCents)}</span>
            </div>
            <div>
              <div className="mb-1 flex justify-between text-xs text-muted">
                <span>
                  Bateria {pct(s.socStartPct)} → {s.socNowPct === null ? 'sem leitura' : pct(s.socNowPct)}
                </span>
                <span>{kwh(s.energyWh)}</span>
              </div>
              <Meter value={s.socNowPct ?? 0} tone={ended ? 'warning' : 'info'} />
            </div>
            <dl className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <dt className="text-muted">Carga</dt>
                <dd className="tnum font-medium">{duration(s.chargeDurationSec)}</dd>
              </div>
              <div>
                <dt className="text-muted">Parado</dt>
                <dd className={cn('tnum font-medium', s.idleCents > 0 && 'text-warning')}>{ended ? duration(s.idleDurationSec) : '—'}</dd>
              </div>
              <div>
                <dt className="text-muted">{ended ? 'Ociosidade' : 'Potência'}</dt>
                <dd className="tnum font-medium">{ended ? money(s.idleCents) : kw(s.powerW)}</dd>
              </div>
            </dl>
          </div>
        ) : (
          <p className="text-sm text-muted">
            {offline
              ? 'O carregador está desconectado do servidor OCPP.'
              : c.status === 'available'
                ? 'Livre para recarga.'
                : c.status === 'faulted'
                  ? 'Conector em falha. Tente reiniciar o carregador.'
                  : c.status === 'unavailable'
                    ? 'Fora do mapa do motorista.'
                    : 'Sem sessão no momento.'}{' '}
            {c.statusUpdatedAt && <span className="text-faint">Desde {relative(c.statusUpdatedAt, now)}.</span>}
          </p>
        )}
      </div>

      {(canCommand || s) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
          {canCommand && (
            <>
              {s && (
                <Button size="sm" variant="danger-soft" icon={<Power className="size-3.5" />} onClick={() => setCmd('stop')}>
                  Encerrar sessão
                </Button>
              )}
              <Button size="sm" icon={<LockOpen className="size-3.5" />} onClick={() => setCmd('unlock')}>
                Destravar
              </Button>
              {/* Como no app: conector em falha não volta com Disponibilizar (a estação recusa). */}
              {c.status === 'unavailable' ? (
                <Button size="sm" onClick={() => setCmd('available')}>
                  Disponibilizar
                </Button>
              ) : (
                <Button size="sm" onClick={() => setCmd('unavailable')}>
                  Indisponibilizar
                </Button>
              )}
            </>
          )}
          {s && (
            <Link href={`/sessoes/${s.sessionId}`} className="ml-auto inline-flex items-center gap-1 text-[13px] font-medium text-brand hover:underline">
              Sessão <ArrowUpRight className="size-3.5" />
            </Link>
          )}
        </div>
      )}
      {cmd && <CommandDialog open command={cmd} target={target} onOpenChange={(v) => !v && setCmd(null)} />}
    </Card>
  );
}
