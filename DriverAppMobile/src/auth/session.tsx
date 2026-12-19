import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import * as authApi from '@/lib/api/auth';
import { isApiError, refreshSession } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query';
import { clearTokens, getRefreshToken, getSavedScope, onSessionExpired, saveTokens, type TokenScope, type Tokens } from '@/lib/api/tokens';

type SessionStatus = 'loading' | 'signedOut' | 'signedIn';

interface SessionValue {
  status: SessionStatus;
  scope: TokenScope | null;
  /** Guarda os tokens devolvidos por login/otp e marca a sessão como ativa. */
  signIn: (tokens: Tokens) => Promise<void>;
  /** Encerra a sessão na API (melhor esforço) e apaga os tokens do aparelho. */
  signOut: () => Promise<void>;
  forgetSession: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>('loading');
  const [scope, setScope] = useState<TokenScope | null>(null);

  // Restaura a sessão salva ao abrir o app.
  useEffect(() => {
    let alive = true;
    (async () => {
      const saved = await getRefreshToken().catch(() => null);
      if (!saved) return { status: 'signedOut' as const, scope: null };
      try {
        const t = await refreshSession();
        return { status: 'signedIn' as const, scope: t.scope };
      } catch (err) {
        // Sem rede: mantém logado; o próximo request autenticado renova o token.
        if (isApiError(err, 'network')) return { status: 'signedIn' as const, scope: await getSavedScope() };
        return { status: 'signedOut' as const, scope: null };
      }
    })().then((s) => {
      if (!alive) return;
      setScope(s.scope);
      setStatus(s.status);
    });
    return () => {
      alive = false;
    };
  }, []);

  // A API recusou o refresh (expirado, revogado em outro aparelho, conta bloqueada).
  useEffect(() => {
    onSessionExpired(() => {
      queryClient.clear();
      setScope(null);
      setStatus('signedOut');
      router.replace('/boas-vindas');
    });
    return () => onSessionExpired(null);
  }, []);

  const signIn = useCallback(async (tokens: Tokens) => {
    // Outra conta pode ter usado o aparelho: nada do cache anterior vale.
    queryClient.clear();
    await saveTokens(tokens);
    setScope(tokens.scope);
    setStatus('signedIn');
  }, []);

  const signOut = useCallback(async () => {
    await authApi.logout().catch(() => undefined);
    await clearTokens();
    queryClient.clear();
    setScope(null);
    setStatus('signedOut');
  }, []);

  /** Sessão já revogada na API (excluir conta, sair de todos): só limpa o aparelho. */
  const forgetSession = useCallback(async () => {
    await clearTokens();
    queryClient.clear();
    setScope(null);
    setStatus('signedOut');
  }, []);

  const value = useMemo(
    () => ({ status, scope, signIn, signOut, forgetSession }),
    [status, scope, signIn, signOut, forgetSession],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession precisa estar dentro de <SessionProvider>');
  return ctx;
}
