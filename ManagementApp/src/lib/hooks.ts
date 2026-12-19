import { useEffect, useState } from 'react';

/**
 * Hora atual que se atualiza sozinha. Com o React Compiler, `Date.now()` direto no render fica
 * memoizado; os textos "há X min" leem este valor.
 */
export function useNow(intervalMs = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
