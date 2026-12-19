/**
 * Backend simulado da ManagementAPI para a demonstração do app de gestão.
 *
 * Mesmas rotas, formatos de resposta e códigos de erro da API real (origin/dev), lidos em
 * `ManagementAPI/src/modules/*\/routes.ts`. O cliente (`src/lib/api/client.ts`) chama `handle` no
 * lugar do `fetch` enquanto `EXPO_PUBLIC_API_URL` não estiver definido; as telas não sabem a diferença.
 *
 * O estado fica na memória: recarregar o app ou `resetMock()` voltam à carga inicial.
 */
import type {
  Alert,
  AuthSession,
  Command,
  CommandAccepted,
  CommandName,
  Connector,
  ConnectorBuckets,
  LinkedClient,
  Me,
  Membership,
  MembershipAction,
  MembershipPage,
  MembershipStatus,
  NetworkOverview,
  OperatorStation,
  OperatorSummary,
  Page,
  Permission,
  RefundResult,
  Role,
  Session,
  SessionDetail,
  StationAccess,
  StationLive,
  StationOverview,
} from '@/lib/api/types';
import { spDayStartIso } from '@/lib/format';

import { OFFLINE_ALERT_MS, type AlertRec, type CommandRec, type ConnectorRec, type Db, type MembershipRec, type OperatorRec, type SessionRec, type StationRec } from './model';
import { between, uuid7 } from './rand';
import { DEMO_PASSWORD, DEMO_TOTP, seed } from './seed';
import { idleSec, isActive, price, tick } from './sim';

export interface MockRequest {
  method: string;
  /** Caminho com a query string, como vai para a API. */
  path: string;
  headers: Record<string, string>;
  body?: unknown;
}

export interface MockResponse {
  status: number;
  body: unknown;
}

class Problem extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    public readonly detail: string,
    public readonly extra: Record<string, unknown> = {},
  ) {
    super(detail);
  }
}

const validation = (field: string, message: string) => new Problem(400, 'validation_error', 'Dados inválidos', { errors: [{ field, message }] });

let db: Db = seed();
let latency: [number, number] | null = [120, 380];

/** Volta a rede de demonstração ao estado inicial. */
export function resetMock() {
  db = seed();
}

/** Atraso de rede simulado (null = sem atraso, para scripts). */
export function setMockLatency(range: [number, number] | null) {
  latency = range;
}

// ───────────── Acesso ─────────────

const ALL: Permission[] = [
  'live.read', 'sessions.read', 'alerts.read', 'alerts.manage', 'commands.send', 'monitor.read', 'ocpp_logs.read',
  'refunds.create', 'refunds.approve', 'network.manage', 'tariffs.draft', 'tariffs.approve', 'users.manage',
  'branding.manage', 'finance.read', 'finance.manage', 'drivers.read', 'drivers.block', 'drivers.document',
  'tickets.read', 'tickets.manage', 'dashboard.read', 'reports.export', 'clients.read', 'clients.manage', 'residents.manage',
];

/** Matriz de `ManagementAPI/src/domain/permissions.ts`. */
const PERMISSIONS: Record<Role, Permission[]> = {
  owner: ALL,
  admin: ALL,
  manager: ['live.read', 'sessions.read', 'alerts.read', 'alerts.manage', 'commands.send', 'monitor.read', 'ocpp_logs.read', 'refunds.create', 'dashboard.read', 'tickets.read', 'reports.export', 'clients.read', 'residents.manage'],
  tech: ['live.read', 'sessions.read', 'alerts.read', 'alerts.manage', 'commands.send', 'monitor.read', 'ocpp_logs.read'],
  finance: ['live.read', 'sessions.read', 'refunds.create', 'finance.read', 'finance.manage', 'drivers.read', 'dashboard.read', 'reports.export', 'tariffs.draft', 'clients.read'],
  support: ['live.read', 'sessions.read', 'alerts.read', 'refunds.create', 'tickets.read', 'tickets.manage', 'drivers.read', 'drivers.block'],
};

/** Usuário de cliente (síndico, administradora) fica só com estas. */
const CLIENT_USER: Permission[] = [
  'live.read', 'sessions.read', 'alerts.read', 'alerts.manage', 'commands.send', 'monitor.read', 'dashboard.read', 'reports.export', 'clients.read', 'residents.manage',
];
const permissionsOf = (op: OperatorRec) => PERMISSIONS[op.role].filter((p) => !op.clientId || CLIENT_USER.includes(p));

const networkWide = (role: Role) => role !== 'manager' && role !== 'tech';

