import { describe, expect, it } from 'vitest';
import {
  activeTariffFor,
  ApiError,
  assignableRoles,
  canUsePortal,
  bps,
  can,
  createApiClient,
  createManagementApi,
  daysText,
  exportableReports,
  fieldErrors,
  formatDoc,
  inputToCents,
  isAllDay,
  isApiError,
  isValidDoc,
  maskPhone,
  messageFor,
  money,
  parseSlots,
  periodAt,
  periodsError,
  price,
  refundCeiling,
  spDate,
  spDayEnd,
  spDayStart,
  type AuthSession,
  type Permission,
  type Tariff,
  type TokenStore,
  type Who,
} from '../src';

const ALL: Permission[] = [
  'live.read', 'sessions.read', 'alerts.read', 'alerts.manage', 'commands.send', 'monitor.read', 'ocpp_logs.read',
  'refunds.create', 'refunds.approve', 'network.manage', 'tariffs.draft', 'tariffs.approve', 'users.manage',
  'branding.manage', 'finance.read', 'finance.manage', 'drivers.read', 'drivers.block', 'drivers.document',
  'tickets.read', 'tickets.manage', 'dashboard.read', 'reports.export', 'clients.read', 'clients.manage', 'residents.manage',
];

describe('permissões (vindas do /me)', () => {
  const owner: Who = { role: 'owner', permissions: ALL, networkWide: true, stationScope: [] };
  const manager: Who = {
    role: 'manager',
    permissions: ['live.read', 'sessions.read', 'alerts.read', 'alerts.manage', 'commands.send', 'monitor.read', 'refunds.create', 'tickets.read', 'dashboard.read', 'reports.export'],
    networkWide: false,
    stationScope: ['s1'],
  };
  const finance: Who = {
    role: 'finance',
    permissions: ['live.read', 'sessions.read', 'monitor.read', 'refunds.create', 'tariffs.draft', 'finance.read', 'finance.manage', 'drivers.read', 'tickets.read', 'dashboard.read', 'reports.export'],
    networkWide: true,
    stationScope: [],
  };

  it('comando: quem tem a permissão, e gerente só no escopo', () => {
    expect(can(owner, 'commands.send', { stationId: 'qualquer' })).toBe(true);
    expect(can(manager, 'commands.send', { stationId: 's1' })).toBe(true);
    expect(can(manager, 'commands.send', { stationId: 's9' })).toBe(false);
    expect(can(manager, 'commands.send', { stationId: null })).toBe(false);
    expect(can(finance, 'commands.send')).toBe(false);
    expect(can(null, 'live.read')).toBe(false);
  });

  it('relatórios: reports.export mais a permissão de cada um', () => {
    expect(exportableReports(owner)).toEqual(['sessions', 'finance', 'refunds', 'drivers', 'commands']);
    expect(exportableReports(manager)).toEqual(['sessions', 'commands']);
    expect(exportableReports(finance)).toEqual(['sessions', 'finance', 'refunds', 'drivers']);
  });

  it('alçada: null = sem teto; sem refunds.create = 0', () => {
    expect(refundCeiling({ permissions: ALL, refundLimitCents: null })).toBeNull();
    expect(refundCeiling({ permissions: ['refunds.create'], refundLimitCents: 5000 })).toBe(5000);
    expect(refundCeiling({ permissions: ['live.read'], refundLimitCents: 5000 })).toBe(0);
  });

  it('papéis: ninguém cria dono na própria equipe; os que não são dono nem admin não atribuem nenhum', () => {
    expect(assignableRoles('owner')).toContain('owner');
    expect(assignableRoles('admin')).not.toContain('owner');
    expect(assignableRoles('admin')).toContain('admin');
    expect(assignableRoles('manager')).toEqual([]);
    expect(assignableRoles('owner', true)).toEqual(['admin', 'finance', 'manager', 'tech']);
    expect(assignableRoles('admin', true)).toEqual(['admin', 'finance', 'manager', 'tech']);
    expect(canUsePortal('tech')).toBe(false);
    expect(canUsePortal('finance')).toBe(true);
  });
});

