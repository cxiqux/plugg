/**
 * Formatos das respostas da DriverAppAPI (/v1). Dinheiro sempre em centavos (inteiro),
 * energia em Wh, potência em W, durações em segundos, datas em ISO 8601.
 */

/** Lista paginada por cursor: `meta.cursor === null` é a última página. */
export interface Page<T> {
  data: T[];
  meta: { cursor: string | null };
}

// ───────────── Estações e conectores ─────────────

export type ConnectorStandard = 'CCS2' | 'TYPE2' | 'CHADEMO' | 'GBT';
export type CurrentType = 'ac' | 'dc';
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

export interface Tariff {
  kwhCents: number;
  minuteCents: number;
  sessionCents: number;
  /** Por minuto, depois da carência. */
  idleCents: number;
  idleGraceSec: number;
  /** 0 = sem teto. */
  idleCapCents: number;
}

export interface Connector {
  id: string;
  standard: ConnectorStandard;
  current: CurrentType;
  powerW: number;
  status: ConnectorStatus;
  statusUpdatedAt: string;
  /** Código impresso no carregador, ex.: P0011. */
  publicCode: string;
  tariff: Tariff;
  /** Status livre (available/preparing). Não confere se há recarga ativa no conector. */
  available: boolean;
  /** Igual ao conector do veículo padrão; null quando não há veículo. */
  compatible: boolean | null;
}

export interface Station {
  id: string;
  name: string;
  address: string;
  openingHours: string | null;
  location: { lat: number; lng: number };
  distanceM: number | null;
  availableCount: number;
  compatible: boolean | null;
  connectors: Connector[];
  /** `private` = estação de condomínio, só aparece para morador aprovado (ausente em APIs antigas). */
  access?: StationAccess;
  /** Nome do cliente (condomínio em MAIÚSCULAS) quando a estação é privada. */
  clientName?: string | null;
  clientType?: string | null;
}

export type StationAccess = 'public' | 'private';

/** POST /v1/connectors/resolve. */
export interface ResolvedConnector {
  connectorId: string;
  stationId: string;
  stationName: string;
  stationAddress: string;
  code: string;
  standard: ConnectorStandard;
  current: CurrentType;
  powerW: number;
  status: ConnectorStatus;
  /** Livre, sem recarga ativa e compatível com o veículo padrão. */
  canStart: boolean;
  compatible: boolean | null;
  reason: string | null;
  tariff: Tariff;
  /** QR e código funcionam também em estação privada (visitante). */
  access?: StationAccess;
  clientName?: string | null;
}

// ───────────── Recargas ─────────────

export type SessionState = 'authorizing' | 'charging' | 'stopping' | 'completed' | 'failed';
export type PayMethod = 'wallet' | 'card';
export type StartChannel = 'qr' | 'code' | 'map' | 'reservation';
export type StopReason = 'user' | 'unplug' | 'balance_zero' | 'charger_fault' | 'timeout' | 'operator';

export const ACTIVE_SESSION_STATES: readonly SessionState[] = ['authorizing', 'charging', 'stopping'];

/** GET /v1/sessions/:id (snapshot ao vivo). */
export interface LiveSession {
  sessionId: string;
  state: SessionState;
  energyWh: number;
  powerW: number;
  elapsedSec: number;
  idleSec: number;
  /** Fim da entrega de energia (carga completa ou "Encerrar" aceito pelo carregador). */
  chargingEndedAt: string | null;
  amountCents: number;
  idleCents: number;
  socStartPct: number | null;
  socNowPct: number | null;
  socPromptNeeded: boolean;
  payMethod: PayMethod;
  stopReason: StopReason | null;
  failureReason: string | null;
  /** Segundos até a próxima consulta; null quando terminou. */
  pollAfterSec: number | null;
}

/** Item de GET /v1/sessions (histórico, inclui recargas ativas). */
export interface HistoryItem {
  id: string;
  state: SessionState;
  stationId: string;
  stationName: string;
  connectorStandard: ConnectorStandard;
  startChannel: StartChannel;
  startedAt: string | null;
  endedAt: string | null;
  energyWh: number;
  socStartPct: number | null;
  socEndPct: number | null;
  chargeDurationSec: number | null;
  idleDurationSec: number | null;
  dwellSec: number | null;
  amountCents: number;
  idleCents: number;
  payMethod: PayMethod;
  placeKind: 'home' | 'work' | 'gym' | 'other' | 'none';
  stopReason: StopReason | null;
  receiptId: string | null;
  co2AvoidedG: number | null;
}

