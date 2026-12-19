import type { Station } from '@/lib/api/types';

/**
 * Busca de estações pelo endereço e pelo nome, para o autocomplete do mapa.
 * Só procura nas estações cadastradas que o app já recebeu (não há geocoder externo).
 *
 * Cada palavra digitada precisa ser o começo de alguma palavra do endereço ou do nome,
 * em qualquer ordem, sem diferença de maiúsculas, acentos e pontuação. Abreviações de
 * logradouro valem nos dois sentidos: "av" acha "Avenida" e "avenida" acha "Av.".
 */

/** Minúsculas e sem acentos ("São" → "sao"). */
export const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Tipos de logradouro: abreviação → nome completo (já normalizados). */
const STREET_TYPES: Record<string, string> = {
  av: 'avenida',
  r: 'rua',
  al: 'alameda',
  pc: 'praca',
  pca: 'praca',
  rod: 'rodovia',
  est: 'estrada',
  tv: 'travessa',
  lg: 'largo',
};

/** Palavra do texto original: posição [start, end) e a forma normalizada. */
type Word = { start: number; end: number; norm: string };

export type Range = [start: number, end: number];

export type StationMatch = {
  /** 0: o endereço começa com o texto · 1: outra palavra do endereço · 2: só o nome. */
  rank: number;
  matchedIn: 'address' | 'name';
  /** Trechos casados, para o negrito, no endereço e no nome originais. */
  address: Range[];
  name: Range[];
};

export type Suggestion = StationMatch & { station: Station };

/** Separa o texto em palavras (letras e números), guardando a posição no original. */
function words(text: string): Word[] {
  const out: Word[] = [];
  let cur: Word | null = null;
  for (let i = 0; i < text.length; i++) {
    const n = normalize(text[i]);
    // Acento solto (texto já decomposto) continua a palavra; pontuação e espaço encerram.
    const isWordChar = n === '' ? cur !== null : /^[a-z0-9]+$/.test(n);
    if (isWordChar) {
      cur ??= { start: i, end: i, norm: '' };
      cur.end = i + 1;
      cur.norm += n;
    } else if (cur) {
      out.push(cur);
      cur = null;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/** Palavras digitadas, normalizadas ("Av. São" → ["av", "sao"]). */
export const searchTokens = (query: string) => words(query).map((w) => w.norm);

/** Quantos caracteres normalizados da palavra casaram com o token, ou null se não casou. */
function matchLength(word: Word, token: string): number | null {
  if (word.norm.startsWith(token)) return token.length;
  // "Av." no endereço e "aven…" digitado; "Avenida" no endereço e "av" já casa acima.
  if (STREET_TYPES[word.norm]?.startsWith(token)) return word.norm.length;
  // "pca" digitado e "Praça" no endereço.
  if (STREET_TYPES[token] === word.norm) return word.norm.length;
  return null;
}

/** Fim, no texto original, dos primeiros `count` caracteres normalizados da palavra. */
function originalEnd(text: string, word: Word, count: number): number {
  if (count >= word.norm.length) return word.end;
  let seen = 0;
  let i = word.start;
  while (i < word.end && seen < count) seen += normalize(text[i++]).length;
  // Inclui acentos soltos que vêm logo depois da última letra.
  while (i < word.end && normalize(text[i]) === '') i++;
  return i;
}

function rangesFor(text: string, hits: Map<Word, number>): Range[] {
  return [...hits]
    .map(([w, count]): Range => [w.start, originalEnd(text, w, count)])
    .sort((a, b) => a[0] - b[0]);
}

/** Casa as palavras digitadas com o endereço e o nome da estação. */
export function matchStation(station: Pick<Station, 'address' | 'name'>, tokens: string[]): StationMatch | null {
  if (!tokens.length) return null;
  const addressWords = words(station.address);
  const nameWords = words(station.name);
  const addressHits = new Map<Word, number>();
  const nameHits = new Map<Word, number>();
  let allInAddress = true;

  for (const token of tokens) {
    let inAddress = false;
    let inName = false;
    for (const w of addressWords) {
      const n = matchLength(w, token);
      if (n === null) continue;
      inAddress = true;
      addressHits.set(w, Math.max(addressHits.get(w) ?? 0, n));
    }
    for (const w of nameWords) {
      const n = matchLength(w, token);
      if (n === null) continue;
      inName = true;
      nameHits.set(w, Math.max(nameHits.get(w) ?? 0, n));
    }
    if (!inAddress && !inName) return null;
    if (!inAddress) allInAddress = false;
  }

  const startsWith = addressWords.length > 0 && matchLength(addressWords[0], tokens[0]) !== null;
  return {
    rank: allInAddress ? (startsWith ? 0 : 1) : 2,
    matchedIn: allInAddress ? 'address' : 'name',
    address: rangesFor(station.address, addressHits),
    // Casou pelo endereço: o nome fica sem negrito.
    name: allInAddress ? [] : rangesFor(station.name, nameHits),
  };
}

/** Sugestões para o autocomplete: melhores primeiro, depois as mais próximas. */
export function suggestStations(stations: Station[], query: string, limit = 5): Suggestion[] {
  const tokens = searchTokens(query);
  if (!tokens.length) return [];
  const found: Suggestion[] = [];
  for (const station of stations) {
    const m = matchStation(station, tokens);
    if (m) found.push({ ...m, station });
  }
  return found
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        (a.station.distanceM ?? Infinity) - (b.station.distanceM ?? Infinity) ||
        a.station.name.localeCompare(b.station.name, 'pt-BR'),
    )
    .slice(0, limit);
}

/** Corta o texto em pedaços normais e em negrito, conforme os trechos casados. */
export function highlightParts(text: string, ranges: Range[]): { text: string; strong: boolean }[] {
  const parts: { text: string; strong: boolean }[] = [];
  let at = 0;
  for (const [start, end] of ranges) {
    if (start < at) continue;
    if (start > at) parts.push({ text: text.slice(at, start), strong: false });
    parts.push({ text: text.slice(start, end), strong: true });
    at = end;
  }
  if (at < text.length) parts.push({ text: text.slice(at), strong: false });
  return parts;
}
