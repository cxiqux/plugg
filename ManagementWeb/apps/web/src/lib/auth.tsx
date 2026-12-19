'use client';

import { ApiError, can as canDo, canUsePortal, type AuthSession, type Me, type Permission } from '@plugga/core';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';
import { api, bindSessionCallbacks } from './api';
import { sessionStore, tokenStore, type SessionSnapshot } from './session';

// A API recusou o refresh: a tela volta para o login.
bindSessionCallbacks({
  expired: () => sessionStore.signOut('expired'),
  activity: () => {},
});

export function useSession(): SessionSnapshot {
  return useSyncExternalStore(sessionStore.subscribe, sessionStore.getSnapshot, sessionStore.getServerSnapshot);
}

/** Perfil do operador logado (use dentro do portal, onde a sessão já foi garantida). */
export function useMe(): Me {
  const s = useSession();
  if (s.status !== 'authenticated') throw new Error('useMe fora de uma sessão autenticada');
  return s.me;
}

/** `can('commands.send', stationId?)`: esconde menu e botão. A API revalida sempre. */
export function useCan() {
  const s = useSession();
  const me = s.status === 'authenticated' ? s.me : null;
  return useCallback(
    (permission: Permission, stationId?: string | null) => canDo(me, permission, stationId !== undefined ? { stationId } : {}),
    [me],
  );
}

/**
 * Conclui o login (senha + TOTP, cadastro do autenticador ou convite): guarda os tokens,
 * lê o perfil completo (alçada e rede não vêm na sessão) e abre o portal. Só conta de cliente entra:
 * a equipe RecarPlug usa o portal interno (M4), e o operador, só o app.
 */
export async function completeSignIn(session: AuthSession): Promise<Me> {
  if (!session.client) {
    void api.auth.logout(session.accessToken).catch(() => undefined);
    throw new ApiError(403, 'team_account', 'Esta conta é da equipe RecarPlug. Use o portal interno.');
  }
  if (!canUsePortal(session.operator.role)) {
    void api.auth.logout(session.accessToken).catch(() => undefined);
    throw new ApiError(403, 'app_only', 'Acesso só pelo app de gestão');
  }
  tokenStore.clear();
  tokenStore.save(session);
  try {
    const me = await api.me();
    sessionStore.signIn(me);
    return me;
  } catch (err) {
    tokenStore.clear();
    throw err;
  }
}

export function useLogout() {
  const qc = useQueryClient();
  return useCallback(
    async (reason: 'idle' | 'logout' = 'logout') => {
      // Guarda o token antes de limpar a sessão local; a revogação na API segue em segundo plano.
      const access = tokenStore.getAccess();
      sessionStore.signOut(reason);
      qc.clear();
      if (access) void api.auth.logout(access).catch(() => undefined);
    },
    [qc],
  );
}
