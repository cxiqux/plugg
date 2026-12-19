/**
 * Carga inicial da rede de demonstração. Os nomes das estações são os mesmos do banco local do
 * app do motorista (Eletroposto Paulista, Pinheiros e Moema), mais três estações.
 *
 * Cada estação mostra um caso da EF M2:
 * - Paulista: recarga DC em andamento, com a bateria subindo.
 * - Pinheiros: sessão travada (carga acabou, carro parado) com alerta de ocupação longa.
 * - Moema: conector com falha (alerta crítico) e um carregador cujos comandos dão timeout.
 * - Vila Olímpia: conector indisponível há 3 dias; uma carga recém-terminada na tolerância.
 * - Santana: carregador offline há 42 min (alerta crítico assumido pelo operador).
 * - Eldorado: estação movimentada.
 * - Garagem Jardim das Acácias: estação privada de condomínio, com moradores para aprovar.
 */
import type { ConnectorStandard, CurrentType } from '@/lib/api/types';
import { spDayStartIso } from '@/lib/format';

import {
  TARIFF,
  type ChargerRec,
  type ClientRec,
  type ConnectorRec,
  type Db,
  type MembershipRec,
  type OperatorRec,
  type SessionRec,
  type StationRec,
} from './model';
import { DRIVERS, VEHICLES } from './people';
import { between, intBetween, pick, seeded, uuid7, type Rng } from './rand';
import { finishSession, isActive, scanAlerts, startSession, tickSession } from './sim';

const MIN = 60_000;
const HOUR = 60 * MIN;

/** Identificadores fixos: a estação escolhida e o login sobrevivem a recarregar o app. */
const fixedId = (n: number) => `0190a000-0000-7000-8000-${String(n).padStart(12, '0')}`;

export const STATION = {
  paulista: fixedId(1001),
  pinheiros: fixedId(1002),
  moema: fixedId(1003),
  vilaOlimpia: fixedId(1004),
  santana: fixedId(1005),
  eldorado: fixedId(1006),
  acacias: fixedId(1007),
} as const;

const CLIENT = { rede: fixedId(4001), acacias: fixedId(4002) } as const;

const CLIENTS: ClientRec[] = [
  { id: CLIENT.rede, name: 'Rede de demonstração', type: 'eletroposto' },
  { id: CLIENT.acacias, name: 'Condomínio Jardim das Acácias', type: 'condominio' },
];

export const OPERATOR = {
  marina: fixedId(1),
  camila: fixedId(2),
  diego: fixedId(3),
  beatriz: fixedId(4),
  paula: fixedId(5),
  renata: fixedId(6),
} as const;

/** Senha e código de todas as contas da demonstração. */
export const DEMO_PASSWORD = 'local-only';
export const DEMO_TOTP = '000000';

export const DEMO_ACCOUNTS = [
  { email: 'dono@rede.exemplo', label: 'Dono', name: 'Marina Costa' },
  { email: 'gerente@rede.exemplo', label: 'Gerente', name: 'Camila Rocha' },
  { email: 'tecnico@rede.exemplo', label: 'Operador', name: 'Diego Martins' },
  { email: 'sindico@rede.exemplo', label: 'Síndico', name: 'Renata Alves' },
  { email: 'financeiro@rede.exemplo', label: 'Financeiro', name: 'Beatriz Souza' },
  { email: 'convite@rede.exemplo', label: 'Sem autenticador', name: 'Paula Nunes' },
] as const;

