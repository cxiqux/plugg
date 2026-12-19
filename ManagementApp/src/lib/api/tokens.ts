import * as SecureStore from '@/lib/secure-store';

const REFRESH_KEY = 'recarplug-gestao.refresh_token';

/** Access token só em memória (5 min); o refresh fica no Keychain/Keystore. */
let accessToken: string | null = null;
let expiredListener: (() => void) | null = null;

export const getAccessToken = () => accessToken;

export async function saveTokens(t: { accessToken: string; refreshToken: string }): Promise<void> {
  accessToken = t.accessToken;
  await SecureStore.setItemAsync(REFRESH_KEY, t.refreshToken);
}

export const getRefreshToken = () => SecureStore.getItemAsync(REFRESH_KEY);

export async function clearTokens(): Promise<void> {
  accessToken = null;
  await SecureStore.deleteItemAsync(REFRESH_KEY).catch(() => undefined);
}

/** O SessionProvider registra aqui para saber quando a API recusou o refresh. */
export function onSessionExpired(cb: (() => void) | null) {
  expiredListener = cb;
}

export function notifySessionExpired() {
  expiredListener?.();
}
