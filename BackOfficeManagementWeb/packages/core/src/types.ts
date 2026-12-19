/**
 * Tipos da ManagementAPI (`../ManagementAPI`, branch dev), em camelCase como a API devolve.
 * O front não tem contrato próprio: a fonte da verdade é o código da API
 * (`src/modules/*\/routes.ts`), resumido em docs/integracao-management-api.md.
 *
 * Convenções da API:
 * - dinheiro em centavos inteiros, energia em Wh, potência em W, durações em segundos;
 * - instantes em ISO 8601 UTC (a tela mostra America/Sao_Paulo);
 * - dias de filtro (dashboard, financeiro, exportação) em AAAA-MM-DD de São Paulo.
 */

export type Uuid = string;
export type IsoDateTime = string;
/** AAAA-MM-DD, dia de São Paulo. */
export type IsoDate = string;

/** Lista: `meta.cursor` nulo = última página (algumas listas não paginam e sempre trazem null). */
export interface Page<T> {
  data: T[];
  meta: { cursor: string | null };
}

/** Referência curta a um operador (autor, aprovador, responsável). O nome pode faltar. */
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
  /** Estações do gerente e do operador, ou do cliente; vazio para quem vê a rede inteira. */
  stationScope: Uuid[];
}

/** Resposta de login, `totp/confirm` e refresh. Sem alçada nem rede: o portal chama /me depois. */
export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  /** Validade do access token, em segundos. */
  expiresIn: number;
  /** A sessão cai depois disso sem pedido autenticado. */
  idleTimeoutSec: number;
  operator: OperatorSummary;
  permissions: Permission[];
  client: LinkedClient | null;
}

/** Cliente RecarPlug do usuário (síndico, administradora, dono de eletroposto); null = equipe da rede. */
export interface LinkedClient {
  id: Uuid;
  name: string;
  /** Código do tipo, ex. "condominio". */
  type: string;
}

/** Login com senha certa e sem autenticador cadastrado (também o aceite de convite). */
export interface Enrollment {
  enrollment: {
    enrollmentToken: string;
    otpauthUrl: string;
    /** base32, para digitar no autenticador sem câmera. */
    secret: string;
    expiresInSec: number;
  };
}

export type LoginResponse = AuthSession | Enrollment;

export const isEnrollment = (r: LoginResponse): r is Enrollment => 'enrollment' in r;

/** Rede oferecida no 409 network_selection_required. */
export interface NetworkOption {
  network: string;
  name: string;
}

/** GET /v1/operator/me: perfil lido do banco a cada chamada. */
export interface Me extends OperatorSummary {
  /** null = sem teto (dono e admin). */
  refundLimitCents: number | null;
  network: { network: string | null; name: string | null };
  permissions: Permission[];
  idleTimeoutSec: number;
  client: LinkedClient | null;
}

// ───────────────────────── Rede ─────────────────────────