const OPERATORS: OperatorRec[] = [
  { id: OPERATOR.marina, fullName: 'Marina Costa', email: 'dono@rede.exemplo', role: 'owner', mfa: true, refundLimitCents: null, stationScope: [] },
  {
    id: OPERATOR.camila,
    fullName: 'Camila Rocha',
    email: 'gerente@rede.exemplo',
    role: 'manager',
    mfa: true,
    refundLimitCents: 2_000,
    stationScope: [STATION.paulista, STATION.pinheiros],
  },
  {
    id: OPERATOR.diego,
    fullName: 'Diego Martins',
    email: 'tecnico@rede.exemplo',
    role: 'tech',
    mfa: true,
    refundLimitCents: 0,
    stationScope: [STATION.paulista, STATION.pinheiros, STATION.santana],
  },
  { id: OPERATOR.beatriz, fullName: 'Beatriz Souza', email: 'financeiro@rede.exemplo', role: 'finance', mfa: true, refundLimitCents: 5_000, stationScope: [] },
  { id: OPERATOR.paula, fullName: 'Paula Nunes', email: 'convite@rede.exemplo', role: 'manager', mfa: false, refundLimitCents: 2_000, stationScope: [STATION.eldorado] },
  {
    id: OPERATOR.renata,
    fullName: 'Renata Alves',
    email: 'sindico@rede.exemplo',
    role: 'manager',
    mfa: true,
    refundLimitCents: 0,
    stationScope: [STATION.acacias],
    clientId: CLIENT.acacias,
  },
];

type ConnSpec = { code: string; standard: ConnectorStandard; current: CurrentType; powerW: number };
type ChargerSpec = { ocppId: string; behavior?: ChargerRec['behavior']; connectors: ConnSpec[] };

const dc = (code: string, powerW: number, standard: ConnectorStandard = 'CCS2'): ConnSpec => ({ code, standard, current: 'dc', powerW });
const ac = (code: string, powerW: number): ConnSpec => ({ code, standard: 'TYPE2', current: 'ac', powerW });

const NETWORK: { id: string; name: string; address: string; condoId?: string; chargers: ChargerSpec[] }[] = [
  {
    id: STATION.paulista,
    name: 'Eletroposto Paulista',
    address: 'Av. Paulista, 1578 · Bela Vista, São Paulo/SP',
    chargers: [
      { ocppId: 'PAU-01', connectors: [dc('PAU1', 60_000), dc('PAU2', 60_000)] },
      { ocppId: 'PAU-02', connectors: [ac('PAU3', 22_000), ac('PAU4', 22_000)] },
    ],
  },
  {
    id: STATION.pinheiros,
    name: 'Eletroposto Pinheiros',
    address: 'R. dos Pinheiros, 870 · Pinheiros, São Paulo/SP',
    chargers: [
      { ocppId: 'PIN-01', connectors: [dc('PIN1', 120_000), dc('PIN2', 120_000)] },
      { ocppId: 'PIN-02', connectors: [ac('PIN3', 7_400)] },
    ],
  },
  {
    id: STATION.moema,
    name: 'Eletroposto Moema',
    address: 'Av. Ibirapuera, 2907 · Moema, São Paulo/SP',
    chargers: [
      { ocppId: 'MOE-01', behavior: 'timeout', connectors: [dc('MOE1', 60_000)] },
      { ocppId: 'MOE-02', connectors: [ac('MOE2', 22_000), ac('MOE3', 22_000)] },
    ],
  },
  {
    id: STATION.vilaOlimpia,
    name: 'Eletroposto Vila Olímpia',
    address: 'R. Funchal, 418 · Vila Olímpia, São Paulo/SP',
    chargers: [{ ocppId: 'VOL-01', connectors: [dc('VOL1', 40_000), ac('VOL2', 22_000)] }],
  },
  {
    id: STATION.santana,
    name: 'Eletroposto Santana',
    address: 'Av. Cruzeiro do Sul, 3200 · Santana, São Paulo/SP',
    chargers: [{ ocppId: 'SAN-01', behavior: 'dead', connectors: [dc('SAN1', 60_000), ac('SAN2', 22_000)] }],
  },
  {
    id: STATION.eldorado,
    name: 'Eletroposto Eldorado',
    address: 'Av. Rebouças, 3970 · Pinheiros, São Paulo/SP',
    chargers: [{ ocppId: 'ELD-01', connectors: [dc('ELD1', 50_000), dc('ELD2', 50_000, 'CHADEMO'), ac('ELD3', 22_000)] }],
  },
  {
    id: STATION.acacias,
    name: 'Garagem Jardim das Acácias',
    address: 'R. das Acácias, 100 · Itaim Bibi, São Paulo/SP',
    condoId: CLIENT.acacias,
    chargers: [{ ocppId: 'ACA-01', connectors: [ac('ACA1', 7_400), ac('ACA2', 7_400)] }],
  },
];

