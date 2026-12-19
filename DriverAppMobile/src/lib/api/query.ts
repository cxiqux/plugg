import { focusManager, QueryClient, useInfiniteQuery, useQuery, type QueryKey } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router/react-navigation';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { api, isApiError, qs } from './client';
import type { Page } from './types';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Erro 4xx é resposta definitiva da API (validação, 404, 403): não adianta repetir.
      retry: (count, err) => !(isApiError(err) && err.status >= 400 && err.status < 500) && count < 2,
      staleTime: 30_000,
    },
    mutations: { retry: false },
  },
});

/** Chaves de cache por domínio (para invalidar depois de uma alteração). */
export const qk = {
  profile: ['profile'] as const,
  vehicles: ['vehicles'] as const,
  places: ['places'] as const,
  memberships: ['memberships'] as const,
  cars: (brandId?: string, modelId?: string, yearId?: string) => ['cars', brandId ?? '', modelId ?? '', yearId ?? ''] as const,
  wallet: ['wallet'] as const,
  statement: ['statement'] as const,
  cards: ['cards'] as const,
  stations: (params: object) => ['stations', params] as const,
  station: (id: string) => ['station', id] as const,
  resolve: (code: string) => ['resolve', code] as const,
  sessions: ['sessions'] as const,
  session: (id: string) => ['session', id] as const,
  receipt: (sessionId: string) => ['receipt', sessionId] as const,
  tickets: ['tickets'] as const,
  ticket: (id: string) => ['ticket', id] as const,
  faq: ['faq'] as const,
  consents: ['consents'] as const,
  devices: ['devices'] as const,
};

/** Liga o "foco" do React Query ao app em primeiro plano (refetch ao voltar para o app). */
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

/** Para listas sem paginação ({ data, meta.cursor: null }). */
export const listData = <T,>(p: Page<T>): T[] => p.data;

/** Lista paginada por cursor ({ data, meta.cursor }). */
export function usePagedQuery<T>(key: QueryKey, path: string, params: Record<string, string | number | undefined> = {}, limit = 20) {
  const focused = useIsFocused();
  return useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) => api<Page<T>>(`${path}${qs({ ...params, limit, cursor: pageParam ?? undefined })}`, { auth: true }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.cursor,
    subscribed: focused,
    select: (d) => d.pages.flatMap((p) => p.data),
  });
}