function summary(op: OperatorRec): OperatorSummary {
  const wide = networkWide(op.role);
  return { id: op.id, fullName: op.fullName, email: op.email, role: op.role, networkWide: wide, stationScope: wide ? [] : [...op.stationScope] };
}

function linkedClient(op: OperatorRec): LinkedClient | null {
  return db.clients.find((c) => c.id === op.clientId) ?? null;
}

const rand = () => Math.random().toString(36).slice(2, 10);

function issue(op: OperatorRec): AuthSession {
  return {
    accessToken: `mock.${op.id}.${rand()}`,
    refreshToken: `mockr.${op.id}.${rand()}`,
    expiresIn: 300,
    idleTimeoutSec: 900,
    operator: summary(op),
    permissions: permissionsOf(op),
    client: linkedClient(op),
  };
}

/** Bearer `mock.<operatorId>.<x>`, como um JWT com `sub`. */
function operatorOf(req: MockRequest, ...perms: Permission[]): OperatorRec {
  const h = req.headers.authorization ?? req.headers.Authorization ?? '';
  const m = /^Bearer mock\.([^.]+)\./.exec(h);
  const op = m ? db.operators.find((o) => o.id === m[1]) : undefined;
  if (!op) throw new Problem(401, 'unauthorized', 'Não autenticado');
  for (const p of perms) if (!permissionsOf(op).includes(p)) throw new Problem(403, 'forbidden', 'Acesso negado');
  return op;
}

const inScope = (op: OperatorRec, stationId: string) => networkWide(op.role) || op.stationScope.includes(stationId);

function assertStation(op: OperatorRec, stationId: string) {
  if (!inScope(op, stationId)) throw new Problem(403, 'out_of_scope', 'Estação fora do seu escopo');
}

/** Clientes que o operador vê: todos, o dele, ou (gerente da rede) os que têm todas as estações no escopo. */
function visibleClients(op: OperatorRec): string[] {
  if (op.clientId) return [op.clientId];
  return db.clients
    .filter((c) => {
      const own = db.stations.filter((s) => s.clientId === c.id);
      return networkWide(op.role) || (own.length > 0 && own.every((s) => inScope(op, s.id)));
    })
    .map((c) => c.id);
}

// ───────────── Visões (formato da API) ─────────────

const iso = (ms: number | null | undefined) => (ms === null || ms === undefined ? null : new Date(ms).toISOString());
const opName = (id: string | null) => (id ? (db.operators.find((o) => o.id === id)?.fullName ?? null) : null);
const ref = (id: string | null) => (id ? { id, name: opName(id) } : null);

function connectorView(c: ConnectorRec): Connector {
  const ch = db.chargers.find((x) => x.id === c.chargerId)!;
  return {
    id: c.id,
    stationId: c.stationId,
    chargerId: c.chargerId,
    publicCode: c.publicCode,
    standard: c.standard,
    current: c.current,
    powerW: c.powerW,
    status: c.status,
    statusUpdatedAt: iso(c.statusUpdatedAt),
    ocppConnectorId: c.ocppConnectorId,
    charger: { ocppId: ch.ocppId, online: ch.online, lastSeenAt: iso(ch.lastSeenAt), offlineSince: iso(ch.offlineSince) },
  };
}

/** Apelido da API: últimos 6 hex do id + o carro. */
const nickname = (s: SessionRec) => `#${s.id.replace(/-/g, '').slice(-6).toUpperCase()} · ${s.vehicle.brand} ${s.vehicle.model}`;

const maskCpf = (cpf: string) => `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**`;

function sessionView(s: SessionRec, op: OperatorRec, now: number): Session {
  const p = price(s, now);
  const c = db.connectors.find((x) => x.id === s.connectorId)!;
  const active = isActive(s);
  const round = (v: number | null) => (v === null ? null : Math.round(v));
  return {
    sessionId: s.id,
    nickname: nickname(s),
    state: s.state,
    stationId: s.stationId,
    stationName: db.stations.find((x) => x.id === s.stationId)?.name ?? '',
    connectorId: s.connectorId,
    connectorCode: c.publicCode,
    connectorStandard: c.standard,
    chargerId: s.chargerId,
    // Operador só recebe o apelido (a API manda null). O app não mostra o motorista para ninguém.
    driver: op.role === 'tech' ? null : { id: s.driver.id, name: s.driver.name, document: maskCpf(s.driver.cpf) },
    vehicle: { fipeCode: s.vehicle.fipeCode, brand: s.vehicle.brand, model: s.vehicle.model, year: s.vehicle.year },
    startChannel: s.startChannel,
    stopReason: s.stopReason,
    failureReason: null,
    socStartPct: round(s.socStartPct),
    socNowPct: round(s.socNowPct),
    socEndPct: round(s.socEndPct),
    energyWh: Math.round(s.energyWh),
    powerW: active ? Math.round(s.powerW) : 0,
    startedAt: iso(s.startedAt),
    chargingEndedAt: iso(s.chargingEndedAt),
    unpluggedAt: iso(s.unpluggedAt),
    chargeDurationSec: Math.round(p.chargeSec),
    idleDurationSec: Math.round(idleSec(s, now)),
    dwellSec: Math.round(((s.unpluggedAt ?? now) - s.startedAt) / 1000),
    energyCents: p.energyCents,
    timeCents: p.timeCents,
    idleCents: p.idleCents,
    discountCents: 0,
    amountCents: p.amountCents,
    payMethod: 'wallet',
    cardBrand: null,
    ocppTransactionId: s.ocppTransactionId,
    receiptId: s.receiptId,
    createdAt: iso(s.createdAt)!,
  };
}