/** Sessões encerradas hoje por estação (ajustado às horas já passadas). */
const HISTORY_WEIGHT: Record<string, number> = {
  [STATION.paulista]: 9,
  [STATION.pinheiros]: 7,
  [STATION.moema]: 4,
  [STATION.vilaOlimpia]: 4,
  [STATION.santana]: 3,
  [STATION.eldorado]: 10,
  [STATION.acacias]: 2,
};

function buildNetwork(now: number) {
  const stations: StationRec[] = [];
  const chargers: ChargerRec[] = [];
  const connectors: ConnectorRec[] = [];
  let chargerN = 2001;
  let connectorN = 3001;
  for (const st of NETWORK) {
    stations.push({ id: st.id, name: st.name, address: st.address, clientId: st.condoId ?? CLIENT.rede, access: st.condoId ? 'private' : 'public' });
    for (const ch of st.chargers) {
      const chargerId = fixedId(chargerN++);
      chargers.push({
        id: chargerId,
        stationId: st.id,
        ocppId: ch.ocppId,
        online: true,
        lastSeenAt: now,
        offlineSince: null,
        behavior: ch.behavior ?? 'normal',
        rebootUntil: null,
      });
      ch.connectors.forEach((cs, i) => {
        connectors.push({
          id: fixedId(connectorN++),
          stationId: st.id,
          chargerId,
          ocppConnectorId: i + 1,
          publicCode: cs.code,
          standard: cs.standard,
          current: cs.current,
          powerW: cs.powerW,
          status: 'available',
          statusUpdatedAt: now - intBetween(seeded(connectorN), 20, 240) * MIN,
        });
      });
    }
  }
  return { stations, chargers, connectors };
}

const vehicle = (model: string) => {
  const v = VEHICLES.find((x) => x.model === model)!;
  return { v, rec: { fipeCode: v.fipeCode, brand: v.brand, model: v.model, year: v.year, batteryKwh: v.batteryKwh } };
};

/** Recarga em andamento que começou `minutesAgo` atrás, simulada minuto a minuto até agora. */
function liveSession(
  db: Db,
  r: Rng,
  now: number,
  code: string,
  opts: { model: string; minutesAgo: number; socStart?: number; socTarget?: number; targetWh?: number; unplugAfterSec?: number | null },
): SessionRec {
  const c = db.connectors.find((x) => x.publicCode === code)!;
  const t0 = now - opts.minutesAgo * MIN;
  const s = startSession(db, c.id, t0, r);
  const { v, rec } = vehicle(opts.model);
  s.vehicle = rec;
  s.maxPowerW = Math.min(c.powerW, c.current === 'dc' ? v.maxDcW : v.maxAcW);
  s.powerW = c.current === 'dc' ? Math.round(s.maxPowerW * 0.92) : s.maxPowerW;
  if (c.current === 'dc') {
    s.socStartPct = opts.socStart ?? 30;
    s.socNowPct = s.socStartPct;
    s.socTargetPct = opts.socTarget ?? 85;
  } else {
    s.targetWh = opts.targetWh ?? 18_000;
  }
  if (opts.unplugAfterSec !== undefined) s.unplugAfterSec = opts.unplugAfterSec;
  for (let t = t0 + MIN; t <= now; t += MIN) {
    tickSession(db, s, MIN, t);
    if (!isActive(s)) break;
  }
  return s;
}

