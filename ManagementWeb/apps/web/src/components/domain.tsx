'use client';

/** Peças de domínio reaproveitadas pelas telas: status, SLA, estados de consulta e aviso de função sem API. */
import {
  alertKindLabel,
  alertSeverityLabel,
  alertSeverityTone,
  clientStatusLabel,
  clientStatusTone,
  commandStatusLabel,
  commandStatusTone,
  connectorStatusLabel,
  connectorStatusTone,
  driverStatusLabel,
  driverStatusTone,
  membershipStatusLabel,
  membershipStatusTone,
  messageFor,
  reconciliationStatusLabel,
  reconciliationStatusTone,
  relative,
  sessionStateLabel,
  sessionStateTone,
  tariffStatusLabel,
  tariffStatusTone,
  clientTicketStatusLabel,
  ticketStatusTone,
  UNAVAILABLE_IN_API,
  type AlertKind,
  type AlertSeverity,
  type Client,
  type ClientStatus,
  type CommandStatus,
  type ConnectorStatus,
  type DriverStatus,
  type MembershipStatus,
  type Page,
  type ReconciliationStatus,
  type SessionState,
  type StationAccess,
  type TariffStatus,
  type Ticket,
  type TicketStatus,
} from '@plugga/core';
import type { UseQueryResult } from '@tanstack/react-query';
import { useQuery } from '@tanstack/react-query';
import { CloudOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge, Banner, ErrorState, Loading } from './ui';
import { api } from '@/lib/api';

export const ConnectorBadge = ({ status }: { status: ConnectorStatus }) => (
  <Badge tone={connectorStatusTone[status]} dot>
    {connectorStatusLabel[status]}
  </Badge>
);
export const SessionStateBadge = ({ state }: { state: SessionState }) => <Badge tone={sessionStateTone[state]}>{sessionStateLabel[state]}</Badge>;
export const TariffStatusBadge = ({ status }: { status: TariffStatus }) => <Badge tone={tariffStatusTone[status]}>{tariffStatusLabel[status]}</Badge>;
export const TicketStatusBadge = ({ status }: { status: TicketStatus }) => <Badge tone={ticketStatusTone[status]}>{clientTicketStatusLabel[status]}</Badge>;
export const DriverStatusBadge = ({ status }: { status: DriverStatus }) => <Badge tone={driverStatusTone[status]}>{driverStatusLabel[status]}</Badge>;
export const ClientStatusBadge = ({ status }: { status: ClientStatus }) => <Badge tone={clientStatusTone[status]}>{clientStatusLabel[status]}</Badge>;
export const MembershipStatusBadge = ({ status }: { status: MembershipStatus }) => <Badge tone={membershipStatusTone[status]}>{membershipStatusLabel[status]}</Badge>;
export const ReconciliationStatusBadge = ({ status }: { status: ReconciliationStatus }) => (
  <Badge tone={reconciliationStatusTone[status]}>{reconciliationStatusLabel[status]}</Badge>
);
export const CommandStatusBadge = ({ status }: { status: CommandStatus }) => <Badge tone={commandStatusTone[status]}>{commandStatusLabel[status]}</Badge>;
export const SeverityBadge = ({ severity }: { severity: AlertSeverity }) => (
  <Badge tone={alertSeverityTone[severity]} dot>
    {alertSeverityLabel[severity]}
  </Badge>
);
export const AlertKindText = ({ kind }: { kind: AlertKind }) => <>{alertKindLabel[kind]}</>;

/** SLA do chamado: estourado, vencendo na próxima hora ou no prazo. */
export function SlaBadge({ ticket, now }: { ticket: Pick<Ticket, 'slaDueAt' | 'slaBreached' | 'status'>; now: number }) {
  if (ticket.status === 'closed') return <Badge tone="neutral">Fechado</Badge>;
  const left = new Date(ticket.slaDueAt).getTime() - now;
  if (ticket.slaBreached || left < 0) return <Badge tone="danger" dot>Estourado {relative(ticket.slaDueAt, now)}</Badge>;
  if (left < 3_600_000) return <Badge tone="warning" dot>Vence {relative(ticket.slaDueAt, now)}</Badge>;
  return <Badge tone="neutral">Vence {relative(ticket.slaDueAt, now)}</Badge>;
}

/** Mostra carregando, erro com "tentar de novo" ou o conteúdo. */
export function QueryView<T>({ query, children, loading }: { query: UseQueryResult<T>; children: (data: T) => ReactNode; loading?: ReactNode }) {
  if (query.isPending) return <>{loading ?? <Loading />}</>;
  if (query.isError) return <ErrorState message={messageFor(query.error)} onRetry={() => void query.refetch()} />;
  return <>{children(query.data)}</>;
}

/** Estações que o usuário enxerga (a API já filtra pelo escopo). */
export function useStations(enabled = true) {
  return useQuery({ queryKey: ['stations'], queryFn: api.stations.list, staleTime: 30_000, select: (p) => p.data, enabled });
}

/** Todos os clientes RecarPlug que o usuário enxerga, para listas de escolha. */
export function useClientOptions(enabled = true) {
  return useQuery({
    queryKey: ['clients', 'options'],
    queryFn: async () => {
      const all: Client[] = [];
      let cursor: string | null = null;
      do {
        const page: Page<Client> = await api.clients.list({ limit: 100, cursor });
        all.push(...page.data);
        cursor = page.meta.cursor;
      } while (cursor);
      return all;
    },
    staleTime: 30_000,
    enabled,
  });
}

/** Estação de condomínio: no mapa do app, só morador aprovado a vê. */
export const PrivateBadge = ({ station }: { station: { access: StationAccess; clientName?: string | null } }) => {
  if (station.access !== 'private') return null;
  const name = station.clientName;
  return <Badge tone="accent">{!name ? 'Condomínio' : /^condom[ií]nio/i.test(name) ? name : `Condomínio · ${name}`}</Badge>;
};

/** Selo para controles que existem na tela mas ainda não na API. */
export function UnavailableTag({ className }: { className?: string }) {
  return (
    <Badge tone="neutral" className={className}>
      <CloudOff className="size-3" aria-hidden /> {UNAVAILABLE_IN_API}
    </Badge>
  );
}

/** Aviso de função que a tela mostra desabilitada porque a API ainda não oferece. */
export function UnavailableBanner({ title, children }: { title?: ReactNode; children?: ReactNode }) {
  return (
    <Banner tone="neutral" icon={<CloudOff className="size-4" />} title={title ?? UNAVAILABLE_IN_API}>
      {children}
    </Banner>
  );
}
