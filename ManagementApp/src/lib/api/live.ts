import { useQuery } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router/react-navigation';

import { spDayStartIso } from '@/lib/format';

import { api, qs } from './client';
import { qk, useApiQuery } from './query';
import type { NetworkOverview, OperatorStation, Page, Session, StationLive } from './types';

/** Estações do escopo (nome e endereço para os filtros e a conta). */
export const useStations = () =>
  useApiQuery<Page<OperatorStation>, OperatorStation[]>(qk.stations, '/v1/operator/stations', {
    select: (p) => p.data,
    refetchInterval: 30_000,
  });

/** A rede inteira do escopo: números do dia, de agora e uma linha por estação (tela inicial e lista). */
export const useOverview = () =>
  useApiQuery<NetworkOverview>(qk.overview, '/v1/operator/overview', {
    refetchInterval: 10_000,
    staleTime: 5_000,
  });

/** Conectores, sessões em andamento e números do dia da estação. A demonstração atualiza a cada 5 s. */
export const useStationLive = (stationId: string | undefined) =>
  useApiQuery<StationLive>(qk.live(stationId ?? ''), `/v1/operator/stations/${stationId}/live`, {
    enabled: Boolean(stationId),
    refetchInterval: 5_000,
    staleTime: 2_000,
  });

/** A API devolve no máximo 100 por página; o dia é lido seguindo o cursor (com um teto de segurança). */
const DAY_PAGE = 100;
const DAY_MAX_PAGES = 20;

/** Sessões de hoje da estação, mais recentes primeiro (só existe em /v1/manage na API). */
export function useDaySessions(stationId: string | undefined) {
  const focused = useIsFocused();
  return useQuery<Session[]>({
    queryKey: qk.daySessions(stationId ?? ''),
    enabled: Boolean(stationId),
    subscribed: focused,
    refetchInterval: 15_000,
    queryFn: async () => {
      const from = spDayStartIso();
      const all: Session[] = [];
      let cursor: string | null = null;
      for (let i = 0; i < DAY_MAX_PAGES; i++) {
        const page: Page<Session> = await api<Page<Session>>(
          `/v1/manage/sessions${qs({ stationId, from, limit: DAY_PAGE, cursor })}`,
          { auth: true },
        );
        all.push(...page.data);
        cursor = page.meta.cursor;
        if (!cursor) break;
      }
      return all;
    },
  });
}
