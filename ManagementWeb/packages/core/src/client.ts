/**
 * Cliente HTTP da ManagementAPI, sem React e sem dependência de plataforma.
 * O web (e o futuro app) injeta onde guardar o token, o `fetch` e o X-Client-Id da rede.
 */
import { ApiError, isApiError } from './errors';
import type { AuthSession } from './types';

export const REFRESH_PATH = '/v1/operator/auth/refresh';

export interface TokenStore {
  getAccess(): string | null;
  getRefresh(): string | null;
  save(session: AuthSession): void;
  clear(): void;
}

export interface ClientConfig {
  baseUrl: string;
  tokens: TokenStore;
  /** `public_client_id` da rede; a API só lê no login, mas vai em todo pedido. */
  clientId?: string | null;
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  timeoutMs?: number;
  /** A API recusou o refresh: a tela volta para o login. */
  onSessionExpired?: () => void;
  /** Cada resposta autenticada conta como uso. */
  onActivity?: () => void;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Sem corpo, o pedido vai sem Content-Type (a API recusa JSON vazio). */
  body?: unknown;
  query?: Record<string, string | number | boolean | null | undefined>;
  /** Envia o Bearer e, em 401, tenta um refresh antes de desistir. Padrão: true. */
  auth?: boolean;
  /** Bearer explícito, sem refresh (ex.: logout depois de limpar a sessão local). */
  token?: string;
  headers?: Record<string, string>;
  /** Devolve o Response cru (CSV, SVG). */
  raw?: boolean;
}

/** Monta a query string ignorando valores vazios. */
export function qs(params: RequestOptions['query'] = {}): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

/** Chave para POSTs que não podem repetir efeito (estorno). Gere uma por intenção, não por tentativa. */
export const newIdempotencyKey = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`;

export type ApiClient = ReturnType<typeof createApiClient>;

export function createApiClient(cfg: ClientConfig) {
  const doFetch = cfg.fetch ?? ((input: string, init?: RequestInit) => fetch(input, init));
  const timeoutMs = cfg.timeoutMs ?? 20_000;

  async function send<T>(path: string, opts: RequestOptions, accessToken: string | null): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json', ...opts.headers };
    if (cfg.clientId) headers['X-Client-Id'] = cfg.clientId;
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await doFetch(`${cfg.baseUrl}${path}${qs(opts.query)}`, {
        method: opts.method ?? 'GET',
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: controller.signal,
      });
    } catch (e) {
      const aborted = e instanceof Error && e.name === 'AbortError';
      throw new ApiError(0, aborted ? 'timeout' : 'network', aborted ? 'Tempo esgotado' : 'Não foi possível falar com o servidor');
    } finally {
      clearTimeout(timer);
    }

    if (res.ok && opts.raw) return res as T;
    if (res.status === 204) return undefined as T;
    const isJson = (res.headers.get('content-type') ?? '').includes('json');
    const data = isJson ? await res.json().catch(() => null) : null;

    if (!res.ok) {
      const { status: _s, code, detail, type: _t, title, instance: _i, ...extra } = (data ?? {}) as Record<string, unknown>;
      void _s;
      void _t;
      void _i;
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

  // Refresh com fila única: a API rotaciona o refresh e trata reuso como ataque
  // (revoga a família), então duas renovações em paralelo derrubariam a sessão.
  let refreshing: Promise<AuthSession> | null = null;

  function refresh(): Promise<AuthSession> {
    refreshing ??= (async () => {
      const refreshToken = cfg.tokens.getRefresh();
      if (!refreshToken) throw new ApiError(401, 'session_expired', 'Sessão expirada; entre novamente');
      try {
        const s = await send<AuthSession>(REFRESH_PATH, { method: 'POST', body: { refreshToken } }, null);
        cfg.tokens.save(s);
        return s;
      } catch (err) {
        // Só derruba a sessão quando a API recusou; sem rede, mantém para tentar depois.
        if (isApiError(err) && err.status === 401) {
          cfg.tokens.clear();
          cfg.onSessionExpired?.();
        }
        throw err;
      }
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    if (opts.token) return send<T>(path, opts, opts.token);
    if (opts.auth === false) return send<T>(path, opts, null);

    let token = cfg.tokens.getAccess();
    if (!token) token = (await refresh()).accessToken;
    try {
      const out = await send<T>(path, opts, token);
      cfg.onActivity?.();
      return out;
    } catch (err) {
      // Access token vencido ou revogado (401 unauthorized): renova uma vez e repete.
      if (isApiError(err) && err.status === 401 && err.code === 'unauthorized') {
        const fresh = await refresh();
        const out = await send<T>(path, opts, fresh.accessToken);
        cfg.onActivity?.();
        return out;
      }
      throw err;
    }
  }

  return { request, refresh, clientId: cfg.clientId ?? null };
}
