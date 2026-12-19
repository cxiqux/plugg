/**
 * A rede simulada anda sozinha: a cada pedido ao backend, `tick` avança o tempo decorrido.
 * Sessões ganham energia, terminam a carga, ficam paradas e saem; comandos recebem a resposta
 * do carregador; alertas abrem e fecham pelas regras da EF M2 (RN-M2-06 e RN-M2-09) e da API.
 */
import type { AlertKind, AlertSeverity, StopReason } from '@/lib/api/types';

import { OFFLINE_ALERT_MS, TARIFF, type AlertRec, type CommandRec, type Db, type SessionRec } from './model';
import { between, intBetween, pick, uuid7, type Rng } from './rand';
import { DRIVERS, VEHICLES } from './people';

const rng: Rng = Math.random;

export const isActive = (s: SessionRec) => s.state === 'authorizing' || s.state === 'charging' || s.state === 'stopping';

// ───────────── Preço ─────────────

/** Segundos parados depois do fim da carga (até agora, se o carro ainda está lá). */
export function idleSec(s: SessionRec, now: number): number {
  if (!s.chargingEndedAt) return 0;
  return Math.max(0, ((s.unpluggedAt ?? now) - s.chargingEndedAt) / 1000);
}

/** Valores da sessão pela tarifa copiada no início. Falha do carregador não cobra ociosidade (RN-M2-10). */
export function price(s: SessionRec, now: number) {
  const t = s.tariff;
  const energyCents = Math.round((s.energyWh / 1000) * t.kwhCents);
  const chargeSec = ((s.chargingEndedAt ?? s.unpluggedAt ?? now) - s.startedAt) / 1000;
  const timeCents = Math.round((Math.max(0, chargeSec) / 60) * t.minuteCents);
  let idleCents = 0;
  if (s.stopReason !== 'charger_fault') {
    const billable = Math.max(0, idleSec(s, now) - t.idleGraceSec);
    idleCents = Math.floor(billable / 60) * t.idleCents;
    if (t.idleCapCents > 0) idleCents = Math.min(idleCents, t.idleCapCents);
  }
  const amountCents = energyCents + timeCents + t.sessionCents + idleCents;
  return { energyCents, timeCents, idleCents, amountCents, chargeSec: Math.max(0, chargeSec) };
}

// ───────────── Sessões ─────────────

/** Fecha a sessão e libera o conector. */
export function finishSession(db: Db, s: SessionRec, at: number, reason: StopReason) {
  s.state = 'completed';
  s.stopReason = reason;
  s.stopAt = null;
  s.chargingEndedAt ??= at;
  s.unpluggedAt = at;
  s.powerW = 0;
  s.socEndPct = s.socNowPct;
  s.receiptId = uuid7(rng, at);
  const c = db.connectors.find((x) => x.id === s.connectorId);
  if (c && (c.status === 'charging' || c.status === 'suspended_ev' || c.status === 'suspended_evse' || c.status === 'finishing' || c.status === 'preparing')) {
    c.status = 'available';
    c.statusUpdatedAt = at;
  }
}

/** Avança a carga de uma sessão por `dtMs`. */
function advance(db: Db, s: SessionRec, dtMs: number, now: number) {
  if (s.state !== 'charging' || s.chargingEndedAt) return;
  const hours = dtMs / 3_600_000;
  s.energyWh += s.powerW * hours;
  if (s.socStartPct !== null) {
    s.socNowPct = Math.min(100, s.socStartPct + (s.energyWh / 1000 / s.vehicle.batteryKwh) * 100);
    // Acima de 80% o carro pede menos potência.
    const factor = s.socNowPct < 80 ? between(rng, 0.88, 0.98) : between(rng, 0.4, 0.5);
    s.powerW = Math.round(s.maxPowerW * factor);
  }
  const done = s.socTargetPct !== null ? (s.socNowPct ?? 0) >= s.socTargetPct : s.targetWh !== null && s.energyWh >= s.targetWh;
  if (done) {
    s.chargingEndedAt = now;
    s.powerW = 0;
    const c = db.connectors.find((x) => x.id === s.connectorId);
    if (c) {
      c.status = 'suspended_ev';
      c.statusUpdatedAt = now;
    }
  }
}

/** Avança uma sessão ativa: carga, fim da carga, saída do carro ou fechamento pedido pelo carregador. */
export function tickSession(db: Db, s: SessionRec, dtMs: number, now: number) {
  if (!isActive(s)) return;
  if (s.state === 'stopping') {
    if (s.stopAt !== null && s.stopAt <= now) finishSession(db, s, s.stopAt, s.stopReason ?? 'operator');
    return;
  }
  advance(db, s, dtMs, now);
  if (s.chargingEndedAt && s.unplugAfterSec !== null && now >= s.chargingEndedAt + s.unplugAfterSec * 1000) {
    finishSession(db, s, s.chargingEndedAt + s.unplugAfterSec * 1000, 'user');
  }
}

