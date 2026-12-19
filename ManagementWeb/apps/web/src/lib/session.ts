/**
 * Sessão do operador no navegador, toda no sessionStorage (some ao fechar a aba):
 * - access token (5 min) com o vencimento, para recarregar a página sem gastar um refresh
 *   (a API aceita 10 refresh por minuto por IP);
 * - refresh token, perfil (/me) e último uso.
 * Em produção o refresh deve ir para um cookie httpOnly; ver README.
 *
 * A sessão é um "external store" lido com useSyncExternalStore: no servidor o estado é
 * `loading`, no navegador vem do sessionStorage, sem efeito que troca estado na montagem.
 */
import type { AuthSession, Me, TokenStore } from '@plugga/core';

/** A API derruba a sessão depois de `idleTimeoutSec` sem uso (900 s); o portal segue o mesmo tempo. */
export const DEFAULT_IDLE_SEC = 900;
/** Aviso antes de cair. */
export const IDLE_WARNING_MS = 60_000;

const K_ACCESS = 'plugga.access';
const K_REFRESH = 'plugga.refresh';
const K_ACTIVITY = 'plugga.lastActivity';
const K_PROFILE = 'plugga.profile';

export type SessionSnapshot =
  | { status: 'loading' }
  | { status: 'anonymous'; reason: 'idle' | 'expired' | 'logout' | null }
  | { status: 'authenticated'; me: Me };

/** Renova um pouco antes de vencer, para não mandar token vencido. */
const ACCESS_MARGIN_MS = 30_000;

let access: { token: string; exp: number } | null = null;

function ss(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

function readAccess(): { token: string; exp: number } | null {
  const raw = ss()?.getItem(K_ACCESS);
  if (!raw) return null;
  try {
    const a = JSON.parse(raw) as { token?: unknown; exp?: unknown };
    return typeof a.token === 'string' && typeof a.exp === 'number' ? { token: a.token, exp: a.exp } : null;
  } catch {
    return null;
  }
}

function readActivity(): number | null {
  const v = Number(ss()?.getItem(K_ACTIVITY));
  return Number.isFinite(v) && v > 0 ? v : null;
}

function readProfile(): Me | null {
  const raw = ss()?.getItem(K_PROFILE);
  if (!raw) return null;
  try {
    const me = JSON.parse(raw) as Me;
    return Array.isArray(me.permissions) ? me : null;
  } catch {
    return null;
  }
}

/** Tempo sem uso que derruba a sessão, em ms. */
export const idleLimitMs = (me: Pick<Me, 'idleTimeoutSec'> | null | undefined) => (me?.idleTimeoutSec || DEFAULT_IDLE_SEC) * 1000;

function readSnapshot(): SessionSnapshot {
  const refresh = ss()?.getItem(K_REFRESH);
  const me = readProfile();
  if (!refresh || !me) return { status: 'anonymous', reason: null };
  const last = readActivity();
  if (!last || Date.now() - last > idleLimitMs(me)) return { status: 'anonymous', reason: 'idle' };
  return { status: 'authenticated', me };
}

const LOADING: SessionSnapshot = { status: 'loading' };
let snapshot: SessionSnapshot | null = null;
const listeners = new Set<() => void>();

function emit(next: SessionSnapshot) {
  snapshot = next;
  for (const l of listeners) l();
}

export const sessionStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  getSnapshot(): SessionSnapshot {
    snapshot ??= readSnapshot();
    return snapshot;
  },
  getServerSnapshot: (): SessionSnapshot => LOADING,

  /** Login concluído: tokens já salvos, perfil completo do /me. Conta como uso. */
  signIn(me: Me) {
    ss()?.setItem(K_PROFILE, JSON.stringify(me));
    markActivity();
    emit({ status: 'authenticated', me });
  },
  /** Perfil atualizado (GET /me): papel, escopo e alçada podem ter mudado. */
  updateProfile(me: Me) {
    if (snapshot?.status !== 'authenticated') return;
    ss()?.setItem(K_PROFILE, JSON.stringify(me));
    emit({ status: 'authenticated', me });
  },
  signOut(reason: 'idle' | 'expired' | 'logout') {
    tokenStore.clear();
    emit({ status: 'anonymous', reason });
  },
};

export const tokenStore: TokenStore = {
  getAccess() {
    access ??= readAccess();
    return access && Date.now() < access.exp ? access.token : null;
  },
  getRefresh: () => ss()?.getItem(K_REFRESH) ?? null,
  // O refresh roda também por causa do polling em segundo plano, então não conta como uso.
  save(s: AuthSession) {
    access = { token: s.accessToken, exp: Date.now() + s.expiresIn * 1000 - ACCESS_MARGIN_MS };
    ss()?.setItem(K_ACCESS, JSON.stringify(access));
    ss()?.setItem(K_REFRESH, s.refreshToken);
    // A sessão nova traz papel, escopo e permissões atuais; alçada e rede continuam as do último /me.
    const me = readProfile();
    if (me) {
      const next: Me = { ...me, ...s.operator, permissions: s.permissions, idleTimeoutSec: s.idleTimeoutSec };
      ss()?.setItem(K_PROFILE, JSON.stringify(next));
      if (snapshot?.status === 'authenticated') emit({ status: 'authenticated', me: next });
    }
  },
  clear() {
    access = null;
    ss()?.removeItem(K_ACCESS);
    ss()?.removeItem(K_REFRESH);
    ss()?.removeItem(K_PROFILE);
    ss()?.removeItem(K_ACTIVITY);
  },
};

/** Uso real da pessoa (clique, tecla, rolagem). O polling da tela não conta. */
export function markActivity(at: number = Date.now()) {
  ss()?.setItem(K_ACTIVITY, String(at));
}

export const lastActivity = readActivity;