/** Recarga já encerrada hoje. */
function pastSession(
  db: Db,
  r: Rng,
  connector: ConnectorRec,
  startAt: number,
  opts: { chargeMin?: number; idleMin?: number; stopReason?: SessionRec['stopReason'] } = {},
): SessionRec {
  const isDc = connector.current === 'dc';
  const v = pick(r, isDc ? VEHICLES.filter((x) => x.dc) : VEHICLES);
  const chargeMin = opts.chargeMin ?? (isDc ? intBetween(r, 18, 55) : intBetween(r, 50, 150));
  const idleMin = opts.idleMin ?? between(r, 1, 8);
  const power = Math.min(connector.powerW, isDc ? v.maxDcW : v.maxAcW) * (isDc ? between(r, 0.7, 0.85) : 0.95);
  let energyWh = Math.round((power * chargeMin) / 60);
  let socStart: number | null = null;
  let socEnd: number | null = null;
  if (isDc) {
    socStart = intBetween(r, 12, 45);
    energyWh = Math.min(energyWh, Math.round(((95 - socStart) / 100) * v.batteryKwh * 1000));
    socEnd = Math.round(socStart + (energyWh / 1000 / v.batteryKwh) * 100);
  }
  const chargingEndedAt = startAt + chargeMin * MIN;
  const s: SessionRec = {
    id: uuid7(r, startAt),
    stationId: connector.stationId,
    connectorId: connector.id,
    chargerId: connector.chargerId,
    driver: pick(r, DRIVERS),
    vehicle: { fipeCode: v.fipeCode, brand: v.brand, model: v.model, year: v.year, batteryKwh: v.batteryKwh },
    state: 'charging',
    startChannel: pick(r, ['qr', 'qr', 'qr', 'code', 'map'] as const),
    stopReason: null,
    createdAt: startAt,
    startedAt: startAt,
    chargingEndedAt,
    unpluggedAt: null,
    stopAt: null,
    energyWh,
    powerW: 0,
    maxPowerW: power,
    socStartPct: socStart,
    socNowPct: socEnd,
    socEndPct: null,
    socTargetPct: null,
    targetWh: null,
    unplugAfterSec: null,
    tariff: TARIFF[connector.current],
    ocppTransactionId: String(intBetween(r, 10_000, 99_999)),
    receiptId: null,
  };
  db.sessions.push(s);
  // finishSession libera o conector; o estado atual dos conectores é definido depois.
  finishSession(db, s, chargingEndedAt + idleMin * MIN, opts.stopReason ?? pick(r, ['user', 'user', 'user', 'unplug'] as const));
  s.receiptId = uuid7(r, s.unpluggedAt ?? chargingEndedAt);
  return s;
}

function history(db: Db, r: Rng, now: number) {
  const dayStart = new Date(spDayStartIso(new Date(now))).getTime();
  let from = Math.max(dayStart + 6 * HOUR, now - 14 * HOUR);
  if (from > now - 90 * MIN) from = dayStart;
  const until = now - 30 * MIN;
  if (until - from < 60 * MIN) return;
  const hours = (until - from) / HOUR;
  for (const st of db.stations) {
    const conns = db.connectors.filter((c) => c.stationId === st.id);
    const n = Math.max(1, Math.round((HISTORY_WEIGHT[st.id] ?? 3) * Math.min(1, hours / 10)));
    for (let i = 0; i < n; i++) {
      const c = pick(r, conns);
      const latestStart = until - (c.current === 'dc' ? 70 : 160) * MIN;
      if (latestStart <= from) continue;
      pastSession(db, r, c, between(r, from, latestStart));
    }
  }

  // Casos para o estorno: ociosidade cobrada em Pinheiros e um estorno parcial em Paulista.
  const pin1 = db.connectors.find((c) => c.publicCode === 'PIN1')!;
  pastSession(db, r, pin1, now - 3 * HOUR, { chargeMin: 32, idleMin: 26, stopReason: 'user' });
  const pau2 = db.connectors.find((c) => c.publicCode === 'PAU2')!;
  const refunded = pastSession(db, r, pau2, now - 4 * HOUR, { chargeMin: 40, idleMin: 22, stopReason: 'unplug' });
  db.refunds.push({
    id: uuid7(r, now - 2 * HOUR),
    sessionId: refunded.id,
    amountCents: 500,
    reason: 'Ociosidade cobrada durante queda de energia no local',
    actorId: OPERATOR.marina,
    createdAt: now - 2 * HOUR,
  });
  // Moema: a recarga que caiu quando o conector entrou em falha.
  const moe2 = db.connectors.find((c) => c.publicCode === 'MOE2')!;
  pastSession(db, r, moe2, now - 95 * MIN - 47 * MIN, { chargeMin: 47, idleMin: 0, stopReason: 'charger_fault' });
}

