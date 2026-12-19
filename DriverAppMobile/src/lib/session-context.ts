import { useQuery } from '@tanstack/react-query';
import * as SecureStore from '@/lib/secure-store';

import { api } from '@/lib/api/client';
import type { ConnectorStandard, CurrentType, HistoryItem, Page, Station, Tariff } from '@/lib/api/types';

/**
 * O acompanhamento ao vivo (GET /v1/sessions/:id) não traz estação, conector nem tarifa.
 * Guardamos isso ao iniciar a recarga; se faltar (app reinstalado, outro aparelho),
 * recuperamos pelo histórico e pela estação.
 */
export interface SessionContext {
  stationId?: string;
  stationName: string;
  code?: string;
  standard: ConnectorStandard;
  current?: CurrentType;
  powerW?: number;
  tariff?: Tariff;
}

const key = (sessionId: string) => `plugga.session_ctx.${sessionId.replace(/[^A-Za-z0-9._-]/g, '')}`;

export async function saveSessionContext(sessionId: string, ctx: SessionContext): Promise<void> {
  await SecureStore.setItemAsync(key(sessionId), JSON.stringify(ctx)).catch(() => undefined);
}

async function loadSessionContext(sessionId: string): Promise<SessionContext | null> {
  const saved = await SecureStore.getItemAsync(key(sessionId)).catch(() => null);
  if (saved) {
    try {
      return JSON.parse(saved) as SessionContext;
    } catch {
      /* segue para a recuperação */
    }
  }
  // Recupera pelo histórico (nome da estação e padrão) e pela estação (tarifa do conector do mesmo padrão).
  const page = await api<Page<HistoryItem>>('/v1/sessions?limit=20', { auth: true });
  const item = page.data.find((s) => s.id === sessionId);
  if (!item) return null;
  const station = await api<Station>(`/v1/stations/${item.stationId}`, { auth: true }).catch(() => null);
  const same = station?.connectors.filter((c) => c.standard === item.connectorStandard) ?? [];
  const only = same.length === 1 ? same[0] : undefined;
  const ctx: SessionContext = {
    stationId: item.stationId,
    stationName: item.stationName,
    standard: item.connectorStandard,
    code: only?.publicCode,
    current: only?.current,
    powerW: only?.powerW,
    tariff: only?.tariff,
  };
  await saveSessionContext(sessionId, ctx);
  return ctx;
}

export const useSessionContext = (sessionId: string) =>
  useQuery({
    queryKey: ['sessionCtx', sessionId],
    queryFn: () => loadSessionContext(sessionId),
    staleTime: Infinity,
  });
