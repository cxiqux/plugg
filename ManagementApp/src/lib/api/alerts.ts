import { api, qs } from './client';
import { qk, useApiQuery } from './query';
import type { Alert, Page } from './types';

export type AlertFilter = { status: 'active' | 'resolved'; stationId?: string };

/** Ordenados pela API por severidade e idade (resolvidos: os mais recentes primeiro). */
export const useAlerts = (filter: AlertFilter) =>
  useApiQuery<Page<Alert>, Alert[]>(qk.alerts(filter), `/v1/operator/alerts${qs({ status: filter.status, stationId: filter.stationId })}`, {
    select: (p) => p.data,
    refetchInterval: 15_000,
  });

export const assumeAlert = (id: string) => api<Alert>(`/v1/operator/alerts/${id}/assume`, { method: 'POST', auth: true });

/** Crítico só fecha por aqui (RN-M2-06). */
export const resolveAlert = (id: string, note: string) =>
  api<Alert>(`/v1/operator/alerts/${id}/resolve`, { method: 'POST', body: { note }, auth: true });
