/**
 * Formatação para a tela. Base: AppMotorista/src/lib/format.ts.
 * Instantes chegam em UTC e são mostrados em America/Sao_Paulo.
 */

import type { OpeningSlot } from './types';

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

/** "12,34", "12.34", "R$ 1.234,5" → 123450... em centavos; null se inválido. */
export function inputToCents(text: string): number | null {
  const clean = text.replace(/[^\d,.-]/g, '').trim();
  if (!clean) return null;
  // Formato brasileiro: ponto de milhar e vírgula decimal. Aceita ponto decimal se não houver vírgula.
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
const fDate = dtf({ day: '2-digit', month: '2-digit', year: 'numeric' });
const fShortDate = dtf({ day: '2-digit', month: 'short' });
const fDateTime = dtf({ day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fTime = dtf({ hour: '2-digit', minute: '2-digit' });
const fWeekday = dtf({ weekday: 'short', day: '2-digit', month: '2-digit' });

export const date = (iso: string | null | undefined) => (iso ? fDate.format(new Date(iso)) : '—');
export const shortDate = (iso: string | null | undefined) => (iso ? fShortDate.format(new Date(iso)) : '—');
export const dateTime = (iso: string | null | undefined) => (iso ? fDateTime.format(new Date(iso)) : '—');
export const time = (iso: string | null | undefined) => (iso ? fTime.format(new Date(iso)) : '—');

/** AAAA-MM-DD (dia de São Paulo) → "seg., 23/11". */
export function dayLabel(isoDate: string): string {
  return fWeekday.format(new Date(`${isoDate}T12:00:00-03:00`));
}

/** AAAA-MM-DD → "23/11/2026". */
export function dayFull(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

/** Dia de São Paulo (AAAA-MM-DD) de um instante. */
export function spDate(at: Date | string = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(at));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Soma dias a uma data AAAA-MM-DD. */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "há 5 min", "em 2h", relativo a agora. */
export function relative(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '—';
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff) / 1000;
  let text: string;
  if (abs < 60) text = `${Math.round(abs)}s`;
  else if (abs < 3600) text = `${Math.round(abs / 60)} min`;
  else if (abs < 86400) text = `${Math.floor(abs / 3600)}h${abs % 3600 >= 60 ? ` ${String(Math.floor((abs % 3600) / 60)).padStart(2, '0')}min` : ''}`;
  else text = `${Math.floor(abs / 86400)} d`;
  return diff < 0 ? `há ${text}` : `em ${text}`;
}

/** Valor de <input type="datetime-local"> em horário de São Paulo → ISO UTC. */
export function localInputToIso(value: string): string {
  // São Paulo não tem horário de verão desde 2019: UTC−3 fixo.
  return new Date(`${value}:00-03:00`).toISOString();
}

/** ISO UTC → valor de <input type="datetime-local"> em horário de São Paulo. */
export function isoToLocalInput(iso: string): string {
  const d = new Date(new Date(iso).getTime() - 3 * 3600 * 1000);
  return d.toISOString().slice(0, 16);
}

/** CPF (11 dígitos) → ***.456.789-** */
export function maskCpf(cpf: string | null | undefined): string | null {
  if (!cpf) return null;
  const d = cpf.replace(/\D/g, '');
  if (d.length !== 11) return '***.***.***-**';
  return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
}

export function formatCpf(cpf: string): string {
  const d = cpf.replace(/\D/g, '');
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : cpf;
}

/** CPF ou CNPJ em maiúsculas e sem pontuação (o CNPJ de 2026 aceita letras). */
export const normalizeDoc = (doc: string): string => doc.toUpperCase().replace(/[^0-9A-Z]/g, '');

/** Máscara enquanto digita: até 11 dígitos é CPF, o resto é CNPJ. Texto já mascarado pela API passa direto. */
export function formatDoc(doc: string | null | undefined): string {
  if (!doc) return '';
  if (doc.includes('*')) return doc;
  const d = normalizeDoc(doc).slice(0, 14);
  const join = (parts: string[], seps: string[]) => parts.reduce((out, p, i) => (p ? out + (i ? (seps[i - 1] ?? '') : '') + p : out), '');
  if (/^\d{0,11}$/.test(d)) return join([d.slice(0, 3), d.slice(3, 6), d.slice(6, 9), d.slice(9)], ['.', '.', '-']);
  return join([d.slice(0, 2), d.slice(2, 5), d.slice(5, 8), d.slice(8, 12), d.slice(12)], ['.', '.', '/', '-']);
}

/** Dígitos verificadores do CPF e do CNPJ, como a API confere. */
export function isValidDoc(doc: string): boolean {
  const d = normalizeDoc(doc);
  const cpf = /^\d{11}$/.test(d);
  if ((!cpf && !/^[0-9A-Z]{12}\d{2}$/.test(d)) || /^(.)\1+$/.test(d)) return false;
  let s = d.slice(0, -2);
  for (let i = 0; i < 2; i++) {
    const n = s.length;
    const sum = [...s].reduce((t, ch, k) => t + (ch.charCodeAt(0) - 48) * (cpf ? n + 1 - k : ((n - 1 - k) % 8) + 2), 0);
    s += sum % 11 < 2 ? '0' : String(11 - (sum % 11));
  }
  return s === d;
}

/** Pontos-base → "7%", "6,5%", "0,99%". */
export function bps(v: number | null | undefined, digits = 2): string {
  return v === null || v === undefined ? '—' : `${(v / 100).toLocaleString('pt-BR', { maximumFractionDigits: digits })}%`;
}

/** "(11) 99999-8888" enquanto digita. */
export function maskPhone(text: string): string {
  const d = text.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d;
  const cut = d.length > 10 ? 7 : 6;
  return `(${d.slice(0, 2)}) ${d.slice(2, cut)}${d.length > cut ? `-${d.slice(cut)}` : ''}`;
}

export function formatZip(zip: string): string {
  const d = zip.replace(/\D/g, '');
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : zip;
}

/** Partes do endereço → uma linha. */
export function addressLine(a: { street: string; number: string; district?: string; city: string; state: string }): string {
  return `${a.street}, ${a.number}${a.district ? ` · ${a.district}` : ''}, ${a.city}/${a.state}`;
}

/** Início do dia de São Paulo (AAAA-MM-DD) como instante, para filtros que a API lê como data e hora. */
export function spDayStart(isoDate: string): string {
  // São Paulo não tem horário de verão desde 2019: UTC−3 fixo.
  return `${isoDate}T00:00:00-03:00`;
}

/** Fim exclusivo do dia de São Paulo: meia-noite do dia seguinte. */
export function spDayEnd(isoDate: string): string {
  return spDayStart(addDays(isoDate, 1));
}

/** Iniciais para avatar. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '')).toUpperCase();
}

// ───────── Horário de funcionamento (faixas por dia) ─────────

const SLOT_TIME = /^([01]?\d|2[0-4]):([0-5]\d)$/;

/** Faixas do dia em texto: "07:00-12:00, 13:00-22:00". */
export function slotsText(slots: OpeningSlot[] | null | undefined): string {
  return (slots ?? []).map((s) => `${s.open}-${s.close}`).join(', ');
}

/** Dia aberto inteiro (00:00 às 23:59 ou 24:00), que a API resume como "24h". */
export function isAllDay(slots: OpeningSlot[] | null | undefined): boolean {
  const s = slots?.[0];
  return !!s && slots.length === 1 && s.open === '00:00' && (s.close === '23:59' || s.close === '24:00');
}

/** Lê "07:00-12:00, 13:00-22:00" (até 4 faixas). Aceita "7:00", "–" e "às". */
export function parseSlots(text: string): { slots: OpeningSlot[]; error: null } | { slots: null; error: string } {
  const parts = text.split(/[,;]/).map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return { slots: null, error: 'Informe pelo menos uma faixa, como 07:00-22:00.' };
  if (parts.length > 4) return { slots: null, error: 'Use no máximo 4 faixas por dia.' };
  const pad = (t: string) => (t.length === 4 ? `0${t}` : t);
  const slots: OpeningSlot[] = [];
  for (const part of parts) {
    const m = /^(\d{1,2}:\d{2})\s*(?:-|–|às|as|a)\s*(\d{1,2}:\d{2})$/i.exec(part);
    if (!m || !SLOT_TIME.test(m[1]!) || !SLOT_TIME.test(m[2]!)) return { slots: null, error: `"${part}" não está no formato 07:00-22:00.` };
    const open = pad(m[1]!);
    const close = pad(m[2]!);
    if (open === close) return { slots: null, error: `Em "${part}", início e fim são iguais.` };
    slots.push({ open, close });
  }
  return { slots, error: null };
}
