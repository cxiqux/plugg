/**
 * Simulação do valor de uma sessão para a tela de tarifa. Mesma regra da DriverAppAPI
 * (`src/domain/pricing.ts`): a janela de horário vale pelo início da sessão e troca kWh, minuto
 * e taxa da sessão; a ociosidade conta depois da tolerância, por minuto, com teto.
 */
import type { CurrentType, Tariff, TariffPeriod, TariffPrices, Uuid } from './types';

const SP_OFFSET_MS = -3 * 60 * 60 * 1000; // America/Sao_Paulo, sem horário de verão desde 2019
const mins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Janela que vale no instante `at` (relógio de São Paulo), ou null. Pode cruzar a meia-noite. */
export function periodAt(periods: TariffPeriod[] | null | undefined, at: Date): TariffPeriod | null {
  if (!Array.isArray(periods) || !periods.length) return null;
  const sp = new Date(at.getTime() + SP_OFFSET_MS);
  const dow = sp.getUTCDay() === 0 ? 7 : sp.getUTCDay();
  const prevDow = dow === 1 ? 7 : dow - 1;
  const now = sp.getUTCHours() * 60 + sp.getUTCMinutes();
  for (const p of periods) {
    const from = mins(p.from);
    const to = mins(p.to);
    if (from < to) {
      if (p.days.includes(dow) && now >= from && now < to) return p;
    } else if ((p.days.includes(dow) && now >= from) || (p.days.includes(prevDow) && now < to)) {
      // janela que cruza a meia-noite: começa no dia listado e termina no seguinte
      return p;
    }
  }
  return null;
}

/** Preços efetivos no instante: a janela sobrepõe kWh, minuto e taxa da sessão. */
export function effectivePrices(base: TariffPrices, periods: TariffPeriod[] | null | undefined, at: Date) {
  const p = periodAt(periods, at);
  return {
    ...base,
    kwhCents: p?.kwhCents ?? base.kwhCents,
    minuteCents: p?.minuteCents ?? base.minuteCents,
    sessionCents: p?.sessionCents ?? base.sessionCents,
    period: p,
  };
}

export interface PriceInput {
  energyWh: number;
  chargeSec: number;
  idleSec: number;
  /** Falha do carregador: ociosidade não é cobrada (RN-M3-03). */
  waiveIdle?: boolean;
}

export interface PriceBreakdown {
  energyCents: number;
  /** Tempo de carga + taxa fixa da sessão. */
  timeCents: number;
  idleCents: number;
  amountCents: number;
}

export function idleCents(t: Pick<TariffPrices, 'idleCents' | 'idleGraceSec' | 'idleCapCents'>, idleSec: number): number {
  const billable = Math.max(0, idleSec - t.idleGraceSec);
  if (billable === 0 || t.idleCents <= 0) return 0;
  const raw = Math.ceil(billable / 60) * t.idleCents;
  return t.idleCapCents > 0 ? Math.min(raw, t.idleCapCents) : raw;
}

export function price(t: TariffPrices, input: PriceInput): PriceBreakdown {
  const energyCents = Math.round((input.energyWh * t.kwhCents) / 1000);
  const timeCents = Math.ceil(Math.max(0, input.chargeSec) / 60) * t.minuteCents + t.sessionCents;
  const idle = input.waiveIdle ? 0 : idleCents(t, input.idleSec);
  return { energyCents, timeCents, idleCents: idle, amountCents: energyCents + timeCents + idle };
}

/**
 * Tarifa vigente de um conector, com a regra da API (`effectiveTariffId`): a da estação vence a da rede,
 * a da corrente vence a sem corrente e, no empate, vale a de vigência mais recente.
 * `stationId` null olha só as tarifas da rede.
 */
export function activeTariffFor(tariffs: Tariff[], stationId: Uuid | null, current: CurrentType): Tariff | null {
  const rank = (t: Tariff) => (t.stationId === null ? 2 : 0) + (t.current === null ? 1 : 0);
  return (
    tariffs
      .filter((t) => t.status === 'active' && (t.stationId === null || t.stationId === stationId) && (t.current === null || t.current === current))
      .sort((a, b) => rank(a) - rank(b) || b.validFrom.localeCompare(a.validFrom))[0] ?? null
  );
}

const PERIOD_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const ON_DAY = ['', 'na segunda', 'na terça', 'na quarta', 'na quinta', 'na sexta', 'no sábado', 'no domingo'];

/**
 * Mesma validação das janelas que a API faz (`periodsError`): dias de 1 a 7, horário HH:MM,
 * início diferente do fim e sem sobreposição no mesmo dia. Uma janela pode cruzar a meia-noite.
 */
export function periodsError(periods: TariffPeriod[]): { index: number; message: string } | null {
  const byDay = new Map<number, [number, number][]>();
  for (const [index, p] of periods.entries()) {
    if (!p.days.length || p.days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) return { index, message: 'Escolha pelo menos um dia.' };
    if (!PERIOD_TIME.test(p.from) || !PERIOD_TIME.test(p.to)) return { index, message: 'Use horários no formato HH:MM (de 00:00 a 23:59).' };
    const from = mins(p.from);
    const to = mins(p.to);
    if (from === to) return { index, message: 'Início e fim iguais.' };
    const ranges: [number, number][] = from < to ? [[from, to]] : [[from, 1440], [0, to]];
    for (const d of p.days) {
      const list = byDay.get(d) ?? [];
      for (const [a, b] of ranges) {
        if (list.some(([x, y]) => a < y && x < b)) return { index, message: `Sobrepõe outra janela ${ON_DAY[d]}.` };
        list.push([a, b]);
      }
      byDay.set(d, list);
    }
  }
  return null;
}
