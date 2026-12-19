/**
 * Contrato da ManagementAPI usado pelo app de gestão (M2), em camelCase como a API devolve.
 * Cópia do trecho que o app usa de `Gestao/packages/core/src/types.ts` (mesmos nomes), mais
 * `OperatorStation`, que lá ainda não existe. A fonte da verdade é o código da API
 * (`ManagementAPI/src/modules/*\/routes.ts`).
 *
 * Dinheiro em centavos inteiros, energia em Wh, potência em W, durações em segundos e
 * instantes em ISO 8601 UTC (a tela mostra America/Sao_Paulo).
 */

export type Uuid = string;
export type IsoDateTime = string;

/** Lista: `meta.cursor` nulo = última página. */
export interface Page<T> {
  data: T[];
  meta: { cursor: string | null };
}

/** Referência curta a um operador (responsável, autor). */
export interface Ref {
  id: Uuid;
  name: string | null;
}

// ───────────────────────── Acesso ─────────────────────────

export type Role = 'owner' | 'admin' | 'manager' | 'finance' | 'support' | 'tech';

export type Permission =
  | 'live.read'
  | 'sessions.read'
  | 'alerts.read'
  | 'alerts.manage'
  | 'commands.send'
  | 'monitor.read'
  | 'ocpp_logs.read'
  | 'refunds.create'
  | 'refunds.approve'
  | 'network.manage'
  | 'tariffs.draft'
  | 'tariffs.approve'
  | 'users.manage'
  | 'branding.manage'
  | 'finance.read'
  | 'finance.manage'
  | 'drivers.read'
  | 'drivers.block'
  | 'drivers.document'
  | 'tickets.read'
  | 'tickets.manage'
  | 'dashboard.read'
  | 'reports.export'
  | 'clients.read'
  | 'clients.manage'
  | 'residents.manage';

export interface OperatorSummary {
  id: Uuid;
  fullName: string;
  email: string;
  role: Role;
  /** Dono, admin, financeiro e atendimento veem a rede inteira. */
  networkWide: boolean;
  /** Estações do gerente e do operador; vazio para quem vê a rede inteira. */
  stationScope: Uuid[];
}

/** Cliente RecarPlug do usuário (síndico, administradora, dono de eletroposto); null = equipe da rede. */
export interface LinkedClient {
  id: Uuid;
  name: string;
  type: string;
}

/** Resposta de login e refresh. */
export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  /** A sessão cai depois disso sem uso. */
  idleTimeoutSec: number;
  operator: OperatorSummary;
  permissions: Permission[];
  client: LinkedClient | null;
}

/** Login com senha certa e sem autenticador cadastrado. */
export interface Enrollment {
  enrollment: {
    enrollmentToken: string;
    otpauthUrl: string;
    secret: string;
    expiresInSec: number;
  };
}

export type LoginResponse = AuthSession | Enrollment;

export const isEnrollment = (r: LoginResponse): r is Enrollment => 'enrollment' in r;

/** GET /v1/operator/me */
export interface Me extends OperatorSummary {
  /** null = sem teto (dono e admin). */
  refundLimitCents: number | null;
  network: { network: string | null; name: string | null };
  permissions: Permission[];
  idleTimeoutSec: number;
  client: LinkedClient | null;
}

// ───────────────────────── Rede ─────────────────────────

/** `private`: estação de condomínio, no mapa do motorista só para morador aprovado. */
export interface StationAccess {
  access: 'public' | 'private';
  /** Cliente RecarPlug dono da estação. */
  clientName: string | null;
}

/** GET /v1/operator/stations: estações do escopo, para o seletor do topo (RN-M2-08). */
export interface OperatorStation extends StationAccess {
  id: Uuid;
  name: string;
  address: string;
  connectors: { total: number; available: number; busy: number; down: number };
  openAlerts: number;
}

export type ConnectorStandard = 'CCS2' | 'TYPE2' | 'CHADEMO' | 'GBT';
export type CurrentType = 'ac' | 'dc';

/** Status OCPP do conector, como o carregador informa. */
export type ConnectorStatus =
  | 'available'
  | 'preparing'
  | 'charging'
  | 'suspended_ev'
  | 'suspended_evse'
  | 'finishing'
  | 'reserved'
  | 'unavailable'
  | 'faulted';

