import { api } from './client';
import { qk, useApiQuery } from './query';
import type { RefundInput, RefundResult, SessionDetail } from './types';

const ACTIVE = ['authorizing', 'charging', 'stopping'];

/** Sessão com energia e valor parciais; atualiza a cada 5 s enquanto está em andamento. */
export const useSessionDetail = (id: string | undefined) =>
  useApiQuery<SessionDetail>(qk.session(id ?? ''), `/v1/operator/sessions/${id}`, {
    enabled: Boolean(id),
    staleTime: 2_000,
    refetchInterval: (s) => (s && ACTIVE.includes(s.state) ? 5_000 : false),
  });

export const isSessionActive = (s: { state: string }) => ACTIVE.includes(s.state);

/** Estorno até a alçada (RN-M2-04). Uma Idempotency-Key por intenção; `ticketId` só se houver. */
export const refundSession = (sessionId: string, input: RefundInput, idempotencyKey: string) =>
  api<RefundResult>(`/v1/operator/sessions/${sessionId}/refunds`, {
    method: 'POST',
    body: input,
    auth: true,
    headers: { 'Idempotency-Key': idempotencyKey },
  });