export interface ReceiptAdjustment {
  id: string;
  /** Negativo = estorno. */
  amountCents: number;
  reason: string;
  ticketId: string | null;
  createdAt: string;
}

/** De onde veio o % da bateria: o carregador tem prioridade sobre o informado pelo motorista (RN-M1-13). */
export type SocSource = 'charger' | 'driver' | 'unavailable';

/** GET /v1/sessions/:id/receipt. */
export interface Receipt {
  id: string;
  sessionId: string;
  number: string;
  issuedAt: string;
  energyWh: number;
  socStartPct: number | null;
  socEndPct: number | null;
  /** Ausente em versões da API anteriores a este campo. */
  socStartSource?: SocSource | null;
  socEndSource?: SocSource | null;
  chargeDurationSec: number;
  idleDurationSec: number;
  dwellSec: number;
  energyCents: number;
  /** Inclui a taxa fixa da sessão. */
  timeCents: number;
  idleCents: number;
  discountCents: number;
  totalCents: number;
  co2AvoidedG: number | null;
  stationName: string;
  stationAddress: string;
  connectorStandard: ConnectorStandard;
  vehicleLabel: string | null;
  fiscalDocType: 'cpf' | 'cnpj';
  fiscalDoc: string | null;
  fiscalStatus: 'pending' | 'issued';
  contentHash: string;
  /** Relativo e exige Bearer. */
  pdfUrl: string;
  adjustments: ReceiptAdjustment[];
  adjustedTotalCents: number;
}

// ───────────── Carteira ─────────────

export type WalletStatus = 'closed' | 'open' | 'blocked';

export interface Wallet {
  status: WalletStatus;
  balanceCents: number;
  blockedCents: number;
  availableCents: number;
  minStartCents: number;
  closedReason?: string;
}

export type LedgerKind =
  | 'pix_in'
  | 'session_debit'
  | 'refund'
  | 'promo'
  | 'idle'
  | 'withdrawal'
  | 'med_block'
  | 'med_release'
  | 'med_return';

export interface LedgerEntry {
  id: string;
  kind: LedgerKind;
  /** Positivo = crédito, negativo = débito. */
  amountCents: number;
  balanceAfterCents: number;
  description: string;
  sessionId: string | null;
  reversalOf: string | null;
  createdAt: string;
}

/** GET /v1/wallet/statement: uma linha do extrato. */
export interface StatementRow {
  /** sessionId (recarga) ou id do lançamento. */
  id: string;
  /** 'session' = recarga inteira (débitos de cada leitura + ociosidade somados na API). */
  type: 'session' | Exclude<LedgerKind, 'session_debit' | 'idle'>;
  /** Positivo = crédito, negativo = débito. Na recarga, o total debitado da carteira. */
  amountCents: number;
  balanceAfterCents: number;
  description: string;
  createdAt: string;
  /** Último lançamento da linha (na recarga, a leitura mais recente). */
  updatedAt: string;
  /** Recarga e estorno de recarga. */
  sessionId: string | null;
  /** Recarga ainda sem recibo. */
  inProgress: boolean;
  /** Recibo salvo da recarga (também no estorno ligado a ela). */
  receipt: {
    id: string;
    number: string;
    totalCents: number;
    discountCents: number;
    adjustmentsCents: number;
    issuedAt: string;
  } | null;
}

export interface PixCharge {
  pixChargeId: string;
  txid: string;
  /** Pix copia e cola (texto do QR). */
  qrCode: string;
  amountCents: number;
  expiresAt: string;
}

export interface Card {
  id: string;
  brand: string;
  funding: 'credit' | 'debit';
  last4: string;
  nickname: string | null;
  status: 'active' | 'expired' | 'removed';
  isDefault: boolean;
  createdAt: string;
}

// ───────────── Motorista ─────────────

export type DriverStatus = 'pending_profile' | 'pending_bureau' | 'active' | 'blocked' | 'deleted';