/** Presença do carregador no servidor OCPP. */
export interface ChargerLink {
  ocppId: string;
  online: boolean;
  lastSeenAt: IsoDateTime | null;
  offlineSince: IsoDateTime | null;
}

export interface Connector {
  id: Uuid;
  stationId: Uuid;
  chargerId: Uuid;
  publicCode: string;
  standard: ConnectorStandard;
  current: CurrentType;
  powerW: number;
  status: ConnectorStatus;
  statusUpdatedAt: IsoDateTime | null;
  ocppConnectorId: number;
  charger?: ChargerLink;
}

// ───────────────────────── Sessões ─────────────────────────

export type SessionState = 'authorizing' | 'charging' | 'stopping' | 'completed' | 'failed';
export type StartChannel = 'qr' | 'code' | 'map' | 'reservation';
export type StopReason = 'user' | 'unplug' | 'balance_zero' | 'charger_fault' | 'timeout' | 'operator';
export type PayMethod = 'wallet' | 'card';

/** Visão de sessão da gestão. O app mostra só o apelido (RN-M2-05), nunca `driver`. */
export interface Session {
  sessionId: Uuid;
  /** "#ABC123 · BYD Dolphin" */
  nickname: string;
  state: SessionState;
  stationId: Uuid;
  stationName: string;
  connectorId: Uuid;
  connectorCode: string;
  connectorStandard: ConnectorStandard;
  chargerId: Uuid;
  /** O operador recebe null. O app não mostra (nenhum documento no M2). */
  driver: { id: Uuid; name: string | null; document: string | null } | null;
  vehicle: { fipeCode: string | null; brand: string | null; model: string | null; year: number | null };
  startChannel: StartChannel;
  stopReason: StopReason | null;
  failureReason: string | null;
  socStartPct: number | null;
  socNowPct: number | null;
  socEndPct: number | null;
  energyWh: number;
  /** 0 fora das sessões ativas. */
  powerW: number;
  startedAt: IsoDateTime | null;
  chargingEndedAt: IsoDateTime | null;
  unpluggedAt: IsoDateTime | null;
  chargeDurationSec: number;
  idleDurationSec: number;
  dwellSec: number;
  energyCents: number;
  timeCents: number;
  idleCents: number;
  discountCents: number;
  amountCents: number;
  payMethod: PayMethod;
  cardBrand: string | null;
  ocppTransactionId: string | null;
  receiptId: Uuid | null;
  createdAt: IsoDateTime;
}

export interface SessionRefund {
  id: Uuid;
  method: PayMethod;
  amountCents: number;
  reason: string;
  status: 'completed' | 'pending' | 'sent' | 'failed';
  createdAt: IsoDateTime;
}

export interface SessionDetail extends Session {
  refunds: SessionRefund[];
  /** Soma dos estornos que não falharam. */
  refundedCents: number;
  commands: Command[];
}

export interface RefundInput {
  amountCents: number;
  reason: string;
  ticketId?: Uuid;
}

export interface RefundResult {
  refundId: Uuid;
  sessionId: Uuid;
  amountCents: number;
  method: PayMethod;
  status: 'completed' | 'pending';
  ledgerEntryId: Uuid | null;
  receiptAdjustmentId: Uuid | null;
}

// ───────────────────────── Comandos ─────────────────────────

export type CommandName = 'stop' | 'reset' | 'unlock' | 'unavailable' | 'available';
export type OcppResult = 'Accepted' | 'Rejected' | 'timeout' | 'error';
export type CommandStatus = 'pending' | 'succeeded' | 'failed';

export interface Command {
  commandId: Uuid;
  chargerId: Uuid;
  connectorId: Uuid | null;
  sessionId: Uuid | null;
  command: CommandName;
  reason: string | null;
  actor: Ref | null;
  status: CommandStatus;
  ocppResult: OcppResult | null;
  ocppRequest: Record<string, unknown> | null;
  /** Conf OCPP crua, ou `{ error: 'timeout' | 'offline' | 'csms_error', message }`. */
  ocppResponse: Record<string, unknown> | null;
  retryOf: Uuid | null;
  createdAt: IsoDateTime;
  completedAt: IsoDateTime | null;
  canRetry: boolean;
  /** Só no GET do comando: consulte de novo depois disso (null quando terminou). */
  pollAfterSec?: number | null;
}

