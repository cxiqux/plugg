/**
 * Cliente da ManagementAPI para o navegador. Configuração em apps/web/.env.local (ver .env.example).
 * O portal interno usa as mesmas rotas do Gestão (/v1/operator e /v1/manage), com a conta da equipe.
 */
import { createApiClient, createManagementApi } from '@plugga/core';
import { tokenStore } from './session';

/** Base da ManagementAPI (porta 3090 em dev). */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3090';
/** `public_client_id` da rede, enviado como X-Client-Id no login. Vazio = a API resolve pelo domínio. */
export const CLIENT_ID = process.env.NEXT_PUBLIC_CLIENT_ID || null;
/** Portal Gestão, do cliente: o convite de uma conta de cliente (o Dono) abre lá. */
export const GESTAO_URL = process.env.NEXT_PUBLIC_GESTAO_URL ?? 'http://localhost:3100';

let onExpired: (() => void) | null = null;
let onActivity: (() => void) | null = null;

/** O provedor de sessão registra o que fazer quando a API recusa o refresh e a cada uso. */
export function bindSessionCallbacks(cb: { expired: () => void; activity: () => void }) {
  onExpired = cb.expired;
  onActivity = cb.activity;
}

const client = createApiClient({
  baseUrl: API_URL,
  clientId: CLIENT_ID,
  tokens: tokenStore,
  onSessionExpired: () => onExpired?.(),
  onActivity: () => onActivity?.(),
});

export const api = createManagementApi(client);