export interface Profile {
  id: string;
  fullName: string;
  cpf: string | null;
  email: string;
  emailVerified: boolean;
  /** E.164, ex.: +5511987654321. */
  phone: string | null;
  phoneVerified: boolean;
  fiscalDocType: 'cpf' | 'cnpj';
  fiscalDoc: string | null;
  status: DriverStatus;
  bureauStatus: 'pending' | 'approved' | 'rejected';
  bureauReason: string | null;
  notifySessionPush: boolean;
  hasPassword: boolean;
  createdAt: string;
}

export type PlaceKind = 'home' | 'work' | 'gym' | 'other';

export interface Address {
  street: string;
  number: string;
  district: string;
  city: string;
  /** UF com 2 letras. */
  state: string;
  /** 8 dígitos. */
  zip: string;
  complement?: string;
}

export interface Place {
  id: string;
  kind: PlaceKind;
  label: string;
  address: Address;
  location: { lat: number; lng: number } | null;
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
}

/** GET /v1/addresses/cep/:cep. */
export interface CepResult {
  zip: string;
  street: string;
  district: string;
  city: string;
  state: string;
}

/** GET /v1/condominiums/match: condomínio cliente no CEP + número. */
export interface CondoMatch {
  clientId: string;
  /** Em MAIÚSCULAS. */
  name: string;
  address: string | null;
  addressParts: Address | null;
}

export type MembershipStatus = 'requested' | 'approved' | 'rejected' | 'revoked' | 'cancelled';

/** Vínculo de morador com um condomínio (a aprovação é do síndico/administradora). */
export interface Membership {
  id: string;
  clientId: string;
  name: string;
  address: string | null;
  placeId: string | null;
  unit: string | null;
  status: MembershipStatus;
  requestedAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
}

export interface Vehicle {
  id: string;
  fipeCode: string;
  brand: string;
  model: string;
  year: number;
  version: string;
  nickname: string | null;
  connector: ConnectorStandard;
  connectorConfirmedAt: string | null;
  batteryKwh: number | null;
  batterySource: 'catalog' | 'driver' | null;
  isDefault: boolean;
  createdAt: string;
}

/** Item de GET /v1/cars/* (marca, modelo ou ano). Ano: "2024-4"; "32000-x" = zero km. */
export interface FipeOption {
  code: string;
  name: string;
}

/** GET /v1/cars/brands/:b/models/:m/years/:y: só elétricos ou híbridos. */
export interface FipeCar {
  fipeCode: string;
  brand: string;
  model: string;
  /** 32000 = zero km. */
  modelYear: number;
  fuel: string;
  fuelAcronym: string;
  /** Já formatado pela FIPE, ex.: "R$ 149.800,00". */
  price: string;
  referenceMonth: string;
}

/** Onde o carro foi escolhido na FIPE (a API revalida no cadastro). */
export interface FipeRef {
  brandId: string;
  modelId: string;
  yearId: string;
}

export type ConsentPurpose = 'terms' | 'location' | 'marketing';

export interface Consent {
  id: string;
  purpose: ConsentPurpose;
  version: string;
  grantedAt: string;
  revokedAt: string | null;
}

export interface Device {
  id: string;
  platform: 'ios' | 'android';
  biometricEnabled: boolean;
  trusted: boolean;
  current: boolean;
  lastSeenAt: string | null;
  createdAt: string;
}

export type ExportStatus =
  | { status: 'requested' }
  | { status: 'expired' }
  | { status: 'ready'; fileUrl: string; expiresAt: string };

// ───────────── Ajuda ─────────────

export type TicketCategory = 'dispute' | 'charger_defect' | 'account' | 'other';
export type TicketStatus = 'open' | 'pending_operator' | 'pending_n2' | 'closed';

export interface Ticket {
  id: string;
  protocol: string;
  category: TicketCategory;
  subject: string;
  body: string;
  sessionId: string | null;
  receiptId: string | null;
  /** Estação do chamado: a da recarga ou a escolhida em "Qual carregador?". */
  stationId: string | null;
  channel: 'app' | 'whatsapp';
  status: TicketStatus;
  slaDueAt: string;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
}

export interface TicketDetail extends Ticket {
  attachments: { id: string; contentType: string; sizeBytes: number; createdAt: string }[];
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface FaqPage extends Page<FaqItem> {
  meta: { cursor: null; whatsappUrl: string | null };
}
