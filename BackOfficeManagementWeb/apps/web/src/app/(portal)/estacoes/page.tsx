'use client';

/**
 * Estações, só para consulta: o atendimento acha o cliente dono e a situação de cada estação.
 * Cadastro, carregadores, tarifas e comandos ficam com o cliente, no portal Gestão.
 */
import { connectorStatusLabel, connectorStatusOrder, type Connector, type ConnectorStatus, type StationMapItem } from '@plugga/core';
import { useQuery } from '@tanstack/react-query';
import { List, Map as MapIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { PrivateBadge, QueryView } from '@/components/domain';
import type { MapPoint } from '@/components/station-map';
import { Badge, Card, EmptyState, PageHeader, Skeleton, Table, Tabs, Td, Th } from '@/components/ui';
import { api } from '@/lib/api';

/** Cor de cada estado do conector na barra (a mesma do portal Gestão). */
const STATUS_MARK: Record<ConnectorStatus, string> = {
  charging: '#8FB3FF',
  suspended_ev: '#F2B544',
  suspended_evse: '#E8C47A',
  finishing: '#D9A54A',
  preparing: '#5FD3E6',
  available: '#C6F432',
  reserved: '#B79CFF',
  faulted: '#FF7A6B',
  unavailable: '#6B6B66',
};

const StationMap = dynamic(() => import('@/components/station-map'), { ssr: false, loading: () => <Skeleton className="h-[420px] rounded-xl" /> });

/** Carregadores da estação e quantos estão offline, a partir dos conectores do monitor. */
interface ChargerCount {
  total: number;
  offline: number;
  charging: number;
}

function chargerCounts(connectors: Connector[] | undefined): Map<string, ChargerCount> {
  const byStation = new Map<string, { chargers: Map<string, boolean>; charging: number }>();
  for (const c of connectors ?? []) {
    const s = byStation.get(c.stationId) ?? { chargers: new Map<string, boolean>(), charging: 0 };
    s.chargers.set(c.chargerId, c.charger?.online ?? false);
    if (c.status === 'charging') s.charging += 1;
    byStation.set(c.stationId, s);
  }
  return new Map(
    [...byStation].map(([id, s]) => [id, { total: s.chargers.size, offline: [...s.chargers.values()].filter((on) => !on).length, charging: s.charging }]),
  );
}

const countOf = (s: StationMapItem, k: keyof StationMapItem['connectorsByStatus']) => s.connectorsByStatus[k] ?? 0;
const totalOf = (s: StationMapItem) => connectorStatusOrder.reduce((acc, k) => acc + countOf(s, k), 0);

/** Verde: funcionando. Âmbar: conector indisponível. Vermelho: offline, falha ou alerta crítico. Cinza: sem carregador. */
function health(s: StationMapItem, ch: ChargerCount | undefined): MapPoint['tone'] {
  if (totalOf(s) === 0) return 'off';
  if ((ch?.offline ?? 0) > 0 || countOf(s, 'faulted') > 0 || s.criticalAlerts > 0) return 'danger';
  if (countOf(s, 'unavailable') > 0) return 'warn';
  return 'ok';
}

export default function StationsPage() {
  const router = useRouter();
  const [view, setView] = useState<'list' | 'map'>('list');
  const map = useQuery({ queryKey: ['map'], queryFn: api.stations.map, refetchInterval: 20_000 });
  const monitor = useQuery({ queryKey: ['monitor', 'all'], queryFn: () => api.monitor(), refetchInterval: 20_000 });
  const counts = chargerCounts(monitor.data?.connectors);

  return (
    <>
      <PageHeader title="Estações" description="Todas as estações da rede, com o cliente dono. Só consulta: o cadastro é feito pelo cliente no portal Gestão." />
      <div className="mb-4 flex">
        <Tabs
          value={view}
          onChange={setView}
          items={[
            {
              value: 'list',
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <List className="size-3.5" /> Lista
                </span>
              ),
            },
            {
              value: 'map',
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <MapIcon className="size-3.5" /> Mapa
                </span>
              ),
            },
          ]}
        />
      </div>
      <QueryView query={map}>
        {({ data }) =>
          data.length === 0 ? (
            <Card>
              <EmptyState title="Nenhuma estação cadastrada" text="As estações aparecem aqui quando um cliente as cadastra no portal Gestão." />
            </Card>
          ) : view === 'map' ? (
            <Card className="p-3">
              <StationMap
                height={520}
                onSelect={(id) => router.push(`/estacoes/${id}`)}
                points={data.map((s) => {
                  const ch = counts.get(s.id);
                  const available = countOf(s, 'available');
                  return {
                    id: s.id,
                    name: s.name,
                    lat: s.location.lat,
                    lng: s.location.lng,
                    tone: health(s, ch),
                    detail: `${ch?.charging ?? 0} carregando · ${available} livre${available === 1 ? '' : 's'}${ch?.offline ? ` · ${ch.offline} offline` : ''}`,
                  };
                })}
              />
              <p className="px-1 pt-2 text-xs text-muted">
                Verde: tudo funcionando. Âmbar: conector indisponível. Vermelho: carregador offline, conector com falha ou alerta crítico. Cinza: sem carregador.
              </p>
            </Card>
          ) : (
            <Card>
              <Table>
                <thead>
                  <tr>
                    <Th>Estação</Th>
                    <Th>Cliente</Th>
                    <Th>Conectores</Th>
                    <Th align="right">Carregando</Th>
                    <Th align="right">Carregadores</Th>
                    <Th>Situação</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((s) => {
                    const total = totalOf(s);
                    const ch = counts.get(s.id);
                    const tone = health(s, ch);
                    const available = countOf(s, 'available');
                    const parts = connectorStatusOrder.filter((k) => countOf(s, k) > 0);
                    return (
                      <tr key={s.id} className="hover:bg-paper/60">
                        <Td>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <Link href={`/estacoes/${s.id}`} className="font-medium text-ink hover:underline">
                              {s.name}
                            </Link>
                            <PrivateBadge station={s} />
                          </div>
                          <p className="text-xs text-muted">{s.address}</p>
                        </Td>
                        <Td className="text-[13px]">{s.clientName ?? <span className="text-muted">—</span>}</Td>
                        <Td>
                          {total === 0 ? (
                            <span className="text-xs text-muted">Sem carregador</span>
                          ) : (
                            <>
                              <div className="flex w-40 gap-[2px] overflow-hidden rounded-full" title={parts.map((k) => `${connectorStatusLabel[k]}: ${countOf(s, k)}`).join(', ')}>
                                {parts.map((k) => (
                                  <span key={k} className="h-2" style={{ width: `${(countOf(s, k) / total) * 100}%`, background: STATUS_MARK[k] }} />
                                ))}
                              </div>
                              <p className="mt-1 text-xs text-muted">
                                {available} livre{available === 1 ? '' : 's'} de {total}
                              </p>
                            </>
                          )}
                        </Td>
                        <Td align="right">{monitor.data ? (ch?.charging ?? 0) : '…'}</Td>
                        <Td align="right">
                          {monitor.data ? (
                            <>
                              {ch?.total ?? 0}
                              {(ch?.offline ?? 0) > 0 && <span className="ml-1 text-danger">({ch?.offline} offline)</span>}
                            </>
                          ) : (
                            '…'
                          )}
                        </Td>
                        <Td>
                          {!monitor.data && tone !== 'off' ? (
                            <span className="text-xs text-muted">…</span>
                          ) : tone === 'off' ? (
                            <Badge>Sem carregador</Badge>
                          ) : tone === 'danger' ? (
                            <Badge tone="danger" dot>
                              Atenção{s.criticalAlerts > 0 ? ` · ${s.criticalAlerts} alerta${s.criticalAlerts === 1 ? '' : 's'} crítico${s.criticalAlerts === 1 ? '' : 's'}` : ''}
                            </Badge>
                          ) : tone === 'warn' ? (
                            <Badge tone="warning" dot>
                              Conector indisponível
                            </Badge>
                          ) : (
                            <Badge tone="success" dot>
                              Operando
                            </Badge>
                          )}
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </Card>
          )
        }
      </QueryView>
    </>
  );
}
