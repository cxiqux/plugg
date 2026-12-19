import { api } from './client';
import { listData, qk, useApiQuery, usePagedQuery } from './query';
import type { Card, LedgerEntry, Page, PixCharge, StatementRow, Wallet } from './types';

export const useWallet = (opts: { refetchInterval?: number | false } = {}) =>
  useApiQuery<Wallet>(qk.wallet, '/v1/wallet', { refetchInterval: opts.refetchInterval, staleTime: 10_000 });

/** Extrato já agrupado pela API: uma linha por recarga, com o recibo salvo. */
export const useStatement = () => usePagedQuery<StatementRow>(qk.statement, '/v1/wallet/statement');

export const useCards = () => useApiQuery<Page<Card>, Card[]>(qk.cards, '/v1/wallet/cards', { select: listData });

/**
 * Cobrança Pix. A mesma Idempotency-Key devolve a mesma cobrança (até 24 h).
 * Acima do limite diário a API pede step-up (401 step_up_required): repita com a mesma chave e o token.
 */
export function createPix(amountCents: number, idempotencyKey: string, stepUpToken?: string) {
  return api<PixCharge>('/v1/wallet/pix', {
    method: 'POST',
    body: { amountCents },
    auth: true,
    headers: { 'Idempotency-Key': idempotencyKey, ...(stepUpToken ? { 'X-Step-Up-Token': stepUpToken } : {}) },
  });
}

/** Cupom: devolve o lançamento `promo` criado. */
export const redeemCoupon = (code: string) =>
  api<LedgerEntry>('/v1/wallet/coupons/redeem', { method: 'POST', body: { code: code.trim() }, auth: true });

export interface NewCard {
  /** Token gerado pelo SDK do gateway no aparelho (o número do cartão nunca passa pela API). */
  gatewayToken: string;
  brand: string;
  funding: 'credit' | 'debit';
  last4: string;
  nickname?: string;
}

export const addCard = (card: NewCard, stepUpToken: string) =>
  api<Card>('/v1/wallet/cards', { method: 'POST', body: card, auth: true, headers: { 'X-Step-Up-Token': stepUpToken } });

export const updateCard = (id: string, body: { isDefault?: true; nickname?: string | null }) =>
  api<Card>(`/v1/wallet/cards/${id}`, { method: 'PATCH', body, auth: true });

export const deleteCard = (id: string) => api<void>(`/v1/wallet/cards/${id}`, { method: 'DELETE', auth: true });