export interface AddressParts {
  street: string;
  number: string;
  district?: string;
  city: string;
  /** UF */
  state: string;
  /** CEP só com dígitos */
  zip: string;
  complement?: string;
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

/** Faixa de funcionamento "HH:MM"; até 4 por dia. */
export interface OpeningSlot {
  open: string;
  close: string;
}

/** Grade semanal; dia ausente ou vazio = fechado. */
export type Hours = Partial<Record<Weekday, OpeningSlot[]>>;

/** Privada: só morador aprovado vê no mapa do app. Pelo QR, qualquer motorista recarrega. */
export type StationAccess = 'public' | 'private';

export interface Station {
  id: Uuid;
  name: string;
  /** Uma linha, montada pela API a partir das partes (estações antigas só têm esta linha). */
  address: string;
  addressParts: AddressParts | null;
  location: GeoPoint;
  /** "24h" ou "Seg 08:00-18:00; …"; null sem horário cadastrado. */
  openingHours: string | null;
  hours: Hours | null;
  amenities: string[];
  photos: string[];
  /** Cliente RecarPlug dono da estação. */
  client: { id: Uuid; name: string } | null;
  access: StationAccess;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

/** Corpo de POST e PATCH /stations. No PATCH, campo ausente mantém o que está gravado. */
export interface StationInput {
  name: string;
  address: {
    street: string;
    number?: string;
    district?: string;
    city: string;
    state: string;
    zip: string;
    complement?: string;
  };
  geo: GeoPoint;
  hours?: Hours;
  amenities: string[];
  photos: string[];
  /** Na criação, ausente = cliente padrão da rede. */
  clientId?: Uuid;
  access?: StationAccess;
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

/** Presença do carregador no servidor OCPP (só nas rotas de monitor e ao vivo). */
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
  /** Código que o motorista digita; único por rede. */
  publicCode: string;
  standard: ConnectorStandard;
  current: CurrentType;
  powerW: number;
  status: ConnectorStatus;
  statusUpdatedAt: IsoDateTime | null;
  ocppConnectorId: number;
  charger?: ChargerLink;
}

export interface Charger {
  id: Uuid;
  stationId: Uuid;
  /** ChargeBoxId */
  ocppId: string;
  vendor: string | null;
  model: string | null;
  serialNumber: string | null;
  firmware: string | null;
  lastBootAt: IsoDateTime | null;
  lastSeenAt: IsoDateTime | null;
  online: boolean;
  hasCredential: boolean;
  passwordSetAt: IsoDateTime | null;
  createdAt: IsoDateTime;
}

export interface ChargerWithConnectors extends Charger {
  connectors: Connector[];
}

export interface StationHistoryEntry {
  id: Uuid;
  action: 'created' | 'updated';
  at: IsoDateTime;
  actor: Ref | null;
}

export interface StationDetail extends Station {
  chargers: ChargerWithConnectors[];
  /** As 50 alterações mais recentes. */
  history: StationHistoryEntry[];
}

/** GET /v1/manage/map */
export interface StationMapItem {
  id: Uuid;
  name: string;
  address: string;
  access: StationAccess;
  clientName: string | null;
  location: GeoPoint;
  connectorsByStatus: Partial<Record<ConnectorStatus, number>>;
  criticalAlerts: number;
}

export interface ConnectorInput {
  ocppConnectorId: number;
  standard: ConnectorStandard;
  current: CurrentType;
  powerW: number;
  /** A-Z e 0-9, de 3 a 12 caracteres. */
  publicCode: string;
}

export interface ChargerInput {
  stationId: Uuid;
  ocppId: string;
  connectors: ConnectorInput[];
}

export interface ChargerCredential {
  /** ChargeBoxId */
  username: string;
  /** 40 hex (AuthorizationKey do manual WEG); só aparece nesta resposta. */
  password: string;
  shownOnce: true;
}

/** 201 do POST /chargers. */
export interface ChargerCreated extends ChargerWithConnectors {
  credential: ChargerCredential;
}

// ───────────────────────── Tarifas ─────────────────────────

/**
 * draft = aguarda aprovação; approved = aprovada e agendada (o worker ativa em validFrom);
 * active = vigente; superseded = substituída; rejected = recusada.
 */
export type TariffStatus = 'draft' | 'approved' | 'active' | 'superseded' | 'rejected';

export interface TariffPrices {
  kwhCents: number;
  minuteCents: number;
  sessionCents: number;
  /** Por minuto de ociosidade, depois da tolerância. */
  idleCents: number;
  idleGraceSec: number;
  /** 0 = sem teto. */
  idleCapCents: number;
}

/** Janela de preço: dias ISO (1 = seg … 7 = dom) e "HH:MM" de São Paulo; pode cruzar a meia-noite. */
export interface TariffPeriod {
  days: number[];
  from: string;
  to: string;
  kwhCents: number;
  minuteCents?: number;
  sessionCents?: number;
}

export interface Tariff {
  id: Uuid;
  name: string | null;
  /** null = vale para a rede inteira. */
  stationId: Uuid | null;
  stationName: string | null;
  /** Corrente atendida; null = AC e DC. */
  current: CurrentType | null;
  status: TariffStatus;
  prices: TariffPrices;
  periods: TariffPeriod[];
  validFrom: IsoDateTime;
  createdBy: Ref | null;
  approvedBy: Ref | null;
  approvedAt: IsoDateTime | null;
  activatedAt: IsoDateTime | null;
  supersededAt: IsoDateTime | null;
  rejectedReason: string | null;
  connectorsUsing: number;
  createdAt: IsoDateTime;
}

export interface TariffInput {
  name: string;
  stationId: Uuid | null;
  current: CurrentType | null;
  prices: TariffPrices;
  periods: TariffPeriod[];
  validFrom: IsoDateTime;
}

// ───────────────────────── Sessões ─────────────────────────

export type SessionState = 'authorizing' | 'charging' | 'stopping' | 'completed' | 'failed';
export type StartChannel = 'qr' | 'code' | 'map' | 'reservation';
export type StopReason = 'user' | 'unplug' | 'balance_zero' | 'charger_fault' | 'timeout' | 'operator';
export type PayMethod = 'wallet' | 'card';

/** Visão de sessão da gestão: o técnico recebe `driver: null` (só o apelido). */
export interface Session {
  sessionId: Uuid;
  /** "#ABC123 · BYD Dolphin" */
  nickname: string;
  state: SessionState;
  stationId: Uuid;
  stationName: string;
  connectorId: Uuid;
  /** Código público do conector. */
  connectorCode: string;
  connectorStandard: ConnectorStandard;
  chargerId: Uuid;
  /** Documento sempre mascarado. */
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

/** Estorno da sessão: carteira sai `completed`; cartão vai de `pending` a `sent` ou `failed`. */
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
  /** Soma dos estornos que não falharam (cartão pendente conta). */
  refundedCents: number;
  commands: Command[];
}

export interface RefundInput {
  amountCents: number;
  reason: string;
  ticketId?: Uuid;
}

/** 201 do estorno. Cartão fica `pending` até o gateway confirmar. */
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
/** Resposta do carregador; null enquanto espera. */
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

// ───────────────────────── Alertas e monitor ─────────────────────────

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

/** Alerta não resolvido, na forma curta do monitor. */
export interface Incident {
  id: Uuid;
  kind: AlertKind;
  severity: AlertSeverity;
  status: AlertStatus;
  title: string;
  stationId: Uuid;
  chargerId: Uuid | null;
  connectorId: Uuid | null;
  sessionId: Uuid | null;
  ownerId: Uuid | null;
  createdAt: IsoDateTime;
  conditionCleared: boolean;
}

/** GET /v1/manage/monitor */
export interface Monitor {
  connectors: Connector[];
  activeSessions: Session[];
  incidents: Incident[];
}

export interface DayTotals {
  sessions: number;
  energyWh: number;
  amountCents: number;
  /** Meia-noite de São Paulo. */
  since: IsoDateTime;
}

/** GET /v1/operator/stations/{id}/live */
export interface StationLive {
  station: { id: Uuid; name: string; address: string };
  connectors: (Connector & { session: Session | null })[];
  day: DayTotals;
  openAlerts: number;
  refreshAfterSec: number;
}

/** GET /v1/operator/overview: o dia e o agora de todas as estações do escopo. */
export interface NetworkOverview {
  day: DayTotals;
  /** Faturamento por hora de início da sessão, de `startHour` até a hora atual de São Paulo. */
  hourly: { startHour: number; values: number[] };
  /** Carregando (charging, suspended_*, finishing), livres (available, preparing) e fora (faulted, unavailable ou carregador offline). */
  connectors: { total: number; charging: number; available: number; down: number };
  alerts: { open: number; criticalUnowned: number };
  stations: {
    id: Uuid;
    name: string;
    address: string;
    /** Carregadores online: todos, parte ou nenhum. */
    online: 'all' | 'partial' | 'none';
    connectors: { total: number; charging: number; available: number; down: number };
    day: { sessions: number; energyWh: number; amountCents: number };
    openAlerts: number;
    criticalUnowned: number;
  }[];
}

/** GET /v1/manage/dashboard (período em dias de São Paulo, até 93 dias). */
export interface Dashboard {
  period: { from: IsoDate; to: IsoDate };
  sessions: number;
  failedSessions: number;
  energyWh: number;
  revenueCents: number;
  idleRevenueCents: number;
  averageTicketCents: number | null;
  averageChargeSec: number | null;
  averageIdleSec: number | null;
  averageSocGainPct: number | null;
  /** Agora, não no período. Só os status presentes. */
  connectorsByStatus: Partial<Record<ConnectorStatus, number>>;
  /** Agora, não no período. */
  openAlertsBySeverity: Partial<Record<AlertSeverity, number>>;
  stations: { id: Uuid; name: string; sessions: number; energyWh: number; revenueCents: number }[];
}

export interface OcppLogEntry {
  id?: Uuid;
  direction: 'in' | 'out' | 'event';
  /** 2 CALL, 3 CALLRESULT, 4 CALLERROR; null nos eventos (connected, disconnected, auth_failed). */
  messageType: 2 | 3 | 4 | null;
  messageId: string | null;
  action: string | null;
  payload: unknown;
  at: IsoDateTime;
}

// ───────────────────────── Motoristas ─────────────────────────

export type DriverStatus = 'pending_profile' | 'pending_bureau' | 'active' | 'blocked' | 'deleted';
export type WalletStatus = 'closed' | 'open' | 'blocked';

/** Documento, e-mail e celular chegam mascarados. */
export interface DriverSummary {
  id: Uuid;
  name: string | null;
  document: string | null;
  email: string | null;
  phone: string | null;
  status: DriverStatus;
  bureauStatus: string | null;
  createdAt: IsoDateTime;
  wallet?: { status: WalletStatus; balanceCents: number };
}

export interface DriverDetail extends DriverSummary {
  sessions: number;
  lastSessionAt?: IsoDateTime;
  vehicles: { fipeCode: string; brand: string; model: string; year: number; version: string | null; connector: string | null }[];
  /** Mais recente primeiro; `actor` é o nome do operador. */
  blockHistory: { action: 'block' | 'unblock'; reason: string; at: IsoDateTime; actor: string | null }[];
  /** Os 20 mais recentes. */
  tickets: { id: Uuid; protocol: string; status: TicketStatus; category: TicketCategory; createdAt: IsoDateTime }[];
}

export interface WalletEntry {
  id: Uuid;
  kind: string;
  amountCents: number;
  balanceAfterCents: number;
  description: string | null;
  sessionId: Uuid | null;
  reversalOf: Uuid | null;
  createdAt: IsoDateTime;
}

/** GET /v1/manage/drivers/{id}/wallet: saldo e extrato paginado. */
export interface DriverWallet extends Page<WalletEntry> {
  wallet: { status: WalletStatus; balanceCents: number; blockedCents: number; availableCents: number };
}

/** Documento completo (só dono e admin; auditado). */
export interface DriverDocument {
  cpf: string | null;
  fiscalDocType: string | null;
  fiscalDoc: string | null;
}

// ───────────────────────── Clientes RecarPlug ─────────────────────────

/** GET /v1/manage/client-types */
export interface ClientType {
  code: string;
  label: string;
  /** Agrupa outros clientes (administradora). */
  isGroup: boolean;
  /** A estação deste cliente nasce privada. */
  privateByDefault: boolean;
  requiresResidentApproval: boolean;
}

export type ClientStatus = 'active' | 'suspended' | 'closed';
/** Quem recebe o repasse: o próprio cliente ou a administradora. */
export type PayoutTarget = 'self' | 'parent';

export interface Client {
  id: Uuid;
  type: ClientType;
  /** Cliente padrão da rede: fica com as estações sem dono informado. */
  isDefault: boolean;
  displayName: string;
  legalName: string;
  docType: 'cpf' | 'cnpj' | null;
  /** Sem pontuação; CPF mascarado para quem não edita o cadastro. */
  doc: string | null;
  status: ClientStatus;
  parent: { id: Uuid; name: string } | null;
  /** Pontos-base: 700 = 7%. */
  commissionBps: number;
  payoutTarget: PayoutTarget;
  stations: number;
  pendingResidents: number;
  bankVerified: boolean;
}

export interface ClientTermsInput {
  commissionBps: number;
  pixSettlementDays: number;
  cardSettlementDays: number;
  /** Antecipação do cartão: o dono recebe antes e paga a taxa. */
  advanceEnabled: boolean;
  advanceFeeBps: number;
  minPayoutCents: number;
  payoutTarget: PayoutTarget;
}
export interface ClientTerms extends ClientTermsInput {
  billingMode: 'app' | 'administradora';
}

export interface ClientContact {
  name?: string;
  email?: string;
  phone?: string;
}

export type BankAccountType = 'checking' | 'savings' | 'payment';
export type PixKeyType = 'cpf' | 'cnpj' | 'email' | 'phone' | 'random';

/** Conta do repasse. Documento, conta e chave Pix chegam mascarados. */
export interface ClientBankAccount {
  id: Uuid;
  holderName: string;
  holderDoc: string | null;
  bankCode: string | null;
  bankName: string | null;
  branch: string | null;
  account: string | null;
  accountType: BankAccountType | null;
  pixKeyType: PixKeyType | null;
  pixKey: string | null;
  /** null = ainda não conferida: o repasse espera. */
  verifiedAt: IsoDateTime | null;
  createdAt: IsoDateTime;
}

/** GET /v1/manage/clients/{id} */
export interface ClientDetail extends Client {
  address: string | null;
  addressParts: AddressParts | null;
  contact: ClientContact;
  terms: ClientTerms;
  bankAccount: ClientBankAccount | null;
  /** Condomínios da administradora. */
  children: Client[];
  stationList: { id: Uuid; name: string; address: string; access: StationAccess }[];
  /** Mais recente primeiro. Linha antiga pode trazer só parte dos termos. */
  termsHistory: { id: Uuid; terms: Partial<ClientTerms>; at: IsoDateTime; note: string | null; actor: Ref | null }[];
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface ClientInput {
  typeCode: string;
  legalName: string;
  displayName: string;
  doc: string;
  address: StationInput['address'] & { number: string; district: string };
  contact: ClientContact;
  parentClientId: Uuid | null;
  terms: ClientTermsInput;
}
/** PATCH: cadastro e situação; os termos têm rota própria. */
export type ClientPatch = Partial<Omit<ClientInput, 'terms'>> & { status?: ClientStatus };

export interface BankAccountInput {
  holderName: string;
  holderDoc: string;
  pixKeyType?: PixKeyType;
  pixKey?: string;
  bankCode?: string;
  bankName?: string;
  branch?: string;
  accountNumber?: string;
  accountDigit?: string;
  accountType?: BankAccountType;
  reason: string;
}

export type ClientLedgerKind = 'session_gross' | 'commission' | 'gateway_fee' | 'advance_fee' | 'refund_adjustment' | 'payout' | 'payout_reversal';

export interface ClientLedgerEntry {
  id: Uuid;
  kind: ClientLedgerKind;
  /** Com sinal: desconto e repasse são negativos. */
  amountCents: number;
  rateBps: number | null;
  payMethod: PayMethod | null;
  sessionId: Uuid | null;
  station: string | null;
  description: string | null;
  availableAt: IsoDateTime;
  at: IsoDateTime;
}

/** GET /v1/manage/clients/{id}/statement (até 93 dias). Valores com sinal: descontos negativos. */
export interface ClientStatement extends Page<ClientLedgerEntry> {
  period: { from: IsoDate; to: IsoDate };
  currentCommissionBps: number;
  summary: {
    grossCents: number;
    commissionCents: number;
    gatewayFeeCents: number;
    advanceFeeCents: number;
    refundCents: number;
    /** Parte do dono no período, antes dos repasses. */
    netCents: number;
    payoutCents: number;
    /** Comissão que saiu do bruto do período; null sem recarga. */
    commissionBps: number | null;
  };
  balance: { availableCents: number; pendingCents: number; nextReleaseAt: IsoDateTime | null };
}

export type ClientPayoutStatus = 'requested' | 'sent' | 'failed';

export interface ClientPayout {
  id: Uuid;
  date: IsoDate;
  amountCents: number;
  status: ClientPayoutStatus;
  failureReason: string | null;
  /** Preenchido quando quem recebeu foi a administradora. */
  receiver: { id: Uuid; name: string } | null;
  requestedAt: IsoDateTime;
  completedAt: IsoDateTime | null;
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
  note: string | null;
}

export interface MembershipPage extends Page<Membership> {
  /** `pending`: pedidos aguardando em todo o escopo, para o contador do menu. */
  meta: { cursor: string | null; pending: number };
}

// ───────────────────────── Chamados ─────────────────────────

export type TicketStatus = 'open' | 'pending_operator' | 'pending_n2' | 'closed';
export type TicketCategory = 'dispute' | 'charger_defect' | 'account' | 'other';
/**
 * Com quem está o chamado: `client` = problema no carregador de uma estação de cliente (o dono dela responde no
 * Gestão); `network` = equipe RecarPlug (contestação, conta, outros assuntos e chamado sem estação).
 */
export type TicketRoute = 'client' | 'network';

export interface Ticket {
  id: Uuid;
  protocol: string;
  category: TicketCategory;
  subject: string;
  body: string;
  channel: string;
  status: TicketStatus;
  sessionId: Uuid | null;
  receiptId: Uuid | null;
  /** A estação do chamado: a da recarga ou a que o motorista escolheu. */
  station: { id: Uuid; name: string } | null;
  /** O cliente dono da estação. */
  client: { id: Uuid; name: string } | null;
  routedTo: TicketRoute;
  /** `document` vem nulo para o usuário de cliente. */
  driver: { id: Uuid; name: string | null; document: string | null };
  slaDueAt: IsoDateTime;
  /** Não fechado e com o prazo vencido. */
  slaBreached: boolean;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  closedAt: IsoDateTime | null;
}

export type TicketEventKind = 'status_change' | 'note' | 'refund' | 'refund_request';

export interface TicketEvent {
  id: Uuid;
  kind: TicketEventKind;
  from: TicketStatus | null;
  to: TicketStatus | null;
  note: string | null;
  refId: string | null;
  /** Nome do operador. */
  actor: string | null;
  at: IsoDateTime;
}

export interface ReceiptAdjustment {
  id: Uuid;
  /** Negativo = estorno. */
  amountCents: number;
  reason: string;
  createdAt: IsoDateTime;
}

export interface Receipt {
  id: Uuid;
  number: string;
  issuedAt: IsoDateTime;
  totalCents: number;
  energyCents: number;
  timeCents: number;
  idleCents: number;
  discountCents: number;
  energyWh: number;
  adjustments: ReceiptAdjustment[];
  adjustedTotalCents: number;
}

export interface TicketDetail extends Ticket {
  attachments: { id: Uuid; contentType: string; sizeBytes: number; createdAt: IsoDateTime }[];
  /** Mais antigo primeiro. */
  events: TicketEvent[];
  session: Session | null;
  receipt: Receipt | null;
  /** Log do carregador na janela da sessão (2 min antes e depois). */
  ocppLog: OcppLogEntry[];
}

export interface TicketPatch {
  status: TicketStatus;
  note?: string;
}

// ───────────────────────── Financeiro ─────────────────────────

/** GET /v1/manage/finance/daily. Valores em centavos, sem o sufixo Cents. */
export interface DailyFinance {
  day: IsoDate;
  /** Só no dia fechado. */
  sessions?: number;
  gross: number;
  /** Taxa da plataforma (feeBps). */
  fee5: number;
  /** null enquanto o dia não fecha. */
  gateway: number | null;
  refunds: number;
  net: number | null;
  reconciled: boolean;
  computedAt?: IsoDateTime;
  closed: boolean;
  openDivergences: number;
  feeBps: number;
  /** Explicação do dia aberto. */
  note?: string;
}

export interface PayoutDay {
  day: IsoDate;
  sessions: number;
  gross: number;
  fee5: number;
  gateway: number;
  refunds: number;
  net: number;
  reconciled: boolean;
  computedAt: IsoDateTime;
}

/** GET /v1/manage/finance/payouts */
export interface Payouts extends Page<PayoutDay> {
  totals: { gross: number; fee5: number; gateway: number; refunds: number; net: number };
}

export type ReconciliationStatus = 'open' | 'confirmed' | 'refunded';
export type ReconciliationKind = 'missing_in_gateway' | 'missing_in_ledger' | 'amount_mismatch' | 'status_mismatch';

export interface ReconciliationItem {
  id: Uuid;
  day: IsoDate;
  kind: ReconciliationKind;
  refType: 'pix_charge' | 'card_payment' | null;
  refId: string | null;
  gatewayPaymentId: string | null;
  expectedCents: number;
  gatewayCents: number;
  diffCents: number;
  status: ReconciliationStatus;
  resolvedBy: Ref | null;
  resolvedAt: IsoDateTime | null;
  note: string | null;
}

export type ExportReport = 'sessions' | 'finance' | 'refunds' | 'drivers' | 'commands';

/** GET /v1/manage/exports/audit: cada exportação feita, gravada antes do arquivo sair. */
export interface ExportAuditEntry {
  id: Uuid;
  report: ExportReport;
  params: { from: IsoDate; to: IsoDate; ip?: string };
  rowCount: number;
  actor: { id: Uuid; name: string | null };
  at: IsoDateTime;
}

// ───────────────────────── Configuração ─────────────────────────

/** GET/PUT /v1/manage/settings/policies (PUT parcial). */
export interface Policies {
  minStartCents: number | null;
  cardPreauthCents: number | null;
  lowBalancePushCents: number | null;
  pixDailyStepUpCents: number | null;
  longIdleAlertSec: number | null;
  longOccupancyAlertSec: number | null;
  refundWindowDays: number | null;
  ocppLogRetentionDays: number | null;
  /** Taxa estimada do meio de pagamento na divisão com o dono da estação, em pontos-base (99 = 0,99%). */
  gatewayFeePixBps: number | null;
  gatewayFeeCardBps: number | null;
}

export interface Brand {
  name?: string;
  primaryColor?: string;
  secondaryColor?: string;
  logoUrl?: string;
  qrBaseUrl?: string;
  supportEmail?: string;
}

/** Chaves de `texts` que o portal edita. */
export interface BrandTexts {
  slogan?: string;
  welcome?: string;
  termsUrl?: string;
  privacyUrl?: string;
}

/** GET /v1/manage/branding */
export interface Branding {
  brand: Brand;
  texts: Record<string, string>;
  whatsappUrl: string | null;
  termsVersion?: string | null;
  domains: string[];
}

/** PUT /v1/manage/branding: `brand` mescla; `texts` e `domains` substituem inteiros. */
export interface BrandingInput {
  brand?: Brand;
  texts?: Record<string, string>;
  whatsappUrl?: string | null;
  domains?: string[];
}

// ───────────────────────── Usuários e auditoria ─────────────────────────

export type UserStatus = 'invited' | 'active' | 'disabled';

export interface OperatorUser {
  id: Uuid;
  fullName: string;
  email: string;
  role: Role;
  status: UserStatus;
  mfaEnabled: boolean;
  refundLimitCents: number | null;
  stationScope: Uuid[];
  networkWide: boolean;
  /** Usuário de cliente RecarPlug: vê só as estações, os moradores e o extrato dele. */
  client: Ref | null;
  lastLoginAt: IsoDateTime | null;
  createdAt: IsoDateTime;
}

export interface UserInvite {
  fullName: string;
  email: string;
  role: Role;
  /** Omitido = padrão do papel; null = sem teto (só dono e admin). */
  refundLimitCents?: number | null;
  /** Só gerente e operador da rede. */
  stationScope?: Uuid[];
  /** Cliente RecarPlug da pessoa. Quem é de um cliente não informa: a API usa o dele. */
  clientId?: Uuid | null;
}

/** 201 do convite: o token só aparece aqui. */
export interface UserInvited extends OperatorUser {
  /** emailQueued: o convite foi para a fila de e-mail (Brevo). O link volta sempre, como plano B. */
  invite: { token: string; expiresInHours: number; shownOnce: true; emailQueued?: boolean };
}

export interface UserPatch {
  role?: Role;
  refundLimitCents?: number | null;
  stationScope?: Uuid[];
  clientId?: Uuid | null;
  status?: 'active' | 'disabled';
}

export type AuditResult = 'pending' | 'ok' | 'denied' | 'error';

export interface AuditEntry {
  id: Uuid;
  at: IsoDateTime;
  actor: { id: Uuid; name: string | null; role: Role | null } | null;
  action: string;
  target: { type: string; id: Uuid | null };
  result: AuditResult;
  reason: string | null;
  detail: Record<string, unknown> | null;
}