function commandView(cmd: CommandRec): Command {
  return {
    commandId: cmd.id,
    chargerId: cmd.chargerId,
    connectorId: cmd.connectorId,
    sessionId: cmd.sessionId,
    command: cmd.command,
    reason: cmd.reason,
    actor: ref(cmd.actorId),
    status: cmd.status,
    ocppResult: cmd.ocppResult,
    ocppRequest: cmd.ocppRequest,
    ocppResponse: cmd.ocppResponse,
    retryOf: cmd.retryOf,
    createdAt: iso(cmd.createdAt)!,
    completedAt: iso(cmd.completedAt),
    canRetry: cmd.status === 'failed',
  };
}

function alertView(a: AlertRec, now: number, withStation = true): Alert {
  return {
    id: a.id,
    kind: a.kind,
    severity: a.severity,
    status: a.status,
    title: a.title,
    stationId: a.stationId,
    stationName: withStation ? (db.stations.find((s) => s.id === a.stationId)?.name ?? null) : null,
    chargerId: a.chargerId,
    connectorId: a.connectorId,
    sessionId: a.sessionId,
    detail: a.detail,
    owner: ref(a.ownerId),
    assumedAt: iso(a.assumedAt),
    conditionCleared: a.conditionClearedAt !== null,
    resolvedAt: iso(a.resolvedAt),
    resolutionNote: a.resolutionNote,
    createdAt: iso(a.createdAt)!,
    lastSeenAt: iso(a.lastSeenAt)!,
    ageSec: Math.round((now - a.createdAt) / 1000),
  };
}

const accessView = (s: StationRec): StationAccess => ({ access: s.access, clientName: db.clients.find((c) => c.id === s.clientId)?.name ?? null });

function membershipView(m: MembershipRec): Membership {
  return {
    id: m.id,
    status: m.status,
    driver: m.driver,
    client: { id: m.clientId, name: db.clients.find((c) => c.id === m.clientId)?.name ?? '' },
    unit: m.unit,
    address: m.address,
    requestedAt: iso(m.requestedAt)!,
    decidedAt: iso(m.decidedAt),
    decidedBy: ref(m.decidedBy),
    note: m.note,
  };
}

const page = <T>(data: T[]): Page<T> => ({ data, meta: { cursor: null } });

const refundedCents = (sessionId: string) => db.refunds.filter((r) => r.sessionId === sessionId).reduce((sum, r) => sum + r.amountCents, 0);

// ───────────── Rotas ─────────────

type Ctx = { req: MockRequest; params: string[]; query: Record<string, string>; body: Record<string, unknown>; now: number };
type Handler = (ctx: Ctx) => MockResponse;

const ok = (body: unknown, status = 200): MockResponse => ({ status, body });
const str = (v: unknown) => (typeof v === 'string' ? v : '');

const CLOSED: MembershipStatus[] = ['rejected', 'revoked', 'cancelled'];

/** De qual status sai e para qual vai cada decisão (`MEMBERSHIP_RULES` da API). */
const MEMBERSHIP_RULES: Record<MembershipAction, { from: MembershipStatus; to: MembershipStatus }> = {
  approve: { from: 'requested', to: 'approved' },
  reject: { from: 'requested', to: 'rejected' },
  revoke: { from: 'approved', to: 'revoked' },
};

const SEVERITY_RANK = { critical: 0, high: 1, info: 2 } as const;

