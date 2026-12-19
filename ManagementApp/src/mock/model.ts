/**
 * Estado do backend simulado. Os registros guardam instantes em ms; as rotas (server.ts) montam
 * as respostas no formato da ManagementAPI (src/lib/api/types.ts).
 */
import type {
  AlertKind,
  AlertSeverity,
  AlertStatus,
  CommandName,
  CommandStatus,
  ConnectorStandard,
  ConnectorStatus,
  CurrentType,
  MembershipStatus,
  OcppResult,
  Role,
  SessionState,
  StartChannel,
  StopReason,
} from '@/lib/api/types';

export interface OperatorRec {
  id: string;
  fullName: string;
  email: string;
  role: Role;
  /** Sem autenticador cadastrado o login devolve `enrollment`. */
  mfa: boolean;
  refundLimitCents: number | null;
  /** Vazio = rede inteira (dono, admin, financeiro e atendimento). */
  stationScope: string[];
  /** Síndico ou administradora: vê só este cliente RecarPlug. */
  clientId?: string;
}

/** Cliente RecarPlug dono de estação. */
export interface ClientRec {
  id: string;
  name: string;
  type: string;
}

export interface StationRec {
  id: string;
  name: string;
  address: string;
  clientId: string;
  access: 'public' | 'private';
}

export interface ChargerRec {
  id: string;
  stationId: string;
  ocppId: string;
  online: boolean;
  lastSeenAt: number | null;
  offlineSince: number | null;
  /** normal; timeout = não responde comando; dead = continua offline. */
  behavior: 'normal' | 'timeout' | 'dead';
  /** Reiniciando depois de um Reset: volta a ficar online neste instante. */
  rebootUntil: number | null;
}

export interface ConnectorRec {
  id: string;
  stationId: string;
  chargerId: string;
  ocppConnectorId: number;
  publicCode: string;
  standard: ConnectorStandard;
  current: CurrentType;
  powerW: number;
  status: ConnectorStatus;
  statusUpdatedAt: number;
}

/** Tarifa copiada para a sessão no início (RN-M3-02). */
export interface TariffSnap {
  kwhCents: number;
  minuteCents: number;
  sessionCents: number;
  /** Por minuto parado depois da tolerância. */
  idleCents: number;
  idleGraceSec: number;
  /** 0 = sem teto. */
  idleCapCents: number;
}

export interface VehicleRec {
  fipeCode: string;
  brand: string;
  model: string;
  year: number;
  batteryKwh: number;
}

export interface SessionRec {
  id: string;
  stationId: string;
  connectorId: string;
  chargerId: string;
  driver: { id: string; name: string; cpf: string };
  vehicle: VehicleRec;
  state: SessionState;
  startChannel: StartChannel;
  stopReason: StopReason | null;
  createdAt: number;
  startedAt: number;
  chargingEndedAt: number | null;
  unpluggedAt: number | null;
  /** Encerramento pedido pelo carregador (RemoteStop aceito): fecha neste instante. */
  stopAt: number | null;
  energyWh: number;
  /** Potência agora (0 depois da carga). */
  powerW: number;
  maxPowerW: number;
  /** Só DC informa a bateria. */
  socStartPct: number | null;
  socNowPct: number | null;
  socEndPct: number | null;
  /** DC: carga até este %. */
  socTargetPct: number | null;
  /** AC: carga até esta energia. */
  targetWh: number | null;
  /** Depois do fim da carga, o motorista tira o carro em tantos segundos; null = carro esquecido. */
  unplugAfterSec: number | null;
  tariff: TariffSnap;
  ocppTransactionId: string;
  receiptId: string | null;
}

export interface RefundRec {
  id: string;
  sessionId: string;
  amountCents: number;
  reason: string;
  actorId: string;
  createdAt: number;
}

export interface CommandRec {
  id: string;
  chargerId: string;
  connectorId: string | null;
  sessionId: string | null;
  command: CommandName;
  reason: string;
  actorId: string;
  status: CommandStatus;
  ocppResult: OcppResult | null;
  ocppRequest: Record<string, unknown>;
  ocppResponse: Record<string, unknown> | null;
  retryOf: string | null;
  createdAt: number;
  completedAt: number | null;
  /** Quando o carregador "responde" e qual será a resposta. */
  resolveAt: number;
  outcome: OcppResult;
}

export interface AlertRec {
  id: string;
  kind: AlertKind;
  severity: AlertSeverity;
  status: AlertStatus;
  title: string;
  stationId: string;
  chargerId: string | null;
  connectorId: string | null;
  sessionId: string | null;
  detail: Record<string, unknown>;
  ownerId: string | null;
  assumedAt: number | null;
  conditionClearedAt: number | null;
  resolvedAt: number | null;
  resolvedBy: string | null;
  resolutionNote: string | null;
  createdAt: number;
  lastSeenAt: number;
  dedupeKey: string;
}

export interface MembershipRec {
  id: string;
  clientId: string;
  driver: { id: string; name: string };
  unit: string | null;
  address: string | null;
  status: MembershipStatus;
  requestedAt: number;
  decidedAt: number | null;
  decidedBy: string | null;
  note: string | null;
}

export interface Db {
  operators: OperatorRec[];
  clients: ClientRec[];
  memberships: MembershipRec[];
  stations: StationRec[];
  chargers: ChargerRec[];
  connectors: ConnectorRec[];
  sessions: SessionRec[];
  refunds: RefundRec[];
  commands: CommandRec[];
  alerts: AlertRec[];
  /** Idempotency-Key do estorno: hash do corpo e resposta guardada. */
  idempotency: Record<string, { hash: string; status: number; body: unknown }>;
  lastTick: number;
}

/** Tarifas da rede de demonstração. */
export const TARIFF: Record<CurrentType, TariffSnap> = {
  dc: { kwhCents: 219, minuteCents: 0, sessionCents: 0, idleCents: 100, idleGraceSec: 600, idleCapCents: 6000 },
  ac: { kwhCents: 149, minuteCents: 0, sessionCents: 0, idleCents: 50, idleGraceSec: 900, idleCapCents: 3000 },
};

/** Sem heartbeat por mais que isso abre alerta offline (RN-M2-09). */
export const OFFLINE_ALERT_MS = 5 * 60_000;