/** Moradores do condomínio: dois pedidos novos, dois aprovados e um recusado. */
function memberships(now: number): MembershipRec[] {
  const address = 'R. das Acácias, 100 - Itaim Bibi - São Paulo - SP';
  const rec = (n: number, driver: number, unit: string | null, requestedAt: number, decided: Partial<MembershipRec> = {}): MembershipRec => ({
    id: fixedId(5000 + n),
    clientId: CLIENT.acacias,
    driver: { id: DRIVERS[driver]!.id, name: DRIVERS[driver]!.name },
    unit,
    address,
    status: 'requested',
    requestedAt,
    decidedAt: null,
    decidedBy: null,
    note: null,
    ...decided,
  });
  const by = (decidedAt: number): Partial<MembershipRec> => ({ decidedAt, decidedBy: OPERATOR.renata });
  return [
    rec(5, 0, '34A', now - 25 * MIN),
    rec(4, 5, '112B', now - 5 * HOUR),
    rec(3, 8, '99C', now - 50 * HOUR, { ...by(now - 46 * HOUR), status: 'rejected', note: 'A unidade informada não existe' }),
    rec(2, 10, '21A', now - 9 * 24 * HOUR, { ...by(now - 9 * 24 * HOUR + 2 * HOUR), status: 'approved' }),
    rec(1, 14, '73B', now - 20 * 24 * HOUR, { ...by(now - 19 * 24 * HOUR), status: 'approved' }),
  ];
}