const routes: [string, RegExp, Handler][] = [
  [
    'POST',
    /^\/v1\/operator\/auth\/login$/,
    ({ body }) => {
      const email = str(body.email).trim().toLowerCase();
      const op = db.operators.find((o) => o.email === email);
      if (!op || str(body.password) !== DEMO_PASSWORD) throw new Problem(401, 'invalid_credentials', 'E-mail ou senha incorretos');
      if (!op.mfa) {
        return ok({
          enrollment: {
            enrollmentToken: `enroll.${op.id}`,
            otpauthUrl: `otpauth://totp/RECARPLUG:${op.email}?secret=JBSWY3DPEHPK3PXP&issuer=RECARPLUG`,
            secret: 'JBSWY3DPEHPK3PXP',
            expiresInSec: 600,
          },
        });
      }
      const totp = str(body.totp);
      if (!totp) throw new Problem(401, 'totp_required', 'Informe o código do autenticador');
      if (totp !== DEMO_TOTP) throw new Problem(401, 'invalid_credentials', 'E-mail ou senha incorretos');
      return ok(issue(op));
    },
  ],
  [
    'POST',
    /^\/v1\/operator\/auth\/refresh$/,
    ({ body }) => {
      const m = /^mockr\.([^.]+)\./.exec(str(body.refreshToken));
      const op = m ? db.operators.find((o) => o.id === m[1]) : undefined;
      if (!op) throw new Problem(401, 'unauthorized', 'Refresh inválido');
      return ok(issue(op));
    },
  ],
  ['POST', /^\/v1\/operator\/auth\/logout$/, () => ({ status: 204, body: null })],
  // Simulado: não manda e-mail; responde como a API (202 sempre).
  ['POST', /^\/v1\/operator\/auth\/password\/forgot$/, () => ({ status: 202, body: { ok: true } })],
  [
    'GET',
    /^\/v1\/operator\/me$/,
    ({ req }) => {
      const op = operatorOf(req);
      const me: Me = {
        ...summary(op),
        refundLimitCents: op.refundLimitCents,
        network: { network: 'rede-demo', name: 'Rede de demonstração' },
        permissions: permissionsOf(op),
        idleTimeoutSec: 900,
        client: linkedClient(op),
      };
      return ok(me);
    },
  ],
  [
    'GET',
    /^\/v1\/operator\/stations$/,
    ({ req }) => {
      const op = operatorOf(req, 'live.read');
      const data: OperatorStation[] = db.stations
        .filter((s) => inScope(op, s.id))
        .map((s) => {
          const counts = { total: 0, available: 0, busy: 0, down: 0 };
          for (const c of db.connectors.filter((x) => x.stationId === s.id)) {
            counts.total++;
            const online = db.chargers.find((x) => x.id === c.chargerId)?.online ?? false;
            if (!online || c.status === 'faulted' || c.status === 'unavailable') counts.down++;
            else if (c.status === 'available' || c.status === 'preparing') counts.available++;
            else if (c.status !== 'reserved') counts.busy++;
          }
          const openAlerts = db.alerts.filter((a) => a.stationId === s.id && a.status !== 'resolved').length;
          return { id: s.id, name: s.name, address: s.address, ...accessView(s), connectors: counts, openAlerts };
        });
      return ok(page(data));
    },
  ],
  [
    'GET',
    /^\/v1\/operator\/overview$/,
    ({ req, now }) => {
      const op = operatorOf(req, 'live.read');
      const since = new Date(spDayStartIso(new Date(now))).getTime();
      const spHour = (ms: number) => new Date(ms - 3 * 3_600_000).getUTCHours();
      const nowHour = spHour(now);
      const today = db.sessions.filter((s) => inScope(op, s.stationId) && s.createdAt >= since && s.state !== 'failed');
      const startHour = Math.min(nowHour, Math.max(0, nowHour - 3), ...today.map((s) => spHour(s.createdAt)));
      const values = Array.from({ length: nowHour - startHour + 1 }, () => 0);
      for (const s of today) values[spHour(s.createdAt) - startHour]! += price(s, now).amountCents;

      const stations: StationOverview[] = db.stations
        .filter((s) => inScope(op, s.id))
        .map((st) => {
          const connectors: ConnectorBuckets = { total: 0, charging: 0, available: 0, down: 0 };
          const chargerIds = new Set<string>();
          for (const c of db.connectors.filter((x) => x.stationId === st.id)) {
            connectors.total++;
            chargerIds.add(c.chargerId);
            const online = db.chargers.find((x) => x.id === c.chargerId)?.online ?? false;
            if (!online || c.status === 'faulted' || c.status === 'unavailable') connectors.down++;
            else if (c.status === 'available' || c.status === 'preparing') connectors.available++;
            else if (c.status !== 'reserved') connectors.charging++;
          }
          const chargers = db.chargers.filter((x) => chargerIds.has(x.id));
          const up = chargers.filter((x) => x.online).length;
          const mine = today.filter((s) => s.stationId === st.id);
          const alerts = db.alerts.filter((a) => a.stationId === st.id && a.status !== 'resolved');
          return {
            id: st.id,
            name: st.name,
            address: st.address,
            ...accessView(st),
            online: !chargers.length || up === 0 ? 'none' : up < chargers.length ? 'partial' : 'all',
            connectors,
            day: {
              sessions: mine.length,
              energyWh: Math.round(mine.reduce((sum, s) => sum + s.energyWh, 0)),
              amountCents: mine.reduce((sum, s) => sum + price(s, now).amountCents, 0),
            },
            openAlerts: alerts.length,
            criticalUnowned: alerts.filter((a) => a.severity === 'critical' && a.status === 'open').length,
          };
        });
      const sum = (f: (s: StationOverview) => number) => stations.reduce((t, s) => t + f(s), 0);
      const overview: NetworkOverview = {
        day: {
          sessions: sum((s) => s.day.sessions),
          energyWh: sum((s) => s.day.energyWh),
          amountCents: sum((s) => s.day.amountCents),
          since: new Date(since).toISOString(),
        },
        hourly: { startHour, values },
        connectors: {
          total: sum((s) => s.connectors.total),
          charging: sum((s) => s.connectors.charging),
          available: sum((s) => s.connectors.available),
          down: sum((s) => s.connectors.down),
        },
        alerts: { open: sum((s) => s.openAlerts), criticalUnowned: sum((s) => s.criticalUnowned) },
        stations,
      };
      return ok(overview);
    },
  ],
  [
    'GET',
    /^\/v1\/operator\/stations\/([^/]+)\/live$/,
    ({ req, params, now }) => {
      const op = operatorOf(req, 'live.read');
      const st = db.stations.find((s) => s.id === params[0]);
      if (!st) throw new Problem(404, 'not_found', 'Estação não encontrada');
      assertStation(op, st.id);
      const since = new Date(spDayStartIso(new Date(now))).getTime();
      const today = db.sessions.filter((s) => s.stationId === st.id && s.createdAt >= since);
      const live: StationLive = {
        station: { id: st.id, name: st.name, address: st.address, ...accessView(st) },
        connectors: db.connectors
          .filter((c) => c.stationId === st.id)
          .map((c) => {
            const s = db.sessions.find((x) => x.connectorId === c.id && isActive(x));
            return { ...connectorView(c), session: s ? sessionView(s, op, now) : null };
          }),
        day: {
          sessions: today.length,
          energyWh: Math.round(today.reduce((sum, s) => sum + s.energyWh, 0)),
          amountCents: today.reduce((sum, s) => sum + price(s, now).amountCents, 0),
          since: new Date(since).toISOString(),
        },
        openAlerts: db.alerts.filter((a) => a.stationId === st.id && a.status !== 'resolved').length,
        refreshAfterSec: 15,
      };
      return ok(live);
    },
  ],
  [
    'GET',
    /^\/v1\/(?:operator|manage)\/alerts$/,
    ({ req, query, now }) => {
      const op = operatorOf(req, 'alerts.read');
      if (query.stationId) assertStation(op, query.stationId);
      const status = query.status || 'active';
      const list = db.alerts
        .filter((a) => inScope(op, a.stationId))
        .filter((a) => (status === 'active' ? a.status !== 'resolved' : a.status === status))
        .filter((a) => !query.severity || a.severity === query.severity)
        .filter((a) => !query.stationId || a.stationId === query.stationId)
        .sort((a, b) =>
          status === 'resolved'
            ? (b.resolvedAt ?? 0) - (a.resolvedAt ?? 0)
            : SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || a.createdAt - b.createdAt,
        )
        .slice(0, Math.min(100, Number(query.limit) || 100));
      return ok(page(list.map((a) => alertView(a, now))));
    },
  ],
  [
    'POST',
    /^\/v1\/(?:operator|manage)\/alerts\/([^/]+)\/assume$/,
    ({ req, params, now }) => {
      const op = operatorOf(req, 'alerts.manage');
      const a = db.alerts.find((x) => x.id === params[0]);
      if (!a || !inScope(op, a.stationId)) throw new Problem(404, 'not_found', 'Alerta não encontrado');
      if (a.status === 'resolved') throw new Problem(409, 'alert_resolved', 'Alerta já resolvido');
      a.status = 'assumed';
      a.ownerId = op.id;
      a.assumedAt = now;
      return ok(alertView(a, now, false));
    },
  ],
  [
    'POST',
    /^\/v1\/(?:operator|manage)\/alerts\/([^/]+)\/resolve$/,
    ({ req, params, body, now }) => {
      const op = operatorOf(req, 'alerts.manage');
      const note = str(body.note).trim();
      if (note.length < 3) throw validation('note', 'Use pelo menos 3 caracteres');
      const a = db.alerts.find((x) => x.id === params[0]);
      if (!a || !inScope(op, a.stationId)) throw new Problem(404, 'not_found', 'Alerta não encontrado');
      if (a.status === 'resolved') throw new Problem(409, 'alert_resolved', 'Alerta já resolvido');
      a.status = 'resolved';
      a.resolvedAt = now;
      a.resolvedBy = op.id;
      a.resolutionNote = note;
      a.ownerId ??= op.id;
      a.assumedAt ??= now;
      return ok(alertView(a, now, false));
    },
  ],
  [
    'GET',
    /^\/v1\/(?:operator|manage)\/memberships$/,
    ({ req, query }) => {
      const op = operatorOf(req, 'residents.manage');
      const mine = db.memberships.filter((m) => visibleClients(op).includes(m.clientId));
      const data = mine
        .filter((m) => !query.status || (query.status === 'closed' ? CLOSED.includes(m.status) : m.status === query.status))
        .filter((m) => !query.clientId || m.clientId === query.clientId)
        .sort((a, b) => b.requestedAt - a.requestedAt)
        .slice(0, Math.min(100, Number(query.limit) || 20));
      const body: MembershipPage = { data: data.map(membershipView), meta: { cursor: null, pending: mine.filter((m) => m.status === 'requested').length } };
      return ok(body);
    },
  ],
  [
    'POST',
    /^\/v1\/(?:operator|manage)\/memberships\/([^/]+)\/(approve|reject|revoke)$/,
    ({ req, params, body, now }) => {
      const op = operatorOf(req, 'residents.manage');
      const action = params[1] as MembershipAction;
      const reason = str(body.reason).trim();
      if (action !== 'approve' && reason.length < 8) throw validation('reason', 'Use pelo menos 8 caracteres');
      if (reason.length > 300) throw validation('reason', 'Use no máximo 300 caracteres');
      const m = db.memberships.find((x) => x.id === params[0]);
      if (!m || !visibleClients(op).includes(m.clientId)) throw new Problem(404, 'not_found', 'Pedido de morador não encontrado');
      const { from, to } = MEMBERSHIP_RULES[action];
      if (m.status !== from) throw new Problem(409, 'membership_closed', 'Este pedido já foi decidido ou cancelado', { status: m.status });
      m.status = to;
      m.decidedAt = now;
      m.decidedBy = op.id;
      m.note = reason || null;
      return ok(membershipView(m));
    },
  ],
  [
    'POST',
    /^\/v1\/(?:operator|manage)\/chargers\/([^/]+)\/commands$/,
    ({ req, params, body, now }) => {
      const op = operatorOf(req, 'commands.send');
      const command = str(body.command) as CommandName;
      if (!['reset', 'unlock', 'stop', 'unavailable', 'available'].includes(command)) throw validation('command', 'Opção inválida');
      const reason = str(body.reason).trim();
      if (reason.length < 8) throw validation('reason', 'Use pelo menos 8 caracteres');
      if (body.confirmed !== true) throw validation('confirmed', 'Confirme o comando na tela');
      const charger = db.chargers.find((c) => c.id === params[0]);
      if (!charger) throw new Problem(404, 'not_found', 'Carregador não encontrado');
      assertStation(op, charger.stationId);
      const connectorId = str(body.connectorId) || null;
      const connector = connectorId ? db.connectors.find((c) => c.id === connectorId && c.chargerId === charger.id) : undefined;
      if (connectorId && !connector) throw validation('connectorId', 'Conector não pertence ao carregador');
      if (command === 'unlock' && !connector) throw validation('connectorId', 'Informe o conector');

      let sessionId: string | null = null;
      if (command === 'stop') {
        const wanted = str(body.sessionId);
        const s = wanted
          ? db.sessions.find((x) => x.id === wanted && x.chargerId === charger.id)
          : db.sessions.find((x) => isActive(x) && x.chargerId === charger.id && (!connector || x.connectorId === connector.id));
        if (wanted && (!s || !isActive(s))) throw new Problem(409, 'session_not_active', 'A sessão não está em andamento');
        if (!s) throw new Problem(409, 'no_active_session', 'Não há sessão em andamento');
        sessionId = s.id;
      }

      const target = connector ?? (sessionId ? db.connectors.find((c) => c.id === db.sessions.find((s) => s.id === sessionId)?.connectorId) : undefined);
      const ocppRequest: Record<string, unknown> =
        command === 'stop'
          ? { action: 'RemoteStopTransaction', transactionId: db.sessions.find((s) => s.id === sessionId)?.ocppTransactionId }
          : command === 'reset'
            ? { action: 'Reset', type: str(body.resetType) === 'Hard' ? 'Hard' : 'Soft' }
            : command === 'unlock'
              ? { action: 'UnlockConnector', connectorId: connector?.ocppConnectorId }
              : { action: 'ChangeAvailability', connectorId: connector?.ocppConnectorId ?? 0, type: command === 'available' ? 'Operative' : 'Inoperative' };

      // A resposta do carregador: offline vira erro na hora, MOE-01 não responde, o resto aceita em 1 a 3 s.
      let outcome: CommandRec['outcome'] = 'Accepted';
      let resolveAt = now + between(Math.random, 1_200, 2_800);
      const busy = target ? db.sessions.some((s) => s.connectorId === target.id && isActive(s)) : false;
      if (!charger.online) {
        outcome = 'error';
        resolveAt = now + 600;
      } else if (charger.behavior === 'timeout') {
        outcome = 'timeout';
        resolveAt = now + 15_000;
      } else if ((command === 'unavailable' && busy) || (command === 'available' && target?.status === 'faulted')) {
        outcome = 'Rejected';
      }

      const cmd: CommandRec = {
        id: uuid7(Math.random, now),
        chargerId: charger.id,
        connectorId: connector?.id ?? (command === 'stop' ? (target?.id ?? null) : null),
        sessionId,
        command,
        reason,
        actorId: op.id,
        status: 'pending',
        ocppResult: null,
        ocppRequest,
        ocppResponse: null,
        retryOf: null,
        createdAt: now,
        completedAt: null,
        resolveAt,
        outcome,
      };
      db.commands.push(cmd);
      const accepted: CommandAccepted = { commandId: cmd.id, status: 'pending', pollAfterSec: 2 };
      return ok(accepted, 202);
    },
  ],
  [
    'GET',
    /^\/v1\/(?:operator|manage)\/chargers\/([^/]+)\/commands$/,
    ({ req, params }) => {
      const op = operatorOf(req, 'commands.send');
      const charger = db.chargers.find((c) => c.id === params[0]);
      if (!charger) throw new Problem(404, 'not_found', 'Carregador não encontrado');
      assertStation(op, charger.stationId);
      const list = db.commands
        .filter((c) => c.chargerId === charger.id)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 20);
      return ok(page(list.map(commandView)));
    },
  ],
  [
    'GET',
    /^\/v1\/(?:operator|manage)\/commands\/([^/]+)$/,
    ({ req, params }) => {
      const op = operatorOf(req, 'commands.send');
      const cmd = db.commands.find((c) => c.id === params[0]);
      const charger = cmd ? db.chargers.find((c) => c.id === cmd.chargerId) : undefined;
      if (!cmd || !charger || !inScope(op, charger.stationId)) throw new Problem(404, 'not_found', 'Comando não encontrado');
      return ok({ ...commandView(cmd), pollAfterSec: cmd.status === 'pending' ? 2 : null });
    },
  ],
  [
    'GET',
    /^\/v1\/manage\/sessions$/,
    ({ req, query, now }) => {
      const op = operatorOf(req, 'sessions.read');
      if (query.stationId) assertStation(op, query.stationId);
      const from = query.from ? new Date(query.from).getTime() : 0;
      const to = query.to ? new Date(query.to).getTime() : Infinity;
      const list = db.sessions
        .filter((s) => inScope(op, s.stationId))
        .filter((s) => !query.stationId || s.stationId === query.stationId)
        .filter((s) => s.createdAt >= from && s.createdAt < to)
        .filter((s) => !query.state || (query.state === 'active' ? isActive(s) : s.state === query.state))
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, Math.min(100, Number(query.limit) || 50));
      return ok(page(list.map((s) => sessionView(s, op, now))));
    },
  ],
  [
    'GET',
    /^\/v1\/(?:operator|manage)\/sessions\/([^/]+)$/,
    ({ req, params, now }) => {
      const op = operatorOf(req, 'sessions.read');
      const s = db.sessions.find((x) => x.id === params[0]);
      if (!s) throw new Problem(404, 'not_found', 'Sessão não encontrada');
      assertStation(op, s.stationId);
      const detail: SessionDetail = {
        ...sessionView(s, op, now),
        refunds: db.refunds
          .filter((r) => r.sessionId === s.id)
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((r) => ({ id: r.id, method: 'wallet', amountCents: r.amountCents, reason: r.reason, status: 'completed', createdAt: iso(r.createdAt)! })),
        refundedCents: refundedCents(s.id),
        commands: db.commands
          .filter((c) => c.sessionId === s.id)
          .sort((a, b) => b.createdAt - a.createdAt)
          .map(commandView),
      };
      return ok(detail);
    },
  ],
  [
    'POST',
    /^\/v1\/(?:operator|manage)\/sessions\/([^/]+)\/refunds$/,
    ({ req, params, body, now }) => {
      const op = operatorOf(req, 'refunds.create');
      const key = req.headers['Idempotency-Key'] ?? req.headers['idempotency-key'] ?? '';
      if (key.length < 8 || key.length > 200) throw validation('Idempotency-Key', 'Envie o cabeçalho Idempotency-Key');
      const amountCents = body.amountCents;
      if (typeof amountCents !== 'number' || !Number.isInteger(amountCents) || amountCents <= 0) throw validation('amountCents', 'Informe um valor maior que zero');
      const reason = str(body.reason).trim();
      if (reason.length < 8) throw validation('reason', 'Use pelo menos 8 caracteres');
      if (reason.length > 500) throw validation('reason', 'Use no máximo 500 caracteres');
      if (body.ticketId === null) throw validation('ticketId', 'Identificador inválido');

      const s = db.sessions.find((x) => x.id === params[0]);
      if (!s) throw new Problem(404, 'not_found', 'Sessão não encontrada');
      assertStation(op, s.stationId);

      const idemKey = `${op.id}:${key}`;
      const hash = JSON.stringify({ amountCents, reason, ticketId: body.ticketId ?? null, sessionId: s.id });
      const seen = db.idempotency[idemKey];
      if (seen) {
        if (seen.hash !== hash) throw new Problem(422, 'idempotency_conflict', 'Chave já usada com outro corpo');
        return { status: seen.status, body: seen.body };
      }

      if (s.state !== 'completed' && s.state !== 'failed') throw new Problem(409, 'session_not_finished', 'Estorno só depois de a sessão terminar');
      // checkRefund (ManagementAPI/src/domain/rules.ts): papel, saldo da sessão e depois a alçada.
      if (op.role === 'tech') throw new Problem(403, 'forbidden', 'Seu perfil não pode estornar');
      const remaining = Math.max(0, price(s, now).amountCents - refundedCents(s.id));
      if (amountCents > remaining) throw new Problem(422, 'refund_above_session', 'Valor acima do que resta da sessão', { maxCents: remaining });
      if (op.refundLimitCents !== null && amountCents > op.refundLimitCents) {
        throw new Problem(403, 'refund_above_limit', 'Estorno acima da sua alçada', { limitCents: op.refundLimitCents });
      }

      const refundId = uuid7(Math.random, now);
      db.refunds.push({ id: refundId, sessionId: s.id, amountCents, reason, actorId: op.id, createdAt: now });
      const result: RefundResult = {
        refundId,
        sessionId: s.id,
        amountCents,
        method: 'wallet',
        status: 'completed',
        ledgerEntryId: uuid7(Math.random, now),
        receiptAdjustmentId: uuid7(Math.random, now),
      };
      db.idempotency[idemKey] = { hash, status: 201, body: result };
      return ok(result, 201);
    },
  ],
];