export interface CommandInput {
  command: CommandName;
  /** Pelo menos 8 caracteres. */
  reason: string;
  confirmed: true;
  /** Obrigatório para unlock; sem ele, unavailable/available valem para o carregador inteiro. */
  connectorId?: Uuid;
  /** Para stop; sem ele a API pega a sessão ativa do carregador ou do conector. */
  sessionId?: Uuid;
  resetType?: 'Soft' | 'Hard';
}

/** 202 do POST de comando. */
export interface CommandAccepted {
  commandId: Uuid;
  status: 'pending';
  pollAfterSec: number;
}

// ───────────────────────── Alertas e ao vivo ─────────────────────────

export type AlertKind = 'offline' | 'fault' | 'long_idle' | 'payment' | 'stop_failed';
export type AlertSeverity = 'info' | 'high' | 'critical';
export type AlertStatus = 'open' | 'assumed' | 'resolved';

export interface Alert {
  id: Uuid;
  kind: AlertKind;
  severity: AlertSeverity;
  status: AlertStatus;
  title: string;
  stationId: Uuid;
  /** Vem null nas respostas de assumir e resolver: recarregue a lista. */
  stationName: string | null;
  chargerId: Uuid | null;
  connectorId: Uuid | null;
  sessionId: Uuid | null;
  detail: Record<string, unknown> | null;
  owner: Ref | null;
  assumedAt: IsoDateTime | null;
  /** A condição que abriu o alerta sumiu (o crítico continua aberto até alguém resolver). */
  conditionCleared: boolean;
  resolvedAt: IsoDateTime | null;
  resolutionNote: string | null;
  createdAt: IsoDateTime;
  lastSeenAt: IsoDateTime;
  ageSec: number;
}

export interface DayTotals {
  sessions: number;
  energyWh: number;
  amountCents: number;
  /** Meia-noite de São Paulo. */
  since: IsoDateTime;
}

export type LiveConnector = Connector & { session: Session | null };

/** Conectores em buckets: livres inclui preparing; fora inclui carregador offline; reserved fica de fora. */
export interface ConnectorBuckets {
  total: number;
  charging: number;
  available: number;
  down: number;
}

/** Uma estação na visão da rede. `online`: carregadores no ar (todos, alguns, nenhum). */
export interface StationOverview extends StationAccess {
  id: Uuid;
  name: string;
  address: string;
  online: 'all' | 'partial' | 'none';
  connectors: ConnectorBuckets;
  day: { sessions: number; energyWh: number; amountCents: number };
  openAlerts: number;
  criticalUnowned: number;
}

/** GET /v1/operator/overview: a rede inteira do escopo (tela inicial). */
export interface NetworkOverview {
  day: DayTotals;
  /** Faturamento por hora de início da sessão (São Paulo), de `startHour` até a hora atual. */
  hourly: { startHour: number; values: number[] };
  connectors: ConnectorBuckets;
  alerts: { open: number; criticalUnowned: number };
  stations: StationOverview[];
}

/** GET /v1/operator/stations/{id}/live */
export interface StationLive {
  station: { id: Uuid; name: string; address: string } & StationAccess;
  connectors: LiveConnector[];
  day: DayTotals;
  openAlerts: number;
  refreshAfterSec: number;
}

// ───────────────────────── Moradores ─────────────────────────

export type MembershipStatus = 'requested' | 'approved' | 'rejected' | 'revoked' | 'cancelled';
export type MembershipAction = 'approve' | 'reject' | 'revoke';

/** Pedido de morador: aprovado, o motorista vê no mapa as estações privadas do condomínio. */
export interface Membership {
  id: Uuid;
  status: MembershipStatus;
  driver: { id: Uuid; name: string | null };
  client: { id: Uuid; name: string };
  unit: string | null;
  /** Endereço que o morador cadastrou no app. */
  address: string | null;
  requestedAt: IsoDateTime;
  decidedAt: IsoDateTime | null;
  decidedBy: Ref | null;
  /** Motivo de quem recusou ou removeu. */
  note: string | null;
}

/** GET /v1/operator/memberships */
export interface MembershipPage extends Page<Membership> {
  /** `pending`: pedidos aguardando em todo o escopo. */
  meta: { cursor: string | null; pending: number };
}