/** Rede de demonstração no instante `now`. */
export function seed(now = Date.now()): Db {
  const r = seeded(20261127);
  const net = buildNetwork(now);
  const db: Db = {
    operators: OPERATORS.map((o) => ({ ...o, stationScope: [...o.stationScope] })),
    clients: CLIENTS,
    memberships: memberships(now),
    ...net,
    sessions: [],
    refunds: [],
    commands: [],
    alerts: [],
    idempotency: {},
    lastTick: now,
  };

  history(db, r, now);

  const conn = (code: string) => db.connectors.find((c) => c.publicCode === code)!;
  const charger = (ocppId: string) => db.chargers.find((c) => c.ocppId === ocppId)!;

  // Estado atual dos conectores.
  conn('MOE2').status = 'faulted';
  conn('MOE2').statusUpdatedAt = now - 95 * MIN;
  conn('VOL2').status = 'unavailable';
  conn('VOL2').statusUpdatedAt = now - 3 * 24 * HOUR;
  const san = charger('SAN-01');
  san.online = false;
  san.offlineSince = now - 42 * MIN;
  san.lastSeenAt = now - 42 * MIN;

  // Recargas em andamento.
  liveSession(db, r, now, 'PAU1', { model: 'Dolphin', minutesAgo: 18, socStart: 32, socTarget: 85 });
  liveSession(db, r, now, 'PAU3', { model: 'Kwid E-Tech', minutesAgo: 52, targetWh: 20_000 });
  liveSession(db, r, now, 'PIN1', { model: 'Seal', minutesAgo: 9, socStart: 21, socTarget: 80 });
  // Sessão travada: a carga acabou há 38 min e o carro continua no conector.
  liveSession(db, r, now, 'PIN2', { model: 'EX30', minutesAgo: 72, socStart: 18, socTarget: 84, unplugAfterSec: null });
  liveSession(db, r, now, 'ELD1', { model: 'Ora 03', minutesAgo: 25, socStart: 40, socTarget: 88 });
  liveSession(db, r, now, 'ELD3', { model: 'Song Plus DM-i', minutesAgo: 70, targetWh: 17_000 });
  // Acabou de carregar: parado, ainda na tolerância.
  liveSession(db, r, now, 'VOL1', { model: 'e-2008', minutesAgo: 30, socStart: 35, socTarget: 70, unplugAfterSec: 9 * 60 });

  // Comandos de antes.
  const pin = charger('PIN-01');
  db.commands.push({
    id: uuid7(r, now - 2 * HOUR),
    chargerId: pin.id,
    connectorId: conn('PIN2').id,
    sessionId: null,
    command: 'unlock',
    reason: 'Cabo preso, motorista pediu ajuda no local',
    actorId: OPERATOR.camila,
    status: 'succeeded',
    ocppResult: 'Accepted',
    ocppRequest: { action: 'UnlockConnector', connectorId: 2 },
    ocppResponse: { status: 'Unlocked' },
    retryOf: null,
    createdAt: now - 2 * HOUR,
    completedAt: now - 2 * HOUR + 1_800,
    resolveAt: now - 2 * HOUR + 1_800,
    outcome: 'Accepted',
  });
  const moe = charger('MOE-01');
  db.commands.push({
    id: uuid7(r, now - 50 * MIN),
    chargerId: moe.id,
    connectorId: null,
    sessionId: null,
    command: 'reset',
    reason: 'Carregador não inicia recarga pelo app',
    actorId: OPERATOR.marina,
    status: 'failed',
    ocppResult: 'timeout',
    ocppRequest: { action: 'Reset', type: 'Soft' },
    ocppResponse: { error: 'timeout', message: 'O carregador não respondeu em 15 s' },
    retryOf: null,
    createdAt: now - 50 * MIN,
    completedAt: now - 50 * MIN + 15_000,
    resolveAt: now - 50 * MIN + 15_000,
    outcome: 'timeout',
  });

  // Alertas: os atuais saem da varredura; os resolvidos de hoje entram à mão.
  scanAlerts(db, now);
  const sanAlert = db.alerts.find((a) => a.dedupeKey === `offline:${san.id}`);
  if (sanAlert) {
    sanAlert.status = 'assumed';
    sanAlert.ownerId = OPERATOR.diego;
    sanAlert.assumedAt = now - 20 * MIN;
  }
  const eld = charger('ELD-01');
  db.alerts.push({
    id: uuid7(r, now - 200 * MIN),
    kind: 'offline',
    severity: 'critical',
    status: 'resolved',
    title: 'Carregador ELD-01 offline (Eletroposto Eldorado)',
    stationId: STATION.eldorado,
    chargerId: eld.id,
    connectorId: null,
    sessionId: null,
    detail: { lastSeenAt: new Date(now - 205 * MIN).toISOString(), connected: false },
    ownerId: OPERATOR.marina,
    assumedAt: now - 195 * MIN,
    conditionClearedAt: now - 185 * MIN,
    resolvedAt: now - 180 * MIN,
    resolvedBy: OPERATOR.marina,
    resolutionNote: 'Disjuntor do quadro religado no local',
    createdAt: now - 200 * MIN,
    lastSeenAt: now - 185 * MIN,
    dedupeKey: `offline:${eld.id}:old`,
  });
  db.alerts.push({
    id: uuid7(r, now - 130 * MIN),
    kind: 'long_idle',
    severity: 'high',
    status: 'resolved',
    title: 'Veículo parado no conector PAU2 depois da carga',
    stationId: STATION.paulista,
    chargerId: conn('PAU2').chargerId,
    connectorId: conn('PAU2').id,
    sessionId: null,
    detail: {},
    ownerId: null,
    assumedAt: null,
    conditionClearedAt: now - 115 * MIN,
    resolvedAt: now - 115 * MIN,
    resolvedBy: null,
    resolutionNote: null,
    createdAt: now - 130 * MIN,
    lastSeenAt: now - 115 * MIN,
    dedupeKey: `long_idle:old:${conn('PAU2').id}`,
  });

  return db;
}
