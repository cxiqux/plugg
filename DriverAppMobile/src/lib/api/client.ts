import * as Crypto from 'expo-crypto';

import { config } from '@/lib/config';
import { devicePlatform, getFingerprint } from '@/lib/device';

import { clearTokens, getAccessToken, getRefreshToken, notifySessionExpired, saveTokens, type Tokens } from './tokens';

/** Erro da API (application/problem+json) ou de rede (`code: 'network'`, status 0). */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const isApiError = (e: unknown, code?: string): e is ApiError =>
  e instanceof ApiError && (code === undefined || e.code === code);

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** multipart/form-data (o fetch define o boundary; não mandar Content-Type). */
  form?: FormData;
  /** Envia o Bearer e, em 401, tenta um refresh antes de desistir. */
  auth?: boolean;
  headers?: Record<string, string>;
}

async function send<T>(path: string, opts: RequestOptions, accessToken: string | null): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Client-Id': config.clientId,
    'X-Device-Platform': devicePlatform,
    'X-Device-Fingerprint': await getFingerprint(),
    ...opts.headers,
  };
  if (opts.body !== undefined && !opts.form) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.requestTimeoutMs);
  let res: Response;
  try {
    res = await fetch(`${config.apiUrl}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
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

  if (!res.ok) {
    const { status: _s, code, detail, type: _t, title, instance: _i, ...extra } = (data ?? {}) as Record<string, unknown>;
    const retryAfter = res.headers.get('retry-after');
    if (retryAfter && extra.retryAfterSec === undefined) extra.retryAfterSec = Number(retryAfter);
    throw new ApiError(
      res.status,
      typeof code === 'string' ? code : `http_${res.status}`,
      typeof detail === 'string' ? detail : typeof title === 'string' ? title : `Erro ${res.status}`,
      extra,
    );
  }
  return data as T;
}

// ── Refresh com single-flight: a API rotaciona o refresh e trata reuso como ataque
//    (revoga a família), então duas renovações em paralelo derrubariam a sessão. ──
let refreshing: Promise<Tokens> | null = null;

export function refreshSession(): Promise<Tokens> {
  refreshing ??= (async () => {
    const refreshToken = await getRefreshToken();
    if (!refreshToken) throw new ApiError(401, 'invalid_refresh', 'Sessão expirada; entre novamente');
    try {
      const t = await send<Omit<Tokens, 'expiresIn'> & { expiresIn: number }>(
        '/v1/auth/refresh',
        { method: 'POST', body: { refreshToken, fingerprint: await getFingerprint() } },
        null,
      );
      await saveTokens(t);
      return t;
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
    // Access token vencido ou na denylist: renova uma vez e repete.
    if (isApiError(err) && err.status === 401 && err.code === 'unauthorized') {
      const fresh = await refreshSession();
      return send<T>(path, opts, fresh.accessToken);
    }
    throw err;
  }
}

/** Chave para POSTs que não podem repetir efeito (recarga, Pix, resgate). Gere uma por intenção. */
export const newIdempotencyKey = (): string => Crypto.randomUUID();

/** Envia um arquivo local (uri do picker) como multipart, campo `file`. */
export function upload<T>(path: string, file: { uri: string; name: string; type: string }): Promise<T> {
  const form = new FormData();
  // No React Native o FormData aceita { uri, name, type } para arquivos do aparelho.
  form.append('file', file as unknown as Blob);
  return api<T>(path, { method: 'POST', form, auth: true });
}

/** Monta a query string ignorando valores vazios. */
export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}
