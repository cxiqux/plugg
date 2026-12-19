import { focusManager, QueryClient, useQuery, type QueryKey } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router/react-navigation';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { api } from './client';
import { isApiError } from './errors';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // 4xx é resposta definitiva da API (validação, 404, 403): não adianta repetir.
      retry: (count, err) => !(isApiError(err) && err.status >= 400 && err.status < 500) && count < 2,
      staleTime: 10_000,
    },
    mutations: { retry: false },
  },
});

/** Chaves de cache por domínio (para invalidar depois de uma ação). */
export const qk = {
  me: ['me'] as const,
  stations: ['stations'] as const,
  overview: ['overview'] as const,
  live: (stationId: string) => ['live', stationId] as const,
  daySessions: (stationId: string) => ['daySessions', stationId] as const,
  session: (id: string) => ['session', id] as const,
  alerts: (params: object) => ['alerts', params] as const,
  command: (id: string) => ['command', id] as const,
  chargerCommands: (chargerId: string) => ['chargerCommands', chargerId] as const,
  memberships: (view: string) => ['memberships', view] as const,
};

/** Depois de um comando, estorno, alerta ou decisão sobre morador: tudo que mostra a rede ao vivo. */
export function invalidateOperation() {
  for (const key of ['live', 'stations', 'overview', 'daySessions', 'session', 'alerts', 'chargerCommands', 'memberships']) {
    void queryClient.invalidateQueries({ queryKey: [key] });
  }
}

/** Liga o "foco" do React Query ao app em primeiro plano (atualiza ao voltar para o app). */
export function useAppFocusManager() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (status) => focusManager.setFocused(status === 'active'));
    return () => sub.remove();
  }, []);
}

/** GET autenticado que só fica "inscrito" (e só faz polling) com a tela em foco. */
export function useApiQuery<T, R = T>(
  key: QueryKey,
  path: string,
  opts: {
    enabled?: boolean;
    refetchInterval?: number | false | ((data: T | undefined) => number | false);
    staleTime?: number;
    select?: (data: T) => R;
  } = {},
) {
  const focused = useIsFocused();
  return useQuery<T, Error, R>({
    queryKey: key,
    queryFn: () => api<T>(path, { auth: true }),
    enabled: opts.enabled,
    staleTime: opts.staleTime,
    select: opts.select,
    subscribed: focused,
    refetchInterval:
      typeof opts.refetchInterval === 'function'
        ? (q) => (opts.refetchInterval as (d: T | undefined) => number | false)(q.state.data)
        : opts.refetchInterval,
  });
}
