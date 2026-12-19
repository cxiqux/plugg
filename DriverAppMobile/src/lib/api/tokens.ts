import * as SecureStore from '@/lib/secure-store';

/** Escopo do token: `profile` só libera completar o cadastro (primeiro login social). */
export type TokenScope = 'full' | 'profile';

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  scope: TokenScope;
}

const REFRESH_KEY = 'plugga.refresh_token';
const SCOPE_KEY = 'plugga.token_scope';

/** Access token vive só em memória (15 min); o refresh fica no Keychain/Keystore. */
let accessToken: string | null = null;
let expiredListener: (() => void) | null = null;

export const getAccessToken = () => accessToken;

export async function saveTokens(t: Tokens): Promise<void> {
  accessToken = t.accessToken;
  await SecureStore.setItemAsync(REFRESH_KEY, t.refreshToken);
  await SecureStore.setItemAsync(SCOPE_KEY, t.scope);
}

export const getRefreshToken = () => SecureStore.getItemAsync(REFRESH_KEY);

export async function getSavedScope(): Promise<TokenScope> {
  return (await SecureStore.getItemAsync(SCOPE_KEY)) === 'profile' ? 'profile' : 'full';
}

export async function clearTokens(): Promise<void> {
  accessToken = null;
  await Promise.all([SecureStore.deleteItemAsync(REFRESH_KEY), SecureStore.deleteItemAsync(SCOPE_KEY)]).catch(
    () => undefined,
  );
}

/** A sessão provider registra aqui para saber quando a API recusou o refresh. */
export function onSessionExpired(cb: (() => void) | null) {
  expiredListener = cb;
}

export function notifySessionExpired() {
  expiredListener?.();
}
