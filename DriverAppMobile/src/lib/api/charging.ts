import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router/react-navigation';

import { api, qs } from './client';
import { qk, useApiQuery, usePagedQuery } from './query';
import {
  ACTIVE_SESSION_STATES,
  type CurrentType,
  type HistoryItem,
  type LiveSession,
  type PayMethod,
  type Page,
  type Receipt,
  type ResolvedConnector,
  type StartChannel,
  type Station,
} from './types';

// ───────────── Estações ─────────────

export interface StationFilters {
  lat?: number;
  lng?: number;
  current?: CurrentType;
  availableOnly?: boolean;
}

/** Mapa ao vivo: com lat/lng a API ordena por distância (50 mais próximas). */
export function useStations(filters: StationFilters) {
  // Coordenadas arredondadas (~100 m) para não trocar a chave do cache a cada leitura do GPS.
  const params = {
    lat: filters.lat !== undefined ? Number(filters.lat.toFixed(3)) : undefined,
    lng: filters.lng !== undefined ? Number(filters.lng.toFixed(3)) : undefined,
    current: filters.current,
    availableOnly: filters.availableOnly ? 'true' : undefined,
  };
  return useApiQuery<Page<Station>, Station[]>(qk.stations(params), `/v1/stations${qs(params)}`, {
    select: (p) => p.data,
    refetchInterval: 20_000,
    staleTime: 5_000,
  });
}

export const useStation = (id: string) =>
  useApiQuery<Station>(qk.station(id), `/v1/stations/${id}`, { refetchInterval: 15_000, staleTime: 5_000 });

/** QR lido pela câmera ou código impresso → conector, tarifa e se dá para iniciar. */
export const resolveConnector = (input: { qr: string } | { code: string }) =>
  api<ResolvedConnector>('/v1/connectors/resolve', { method: 'POST', body: input, auth: true });

/** Resolve pelo código público (consulta, sem efeito) e mantém atualizado com a tela aberta. */
export function useResolvedConnector(code: string | undefined) {
  const focused = useIsFocused();
  return useQuery({
    queryKey: qk.resolve(code ?? ''),
    queryFn: () => resolveConnector({ code: code! }),
    enabled: Boolean(code),
    subscribed: focused,
    staleTime: 0,
    refetchInterval: 15_000,
  });
}

// ───────────── Recargas ─────────────

export interface StartSessionInput {
  connectorId: string;
  vehicleId?: string;
  method: PayMethod;
  cardId?: string;
  channel: Exclude<StartChannel, 'reservation'>;
  socStartPct?: number;
}

/** POST /v1/sessions (Idempotency-Key obrigatória: a mesma chave nunca manda dois RemoteStart). */
export const startSession = (input: StartSessionInput, idempotencyKey: string) =>
  api<{ sessionId: string; state: 'authorizing' }>('/v1/sessions', {
    method: 'POST',
    body: input,
    auth: true,
    headers: { 'Idempotency-Key': idempotencyKey },
  });

/** Acompanhamento ao vivo, no ritmo que a API pede (pollAfterSec); para sozinho quando termina. */
export const useLiveSession = (id: string) =>
  useApiQuery<LiveSession>(qk.session(id), `/v1/sessions/${id}`, {
    staleTime: 0,
    refetchInterval: (d) => (d ? (d.pollAfterSec ? d.pollAfterSec * 1000 : false) : 3000),
  });

export const setSocStart = (id: string, socStartPct: number) =>
  api<LiveSession>(`/v1/sessions/${id}`, { method: 'PATCH', body: { socStartPct }, auth: true });

export const stopSession = (id: string) =>
  api<{ sessionId: string; state: LiveSession['state'] }>(`/v1/sessions/${id}/stop`, { method: 'POST', body: { reason: 'user' }, auth: true });

/** Histórico paginado (inclui recargas em andamento). */
export const useHistory = () => usePagedQuery<HistoryItem>(qk.sessions, '/v1/sessions');

/** A API não tem rota da recarga ativa: procura nas mais recentes do histórico. */
export function useActiveSession() {
  return useApiQuery<Page<HistoryItem>, HistoryItem | null>([...qk.sessions, 'active'], '/v1/sessions?limit=5', {
    select: (p) => p.data.find((s) => ACTIVE_SESSION_STATES.includes(s.state)) ?? null,
    refetchInterval: 15_000,
    staleTime: 5_000,
  });
}

export async function findActiveSession(): Promise<HistoryItem | null> {
  const page = await api<Page<HistoryItem>>('/v1/sessions?limit=5', { auth: true });
  return page.data.find((s) => ACTIVE_SESSION_STATES.includes(s.state)) ?? null;
}

/** Recibo; no cartão ele só existe depois da captura (404 até lá). */
export const useReceipt = (sessionId: string, opts: { retryUntilIssued?: boolean } = {}) =>
  useApiQuery<Receipt>(qk.receipt(sessionId), `/v1/sessions/${sessionId}/receipt`, {
    staleTime: 60_000,
    refetchInterval: opts.retryUntilIssued ? (d) => (d ? false : 5000) : false,
  });
