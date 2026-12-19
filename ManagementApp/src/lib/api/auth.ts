import { api } from './client';
import { qk, useApiQuery } from './query';
import type { LoginResponse, Me } from './types';

/**
 * Senha + código do autenticador (2FA obrigatório, RN-M2-01). Sem autenticador cadastrado volta `enrollment`.
 * Sem `totp`, a API só confere a senha: certa → 401 `totp_required` (a tela então pede o código).
 */
export const login = (input: { email: string; password: string; totp?: string }) =>
  api<LoginResponse>('/v1/operator/auth/login', { method: 'POST', body: input });

/**
 * Esqueci minha senha: a API responde 202 sempre (não revela se o e-mail existe) e manda por e-mail o
 * link de redefinição, que abre no portal web (vale 60 minutos). O 2FA continua o mesmo.
 */
export const forgotPassword = (email: string) =>
  api<{ ok: true }>('/v1/operator/auth/password/forgot', { method: 'POST', body: { email } });

export const logout = () => api<void>('/v1/operator/auth/logout', { method: 'POST', auth: true });

/** Perfil lido do banco: papel, escopo e alçada de estorno. */
export const useMe = () => useApiQuery<Me>(qk.me, '/v1/operator/me', { staleTime: 60_000 });