/** Uma recarga nova num conector livre. */
export function startSession(db: Db, connectorId: string, at: number, r: Rng = rng): SessionRec {
  const c = db.connectors.find((x) => x.id === connectorId)!;
  const vehicle = pick(r, c.current === 'dc' ? VEHICLES.filter((v) => v.dc) : VEHICLES);
  const driver = pick(r, DRIVERS);
  const dc = c.current === 'dc';
  const socStart = dc ? intBetween(r, 12, 45) : null;
  const s: SessionRec = {
    id: uuid7(r, at),
    stationId: c.stationId,
    connectorId: c.id,
    chargerId: c.chargerId,
    driver,
    vehicle: { fipeCode: vehicle.fipeCode, brand: vehicle.brand, model: vehicle.model, year: vehicle.year, batteryKwh: vehicle.batteryKwh },
    state: 'charging',
    startChannel: pick(r, ['qr', 'qr', 'qr', 'code', 'map'] as const),
    stopReason: null,
    createdAt: at,
    startedAt: at,
    chargingEndedAt: null,
    unpluggedAt: null,
    stopAt: null,
    energyWh: 0,
    powerW: dc ? Math.round(c.powerW * 0.92) : c.powerW,
    maxPowerW: dc ? Math.min(c.powerW, vehicle.maxDcW) : Math.min(c.powerW, vehicle.maxAcW),
    socStartPct: socStart,
    socNowPct: socStart,
    socEndPct: null,
    socTargetPct: dc ? intBetween(r, 75, 90) : null,
    targetWh: dc ? null : intBetween(r, 9, 22) * 1000,
    unplugAfterSec: intBetween(r, 60, 480),
    tariff: TARIFF[c.current],
    ocppTransactionId: String(intBetween(r, 10_000, 99_999)),
    receiptId: null,
  };
  if (!dc) s.powerW = s.maxPowerW;
  db.sessions.push(s);
  c.status = 'charging';
  c.statusUpdatedAt = at;
  return s;
}

// ───────────── Comandos ─────────────

/** O carregador respondeu (ou o prazo de 15 s passou): grava a resposta e aplica o efeito. */
export function resolveCommand(db: Db, cmd: CommandRec, now: number) {
  const ok = cmd.outcome === 'Accepted';
  cmd.status = ok ? 'succeeded' : 'failed';
  cmd.ocppResult = cmd.outcome;
  cmd.completedAt = cmd.resolveAt;
  cmd.ocppResponse =
    cmd.outcome === 'Accepted'
      ? { status: cmd.command === 'unlock' ? 'Unlocked' : 'Accepted' }
      : cmd.outcome === 'Rejected'
        ? { status: 'Rejected' }
        : cmd.outcome === 'timeout'
          ? { error: 'timeout', message: 'O carregador não respondeu em 15 s' }
          : { error: 'offline', message: 'Carregador desconectado do servidor OCPP' };
  if (!ok) return;

  const charger = db.chargers.find((c) => c.id === cmd.chargerId);
  const connectors = db.connectors.filter((c) => (cmd.connectorId ? c.id === cmd.connectorId : c.chargerId === cmd.chargerId));
  switch (cmd.command) {
    case 'stop': {
      const s = db.sessions.find((x) => x.id === cmd.sessionId);
      if (s && isActive(s)) {
        s.state = 'stopping';
        s.stopReason = 'operator';
        s.stopAt = now + 2_000;
        const c = db.connectors.find((x) => x.id === s.connectorId);
        if (c) {
          c.status = 'finishing';
          c.statusUpdatedAt = now;
        }
      }
      break;
    }
    case 'reset': {
      if (!charger) break;
      for (const s of db.sessions.filter((x) => x.chargerId === charger.id && isActive(x))) finishSession(db, s, now, 'charger_fault');
      charger.online = false;
      charger.offlineSince = now;
      charger.rebootUntil = now + 12_000;
      break;
    }
    case 'unlock': {
      const s = db.sessions.find((x) => x.connectorId === cmd.connectorId && isActive(x));
      // Cabo liberado com o carro já carregado: o motorista sai e a sessão fecha.
      if (s && s.chargingEndedAt) finishSession(db, s, now, 'unplug');
      break;
    }
    case 'unavailable':
      for (const c of connectors) {
        c.status = 'unavailable';
        c.statusUpdatedAt = now;
      }
      break;
    case 'available':
      for (const c of connectors.filter((x) => x.status === 'unavailable')) {
        c.status = 'available';
        c.statusUpdatedAt = now;
      }
      break;
  }
}

// ───────────── Alertas ─────────────

interface Condition {
  key: string;
  kind: AlertKind;
  severity: AlertSeverity;
  title: string;
  stationId: string;
  chargerId: string | null;
  connectorId: string | null;
  sessionId: string | null;
  detail: Record<string, unknown>;
  /** Quando a condição passou do limite (vira o `createdAt` de um alerta novo). */
  since: number;
}

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