describe('formatação', () => {
  it('dinheiro em centavos e entrada de formulário', () => {
    expect(money(123456).replace(/\s/g, ' ')).toBe('R$ 1.234,56');
    expect(inputToCents('1.234,56')).toBe(123456);
    expect(inputToCents('12.5')).toBe(1250);
    expect(inputToCents('abc')).toBeNull();
  });

  it('dia de São Paulo e limites para o filtro de sessões', () => {
    expect(spDate('2026-11-24T02:30:00Z')).toBe('2026-11-23');
    expect(spDayStart('2026-11-24')).toBe('2026-11-24T00:00:00-03:00');
    expect(spDayEnd('2026-11-30')).toBe('2026-12-01T00:00:00-03:00');
  });
});

describe('preço (mesma regra da DriverAppAPI)', () => {
  const base = { kwhCents: 200, minuteCents: 0, sessionCents: 100, idleCents: 50, idleGraceSec: 600, idleCapCents: 1000 };
  // Ponta seg-sex 18:00-21:00 e madrugada todos os dias 22:00-06:00 (cruza a meia-noite).
  const periods = [
    { days: [1, 2, 3, 4, 5], from: '18:00', to: '21:00', kwhCents: 300 },
    { days: [1, 2, 3, 4, 5, 6, 7], from: '22:00', to: '06:00', kwhCents: 120 },
  ];

  it('janela pelo relógio de São Paulo, inclusive cruzando a meia-noite', () => {
    // 2026-11-24 é terça. 19:00 em SP = 22:00Z.
    expect(periodAt(periods, new Date('2026-11-24T22:00:00Z'))?.kwhCents).toBe(300);
    // Terça 23:30 SP = quarta 02:30Z.
    expect(periodAt(periods, new Date('2026-11-25T02:30:00Z'))?.kwhCents).toBe(120);
    // Quarta 05:00 SP = 08:00Z: ainda na madrugada que começou terça.
    expect(periodAt(periods, new Date('2026-11-25T08:00:00Z'))?.kwhCents).toBe(120);
    // Quarta 12:00 SP: preço base.
    expect(periodAt(periods, new Date('2026-11-25T15:00:00Z'))).toBeNull();
  });

  it('energia, taxa fixa e ociosidade com tolerância e teto', () => {
    const p = price(base, { energyWh: 10_000, chargeSec: 1800, idleSec: 600 + 125 });
    expect(p.energyCents).toBe(2000);
    expect(p.timeCents).toBe(100);
    expect(p.idleCents).toBe(150); // 125 s depois da tolerância → 3 min × 50
    expect(price(base, { energyWh: 0, chargeSec: 0, idleSec: 600 + 3600 }).idleCents).toBe(1000);
    expect(price(base, { energyWh: 0, chargeSec: 0, idleSec: 4000, waiveIdle: true }).idleCents).toBe(0);
  });
});

describe('estação: faixas de horário', () => {
  it('lê faixas, completa a hora e recusa formato ou excesso', () => {
    expect(parseSlots('7:00-12:00, 13:00 às 22:00')).toEqual({
      slots: [
        { open: '07:00', close: '12:00' },
        { open: '13:00', close: '22:00' },
      ],
      error: null,
    });
    expect(parseSlots('07:00').error).toContain('formato');
    expect(parseSlots('').error).toContain('pelo menos uma');
    expect(parseSlots('01:00-02:00, 03:00-04:00, 05:00-06:00, 07:00-08:00, 09:00-10:00').error).toContain('4 faixas');
    expect(parseSlots('10:00-10:00').error).toContain('iguais');
  });

  it('dia inteiro aberto como a API resume em "24h"', () => {
    expect(isAllDay([{ open: '00:00', close: '23:59' }])).toBe(true);
    expect(isAllDay([{ open: '00:00', close: '24:00' }])).toBe(true);
    expect(isAllDay([{ open: '06:00', close: '23:59' }])).toBe(false);
    expect(isAllDay([])).toBe(false);
  });
});