/** Query string → objeto (sem URLSearchParams, que o React Native não implementa por inteiro). */
function parseQuery(q: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of q.split('&')) {
    if (!part) continue;
    const [k, v = ''] = part.split('=');
    out[decodeURIComponent(k!)] = decodeURIComponent(v.replace(/\+/g, ' '));
  }
  return out;
}

/** Atende um pedido como a API: avança a rede, roda a rota e devolve status e corpo (problem+json no erro). */
export async function handle(req: MockRequest): Promise<MockResponse> {
  if (latency) await new Promise((r) => setTimeout(r, between(Math.random, latency![0], latency![1])));
  const now = Date.now();
  tick(db, now);
  const [pathname = '', search = ''] = req.path.split('?');
  for (const [method, re, handler] of routes) {
    if (method !== req.method) continue;
    const m = re.exec(pathname);
    if (!m) continue;
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      return handler({ req, params: m.slice(1), query: parseQuery(search), body, now });
    } catch (err) {
      if (err instanceof Problem) return { status: err.status, body: { status: err.status, code: err.code, detail: err.detail, ...err.extra } };
      return { status: 500, body: { status: 500, code: 'internal', detail: err instanceof Error ? err.message : 'Erro interno' } };
    }
  }
  return { status: 404, body: { status: 404, code: 'not_found', detail: 'Rota não encontrada' } };
}

/** O alerta offline abre depois de tanto tempo sem heartbeat (para textos da tela). */
export const OFFLINE_ALERT_MIN = OFFLINE_ALERT_MS / 60_000;
