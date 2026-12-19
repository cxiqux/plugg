import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, View } from 'react-native';

import * as authApi from '@/lib/api/auth';
import { isApiError, refreshSession } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query';
import { clearTokens, getRefreshToken, onSessionExpired, saveTokens } from '@/lib/api/tokens';
import type { AuthSession, OperatorSummary, Permission } from '@/lib/api/types';
import { canUseApp } from '@/lib/permissions';

type Status = 'loading' | 'signedOut' | 'signedIn';

/** Por que a sessão terminou (aviso na tela de entrar). */
export type EndReason = 'idle' | 'expired' | null;

interface SessionValue {
  status: Status;
  operator: OperatorSummary | null;
  permissions: Permission[];
  /** Guarda os tokens do login e marca a sessão como ativa. */
  signIn: (s: AuthSession) => Promise<void>;
  /** Encerra na API (melhor esforço) e apaga os tokens do aparelho. */
  signOut: (reason?: EndReason) => Promise<void>;
  endReason: EndReason;
}

const SessionContext = createContext<SessionValue | null>(null);

/** RN-M2-01: a sessão cai depois de 15 minutos sem uso. */
const DEFAULT_IDLE_SEC = 900;

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [auth, setAuth] = useState<{ operator: OperatorSummary; permissions: Permission[]; idleSec: number } | null>(null);
  const [endReason, setEndReason] = useState<EndReason>(null);
  const lastActivity = useRef(0);

  const apply = useCallback((s: AuthSession) => {
    setAuth({ operator: s.operator, permissions: s.permissions, idleSec: s.idleTimeoutSec || DEFAULT_IDLE_SEC });
    lastActivity.current = Date.now();
  }, []);

  // Restaura a sessão salva ao abrir o app.
  useEffect(() => {
    let alive = true;
    (async () => {
      const saved = await getRefreshToken().catch(() => null);
      if (!saved) return null;
      try {
        const s = await refreshSession();
        return canUseApp(s.operator.role) ? s : null;
      } catch (err) {
        if (!isApiError(err, 'network')) await clearTokens();
        return null;
      }
    })().then((s) => {
      if (!alive) return;
      if (s) apply(s);
      setStatus(s ? 'signedIn' : 'signedOut');
    });
    return () => {
      alive = false;
    };
  }, [apply]);

  const finish = useCallback(async (reason: EndReason, callApi: boolean) => {
    if (callApi) await authApi.logout().catch(() => undefined);
    await clearTokens();
    queryClient.clear();
    setAuth(null);
    setEndReason(reason);
    setStatus('signedOut');
  }, []);

  // A API recusou o refresh (expirado, revogado, acesso desativado).
  useEffect(() => {
    onSessionExpired(() => {
      void finish('expired', false).then(() => router.replace('/entrar'));
    });
    return () => onSessionExpired(null);
  }, [finish]);

  // Sem uso por mais que o limite: sai e volta para o login com o aviso.
  const idleSec = auth?.idleSec ?? DEFAULT_IDLE_SEC;
  useEffect(() => {
    if (status !== 'signedIn') return;
    const check = () => {
      if (Date.now() - lastActivity.current > idleSec * 1000) {
        void finish('idle', true).then(() => router.replace('/entrar'));
      }
    };
    const timer = setInterval(check, 15_000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [status, idleSec, finish]);

  const signIn = useCallback(
    async (s: AuthSession) => {
      queryClient.clear();
      await saveTokens(s);
      apply(s);
      setEndReason(null);
      setStatus('signedIn');
    },
    [apply],
  );

  const signOut = useCallback((reason: EndReason = null) => finish(reason, true), [finish]);

  const value = useMemo<SessionValue>(
    () => ({ status, operator: auth?.operator ?? null, permissions: auth?.permissions ?? [], signIn, signOut, endReason }),
    [status, auth, signIn, signOut, endReason],
  );

  return (
    <SessionContext.Provider value={value}>
      {/* Qualquer toque conta como uso (não captura o toque, só anota a hora). */}
      <View
        style={{ flex: 1 }}
        onStartShouldSetResponderCapture={() => {
          lastActivity.current = Date.now();
          return false;
        }}>
        {children}
      </View>
    </SessionContext.Provider>
  );
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession precisa estar dentro de <SessionProvider>');
  return ctx;
}

/** Quem está logado, para `can()` e `inScope()`. */
export function useWho() {
  const { operator, permissions } = useSession();
  return operator ? { role: operator.role, permissions, networkWide: operator.networkWide, stationScope: operator.stationScope } : null;
}
