/**
 * Formatação para a tela, a mesma de `Gestao/packages/core/src/format.ts`.
 * Instantes chegam em UTC e são mostrados em America/Sao_Paulo.
 */

export const TZ = 'America/Sao_Paulo';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** Centavos → "R$ 1.234,56". */
export function money(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '—';
  return brl.format(cents / 100);
}

/** Centavos → "12,34" (para campos de formulário). */
export function centsToInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '';
  return (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** "12,34", "12.34", "R$ 1.234,5" → centavos; null se inválido. */
export function inputToCents(text: string): number | null {
  const clean = text.replace(/[^\d,.-]/g, '').trim();
  if (!clean) return null;
  const normalized = clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean;
  const n = Number(normalized);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

export function kwh(wh: number): string {
  return `${(wh / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kWh`;
}

export function kw(powerW: number): string {
  const v = powerW / 1000;
  return `${v.toLocaleString('pt-BR', { maximumFractionDigits: v < 10 ? 1 : 0 })} kW`;
}

export function pct(v: number | null | undefined): string {
  return v === null || v === undefined ? '—' : `${Math.round(v)}%`;
}

export function int(n: number): string {
  return n.toLocaleString('pt-BR');
}

/** Segundos → "1h 05min", "12 min", "40s". */
export function duration(sec: number | null | undefined): string {
  if (sec === null || sec === undefined) return '—';
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}min`;
  if (m > 0) return `${m} min`;
  return `${s}s`;
}

const dtf = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, ...opts });
const fDateTime = dtf({ day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fTime = dtf({ hour: '2-digit', minute: '2-digit' });

export const dateTime = (iso: string | null | undefined) => (iso ? fDateTime.format(new Date(iso)) : '—');
export const time = (iso: string | null | undefined) => (iso ? fTime.format(new Date(iso)) : '—');

/** São Paulo não tem horário de verão desde 2019: UTC−3 fixo. */
const SP_OFFSET_MS = 3 * 3_600_000;

/** Hora cheia de São Paulo (0 a 23) de um instante. */
export const spHour = (at: string | Date) => new Date(new Date(at).getTime() - SP_OFFSET_MS).getUTCHours();

/** "há 5 min", "em 2h", relativo a `now`. */
export function relative(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '—';
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff) / 1000;
  // O relógio da tela anda de 10 em 10 s: diferença pequena (até para o futuro) é "agora".
  if (abs < 10) return 'agora';
  let text: string;
  if (abs < 60) text = `${Math.round(abs)}s`;
  else if (abs < 3600) text = `${Math.round(abs / 60)} min`;
  else if (abs < 86400) text = `${Math.floor(abs / 3600)}h${abs % 3600 >= 60 ? ` ${String(Math.floor((abs % 3600) / 60)).padStart(2, '0')}min` : ''}`;
  else text = `${Math.floor(abs / 86400)} d`;
  return diff < 0 ? `há ${text}` : `em ${text}`;
}

/** Meia-noite do dia de São Paulo de `at`, como instante ISO. */
export function spDayStartIso(at: Date = new Date()): string {
  const sp = new Date(at.getTime() - SP_OFFSET_MS);
  return new Date(Date.UTC(sp.getUTCFullYear(), sp.getUTCMonth(), sp.getUTCDate()) + SP_OFFSET_MS).toISOString();
}

/** Primeiro nome. */
export const firstName = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] ?? '';
