import { useInfiniteQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router/react-navigation';

import { api, qs } from './client';
import { qk, useApiQuery } from './query';
import type { Membership, MembershipAction, MembershipPage } from './types';

/** `closed`: recusados, removidos e cancelados. */
export type MembershipView = 'requested' | 'approved' | 'closed';

const PAGE = 50;

/** Moradores dos condomínios do escopo, pedidos mais recentes primeiro. */
export function useMemberships(view: MembershipView) {
  const focused = useIsFocused();
  return useInfiniteQuery({
    queryKey: qk.memberships(view),
    queryFn: ({ pageParam }) => api<MembershipPage>(`/v1/operator/memberships${qs({ status: view, limit: PAGE, cursor: pageParam })}`, { auth: true }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.cursor,
    select: (d) => d.pages.flatMap((p) => p.data),
    subscribed: focused,
    refetchInterval: 30_000,
  });
}

/** Quantos pedidos esperam decisão no escopo inteiro. */
export const usePendingResidents = (enabled: boolean) =>
  useApiQuery<MembershipPage, number>(qk.memberships('pending'), `/v1/operator/memberships${qs({ status: 'requested', limit: 1 })}`, {
    enabled,
    select: (p) => p.meta.pending,
    refetchInterval: 30_000,
  });

/** Recusar e remover pedem motivo; o morador o lê no aviso do celular. */
export const decideMembership = (id: string, action: MembershipAction, reason?: string) =>
  api<Membership>(`/v1/operator/memberships/${id}/${action}`, { method: 'POST', body: reason ? { reason } : {}, auth: true });
