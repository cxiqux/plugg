/** Sorteios do backend simulado. A carga inicial usa uma semente fixa para sair sempre igual. */

export type Rng = () => number;

/** Gerador com semente (mulberry32). */
export function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const between = (r: Rng, min: number, max: number) => min + (max - min) * r();
export const intBetween = (r: Rng, min: number, max: number) => Math.floor(between(r, min, max + 1));
export const pick = <T>(r: Rng, list: readonly T[]): T => list[Math.floor(r() * list.length)] as T;

const hex = (r: Rng, n: number) => Array.from({ length: n }, () => Math.floor(r() * 16).toString(16)).join('');

/** UUID v7: os 48 primeiros bits são o instante em ms, como a API gera. */
export function uuid7(r: Rng, ms: number): string {
  const t = Math.max(0, Math.floor(ms)).toString(16).padStart(12, '0').slice(-12);
  const variant = (8 + Math.floor(r() * 4)).toString(16);
  return `${t.slice(0, 8)}-${t.slice(8, 12)}-7${hex(r, 3)}-${variant}${hex(r, 3)}-${hex(r, 12)}`;
}
