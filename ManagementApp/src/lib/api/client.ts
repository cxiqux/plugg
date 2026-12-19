import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

import { config } from '@/lib/config';
import { handle as mockHandle } from '@/mock/server';

import { ApiError, isApiError } from './errors';
import { clearTokens, getAccessToken, getRefreshToken, notifySessionExpired, saveTokens } from './tokens';
import type { AuthSession } from './types';

export { ApiError, isApiError };

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Envia o Bearer e, em 401, tenta um refresh antes de desistir. */
  auth?: boolean;
  headers?: Record<string, string>;
}

/** Corpo de erro problem+json → ApiError. */
function toError(status: number, data: unknown): ApiError {
  const { status: _s, code, detail, type: _t, title, instance: _i, ...extra } = (data ?? {}) as Record<string, unknown>;
  return new ApiError(
    status,
    typeof code === 'string' ? code : `http_${status}`,
    typeof detail === 'string' ? detail : typeof title === 'string' ? title : `Erro ${status}`,
    extra,
  );
}

async function send<T>(path: string, opts: RequestOptions, token: string | null): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Client-Id': config.clientId,
    'X-Device-Platform': Platform.OS,
    ...opts.headers,
  };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const method = opts.method ?? 'GET';

  // Sem URL da API: o backend simulado responde no lugar da rede (mesmas rotas e erros).
  if (config.mock || !config.apiUrl) {
    const res = await mockHandle({ method, path, headers, body: opts.body });
    if (res.status >= 400) throw toError(res.status, res.body);
    return (res.status === 204 ? undefined : res.body) as T;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  let res: Response;
  try {
    res = await fetch(`${config.apiUrl}${path}`, {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(0, 'network', 'Não foi possível falar com o servidor');
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 204) return undefined as T;
  const isJson = (res.headers.get('content-type') ?? '').includes('json');
  const data = isJson ? await res.json().catch(() => null) : null;
  if (!res.ok) throw toError(res.status, data);
  return data as T;
}

// Refresh de uma vez só: a API rotaciona o refresh e trata reuso como ataque (revoga a família).
let refreshing: Promise<AuthSession> | null = null;

export function refreshSession(): Promise<AuthSession> {
  refreshing ??= (async () => {
    const refreshToken = await getRefreshToken();
    if (!refreshToken) throw new ApiError(401, 'unauthorized', 'Sessão expirada');
    try {
      const s = await send<AuthSession>('/v1/operator/auth/refresh', { method: 'POST', body: { refreshToken } }, null);
      await saveTokens(s);
      return s;
    } catch (err) {
      // Só derruba a sessão quando a API recusou; sem rede, mantém para tentar depois.
      if (isApiError(err) && err.status === 401) {
        await clearTokens();
        notifySessionExpired();
      }
      throw err;
    }
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  if (!opts.auth) return send<T>(path, opts, null);
  let token = getAccessToken();
  if (!token) token = (await refreshSession()).accessToken;
  try {
    return await send<T>(path, opts, token);
  } catch (err) {
    // Access token vencido: renova uma vez e repete.
    if (isApiError(err) && err.status === 401 && err.code === 'unauthorized') {
      const fresh = await refreshSession();
      return send<T>(path, opts, fresh.accessToken);
    }
    throw err;
  }
}

/** Chave para POST que não pode repetir efeito (estorno). Gere uma por intenção. */
export const newIdempotencyKey = (): string => Crypto.randomUUID();

/** Monta a query string ignorando valores vazios. */
export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}