function conditions(db: Db, now: number): Condition[] {
  const out: Condition[] = [];
  const stationName = (id: string) => db.stations.find((s) => s.id === id)?.name ?? '';
  for (const c of db.chargers) {
    if (!c.online && c.offlineSince !== null && now - c.offlineSince > OFFLINE_ALERT_MS) {
      out.push({
        key: `offline:${c.id}`,
        kind: 'offline',
        severity: 'critical',
        title: `Carregador ${c.ocppId} offline (${stationName(c.stationId)})`,
        stationId: c.stationId,
        chargerId: c.id,
        connectorId: null,
        sessionId: null,
        detail: { lastSeenAt: iso(c.lastSeenAt), connected: false },
        since: c.offlineSince + OFFLINE_ALERT_MS,
      });
    }
  }
  for (const k of db.connectors) {
    if (k.status === 'faulted') {
      out.push({
        key: `fault:${k.id}`,
        kind: 'fault',
        severity: 'critical',
        title: `Conector ${k.publicCode} em falha (${stationName(k.stationId)})`,
        stationId: k.stationId,
        chargerId: k.chargerId,
        connectorId: k.id,
        sessionId: null,
        detail: { since: iso(k.statusUpdatedAt) },
        since: k.statusUpdatedAt,
      });
    }
  }
  for (const s of db.sessions) {
    if (!isActive(s) || !s.chargingEndedAt) continue;
    const limit = s.chargingEndedAt + s.tariff.idleGraceSec * 1000;
    if (now <= limit) continue;
    const code = db.connectors.find((x) => x.id === s.connectorId)?.publicCode ?? '';
    out.push({
      key: `long_idle:${s.id}`,
      kind: 'long_idle',
      severity: 'high',
      title: `Veículo parado no conector ${code} depois da carga`,
      stationId: s.stationId,
      chargerId: s.chargerId,
      connectorId: s.connectorId,
      sessionId: s.id,
      detail: { chargingEndedAt: iso(s.chargingEndedAt), startedAt: iso(s.startedAt), state: s.state },
      since: limit,
    });
  }
  return out;
}

/**
 * Abre um alerta por condição nova e atualiza os abertos. Condição que sumiu: o alerta não
 * crítico fecha sozinho; o crítico fica aberto, marcado "condição normalizou", até alguém resolver.
 */
export function scanAlerts(db: Db, now: number) {
  const current = conditions(db, now);
  const keys = new Set(current.map((c) => c.key));
  for (const c of current) {
    const open = db.alerts.find((a) => a.dedupeKey === c.key && a.status !== 'resolved');
    if (open) {
      open.lastSeenAt = now;
      open.conditionClearedAt = null;
      open.detail = c.detail;
      continue;
    }
    const createdAt = Math.min(now, c.since);
    const alert: AlertRec = {
      id: uuid7(rng, createdAt),
      kind: c.kind,
      severity: c.severity,
      status: 'open',
      title: c.title,
      stationId: c.stationId,
      chargerId: c.chargerId,
      connectorId: c.connectorId,
      sessionId: c.sessionId,
      detail: c.detail,
      ownerId: null,
      assumedAt: null,
      conditionClearedAt: null,
      resolvedAt: null,
      resolvedBy: null,
      resolutionNote: null,
      createdAt,
      lastSeenAt: now,
      dedupeKey: c.key,
    };
    db.alerts.push(alert);
  }
  for (const a of db.alerts) {
    if (a.status === 'resolved' || keys.has(a.dedupeKey)) continue;
    a.conditionClearedAt ??= now;
    if (a.severity !== 'critical') {
      a.status = 'resolved';
      a.resolvedAt = now;
    }
  }
}

// ───────────── Relógio ─────────────

/** Chance por minuto de um conector livre receber um carro. */
const ARRIVAL_PER_MIN = 0.01;

/** Avança a rede até `now`. */
export function tick(db: Db, now: number) {
  const dt = Math.min(now - db.lastTick, 30 * 60_000);
  if (dt <= 0) return;
  db.lastTick = now;

  for (const c of db.chargers) {
    if (c.rebootUntil !== null && now >= c.rebootUntil) {
      c.rebootUntil = null;
      c.online = true;
      c.offlineSince = null;
      // Reiniciar limpa a falha dos conectores.
      for (const k of db.connectors.filter((x) => x.chargerId === c.id && x.status === 'faulted')) {
        k.status = 'available';
        k.statusUpdatedAt = now;
      }
    }
    if (c.online) c.lastSeenAt = now;
  }

  for (const cmd of db.commands) if (cmd.status === 'pending' && cmd.resolveAt <= now) resolveCommand(db, cmd, now);

  for (const s of db.sessions) tickSession(db, s, dt, now);

  const chance = 1 - Math.pow(1 - ARRIVAL_PER_MIN, dt / 60_000);
  for (const c of db.connectors) {
    const charger = db.chargers.find((x) => x.id === c.chargerId);
    if (c.status !== 'available' || !charger?.online) continue;
    if (db.sessions.some((s) => s.connectorId === c.id && isActive(s))) continue;
    if (rng() < chance) startSession(db, c.id, now);
  }

  scanAlerts(db, now);
}