describe('tarifa: janelas e vigência', () => {
  const base = { kwhCents: 200, minuteCents: 0, sessionCents: 0, idleCents: 0, idleGraceSec: 600, idleCapCents: 0 };
  const tariff = (over: Partial<Tariff>): Tariff => ({
    id: 't', name: 't', stationId: null, stationName: null, current: null, status: 'active', prices: base, periods: [],
    validFrom: '2026-11-01T03:00:00.000Z', createdBy: null, approvedBy: null, approvedAt: null, activatedAt: null,
    supersededAt: null, rejectedReason: null, connectorsUsing: 0, createdAt: '2026-11-01T00:00:00.000Z', ...over,
  });

  it('valida as janelas com as regras da API, inclusive cruzando a meia-noite', () => {
    expect(periodsError([{ days: [1, 2, 3, 4, 5], from: '18:00', to: '21:00', kwhCents: 300 }])).toBeNull();
    expect(periodsError([{ days: [], from: '18:00', to: '21:00', kwhCents: 300 }])?.message).toContain('dia');
    expect(periodsError([{ days: [1], from: '24:00', to: '01:00', kwhCents: 300 }])?.message).toContain('HH:MM');
    expect(periodsError([{ days: [1], from: '08:00', to: '08:00', kwhCents: 300 }])?.message).toContain('iguais');
    const overlap = periodsError([
      { days: [6, 7], from: '22:00', to: '06:00', kwhCents: 120 },
      { days: [7], from: '05:00', to: '09:00', kwhCents: 150 },
    ]);
    expect(overlap).toEqual({ index: 1, message: 'Sobrepõe outra janela no domingo.' });
  });

  it('dias da janela em texto curto', () => {
    expect(daysText([1, 2, 3, 4, 5, 6, 7])).toBe('todo dia');
    expect(daysText([5, 4, 3, 2, 1])).toBe('seg a sex');
    expect(daysText([7, 6])).toBe('sáb e dom');
    expect(daysText([3, 1])).toBe('seg, qua');
  });

  it('vigente do conector: estação vence rede, corrente vence "AC e DC"', () => {
    const net = tariff({ id: 'rede' });
    const netDc = tariff({ id: 'rede-dc', current: 'dc' });
    const st = tariff({ id: 'st', stationId: 's1' });
    const old = tariff({ id: 'velha', stationId: 's1', status: 'superseded' });
    const all = [net, netDc, st, old];
    expect(activeTariffFor(all, 's1', 'dc')?.id).toBe('st');
    expect(activeTariffFor(all, 's2', 'dc')?.id).toBe('rede-dc');
    expect(activeTariffFor(all, 's2', 'ac')?.id).toBe('rede');
    expect(activeTariffFor(all, null, 'ac')?.id).toBe('rede');
    expect(activeTariffFor([old], 's1', 'ac')).toBeNull();
  });
});

describe('erros de validação da API', () => {
  it('mensagens do zod em inglês viram português, por campo', () => {
    const err = new ApiError(400, 'validation_error', 'Campo inválido', {
      errors: [
        { field: 'name', message: 'Too small: expected string to have >=2 characters' },
        { field: 'address.zip', message: 'CEP com 8 dígitos' },
        { field: 'connectors.0.powerW', message: 'Too small: expected number to be >=1000' },
        { field: 'address.street', message: 'Invalid input: expected string, received undefined' },
        { field: 'photos.0', message: 'Invalid URL' },
      ],
    });
    expect(fieldErrors(err)).toEqual({
      name: 'Use pelo menos 2 caracteres',
      'address.zip': 'CEP com 8 dígitos',
      'connectors.0.powerW': 'O mínimo é 1000',
      'address.street': 'Campo obrigatório',
      'photos.0': 'Endereço (URL) inválido',
    });
    expect(messageFor(err)).toBe('Use pelo menos 2 caracteres');
  });
});

describe('cliente HTTP', () => {
  const session = (n: number): AuthSession => ({
    accessToken: `acc-${n}`,
    refreshToken: `ref-${n}`,
    expiresIn: 300,
    idleTimeoutSec: 900,
    operator: { id: 'op', fullName: 'Op', email: 'op@x', role: 'owner', networkWide: true, stationScope: [] },
    permissions: ['live.read'],
    client: null,
  });

  function store(initial: { access: string | null; refresh: string | null }): TokenStore & { saved: AuthSession[] } {
    let access = initial.access;
    let refresh = initial.refresh;
    const saved: AuthSession[] = [];
    return {
      saved,
      getAccess: () => access,
      getRefresh: () => refresh,
      save(s) {
        saved.push(s);
        access = s.accessToken;
        refresh = s.refreshToken;
      },
      clear() {
        access = null;
        refresh = null;
      },
    };
  }

  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': status < 400 ? 'application/json' : 'application/problem+json' } });

  it('X-Client-Id em todo pedido e POST sem corpo vai sem Content-Type', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const client = createApiClient({
      baseUrl: 'http://api',
      clientId: 'plugga-demo',
      tokens: store({ access: 'acc-1', refresh: 'ref-1' }),
      fetch: async (url, init = {}) => {
        calls.push({ url, init });
        return json(200, { id: 'a1' });
      },
    });
    const api = createManagementApi(client);
    await api.alerts.assume('a1');
    const h = calls[0]!.init.headers as Record<string, string>;
    expect(calls[0]!.url).toBe('http://api/v1/manage/alerts/a1/assume');
    expect(h['X-Client-Id']).toBe('plugga-demo');
    expect(h.Authorization).toBe('Bearer acc-1');
    expect(h['Content-Type']).toBeUndefined();
    expect(calls[0]!.init.body).toBeUndefined();
  });

  it('401 unauthorized renova uma vez só, mesmo com pedidos em paralelo', async () => {
    let refreshes = 0;
    const tokens = store({ access: 'velho', refresh: 'ref-0' });
    const client = createApiClient({
      baseUrl: 'http://api',
      tokens,
      fetch: async (url, init = {}) => {
        if (url.endsWith('/auth/refresh')) {
          refreshes++;
          expect(JSON.parse(String(init.body))).toEqual({ refreshToken: 'ref-0' });
          return json(200, session(1));
        }
        const auth = (init.headers as Record<string, string>).Authorization;
        return auth === 'Bearer acc-1' ? json(200, { ok: true }) : json(401, { code: 'unauthorized', detail: 'Token inválido ou expirado' });
      },
    });
    const out = await Promise.all([client.request('/a'), client.request('/b'), client.request('/c')]);
    expect(out).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(refreshes).toBe(1);
    expect(tokens.saved.map((s) => s.refreshToken)).toEqual(['ref-1']);
  });

  it('refresh recusado derruba a sessão e avisa a tela', async () => {
    let expired = 0;
    const tokens = store({ access: null, refresh: 'ref-0' });
    const client = createApiClient({
      baseUrl: 'http://api',
      tokens,
      onSessionExpired: () => expired++,
      fetch: async () => json(401, { code: 'session_expired', detail: 'Sessão encerrada por inatividade' }),
    });
    await expect(client.request('/x')).rejects.toSatisfy((e) => isApiError(e, 'session_expired'));
    expect(expired).toBe(1);
    expect(tokens.getRefresh()).toBeNull();
  });

  it('problem+json vira ApiError com os extras no topo', async () => {
    const client = createApiClient({
      baseUrl: 'http://api',
      tokens: store({ access: 'acc', refresh: 'ref' }),
      fetch: async () => json(403, { code: 'refund_above_limit', detail: 'Valor acima da sua alçada de estorno', limitCents: 5000 }),
    });
    const err = await client.request('/x').catch((e: unknown) => e);
    expect(isApiError(err, 'refund_above_limit')).toBe(true);
    expect(messageFor(err).replace(/\s/g, ' ')).toContain('R$ 50,00');
  });
});

describe('cliente RecarPlug: documento, celular e comissão', () => {
  it('confere os dígitos de CPF e CNPJ, inclusive o alfanumérico', () => {
    expect(isValidDoc('529.982.247-25')).toBe(true);
    expect(isValidDoc('11.222.333/0001-81')).toBe(true);
    expect(isValidDoc('12.abc.345/01de-35')).toBe(true);
    expect(isValidDoc('11.222.333/0001-80')).toBe(false);
    expect(isValidDoc('111.111.111-11')).toBe(false);
    expect(isValidDoc('')).toBe(false);
  });

  it('máscara acompanha a digitação e respeita o que a API já mascarou', () => {
    expect(formatDoc('5299')).toBe('529.9');
    expect(formatDoc('52998224725')).toBe('529.982.247-25');
    expect(formatDoc('112223330001')).toBe('11.222.333/0001');
    expect(formatDoc('11222333000181')).toBe('11.222.333/0001-81');
    expect(formatDoc('***.982.247-**')).toBe('***.982.247-**');
    expect(maskPhone('11999998888')).toBe('(11) 99999-8888');
    expect(maskPhone('1133334444')).toBe('(11) 3333-4444');
  });

  it('pontos-base em porcentagem', () => {
    expect(bps(700)).toBe('7%');
    expect(bps(99)).toBe('0,99%');
    expect(bps(698, 1)).toBe('7%');
    expect(bps(null)).toBe('—');
  });
});
