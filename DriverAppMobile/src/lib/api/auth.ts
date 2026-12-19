import { devicePlatform, getFingerprint } from '@/lib/device';

import { api } from './client';
import type { Tokens } from './tokens';

/** Códigos de verificação só por SMS. */
export type OtpChannel = 'sms';

/**
 * POST /v1/auth/login. Aparelho ainda não confiável → ApiError `mfa_required`
 * com `extra.challengeId` e `extra.channel` (segue para /v1/auth/otp/verify).
 */
export async function login(identifier: string, password: string): Promise<Tokens> {
  const ident = identifier.trim();
  const byEmail = ident.includes('@');
  return api<Tokens>('/v1/auth/login', {
    method: 'POST',
    body: {
      ...(byEmail ? { email: ident.toLowerCase() } : { phone: ident }),
      password,
      fingerprint: await getFingerprint(),
      platform: devicePlatform,
    },
  });
}

export interface SignupInput {
  fullName: string;
  cpf: string;
  email: string;
  phone: string;
  password: string;
  consents: { purpose: 'terms' | 'location' | 'marketing'; version: string }[];
}

export interface SignupResult {
  driverId: string;
  status: 'pending_bureau';
  /** Um único desafio, por SMS para o celular informado; o e-mail fica sem confirmação. */
  otpChallenges: { challengeId: string; channel: OtpChannel }[];
}

/**
 * POST /v1/drivers. O aparelho vai pelos headers (fingerprint/plataforma) e fica confiável
 * na primeira confirmação de código. Erros: validation_error (extra.errors[]),
 * duplicate_document (extra.field = cpf | email | phone), rate_limited.
 */
export function signup(input: SignupInput): Promise<SignupResult> {
  return api<SignupResult>('/v1/drivers', { method: 'POST', body: input });
}

/** Confirma o código de 6 dígitos (login em aparelho novo / cadastro) e devolve os tokens. */
export function verifyOtp(challengeId: string, code: string): Promise<Tokens> {
  return api<Tokens>('/v1/auth/otp/verify', { method: 'POST', body: { challengeId, code } });
}

export function resendOtp(challengeId: string): Promise<{ challengeId: string; channel: OtpChannel }> {
  return api('/v1/auth/otp/resend', { method: 'POST', body: { challengeId } });
}

/** Encerra a família de sessões deste aparelho. */
export function logout(): Promise<void> {
  return api<void>('/v1/auth/logout', { method: 'POST', auth: true });
}

// ───────────── Step-up (ações sensíveis) ─────────────

/** Envia um código por SMS para o celular confirmado (5 por 5 min). */
export function requestStepUpCode(): Promise<{ challengeId: string; channel: OtpChannel }> {
  return api('/v1/auth/step-up', { method: 'POST', body: {}, auth: true });
}

/** Confere o código de step-up e devolve o token de uso único (5 min) para o header X-Step-Up-Token. */
export function verifyStepUpOtp(challengeId: string, code: string): Promise<{ stepUpToken: string; expiresIn: number }> {
  return api('/v1/auth/otp/verify', { method: 'POST', body: { challengeId, code } });
}

/** Confere o código enviado ao novo celular (troca de celular). */
export function verifyContactOtp(challengeId: string, code: string): Promise<{ updated: 'phone'; value: string }> {
  return api('/v1/auth/otp/verify', { method: 'POST', body: { challengeId, code } });
}

/** Encerra as sessões de todos os aparelhos (exige step-up). */
export function logoutAll(stepUpToken: string): Promise<void> {
  return api<void>('/v1/auth/logout-all', { method: 'POST', auth: true, headers: { 'X-Step-Up-Token': stepUpToken } });
}

// ───────────── Esqueci a senha ─────────────

/** Sempre 202 com um challengeId (não revela se o celular existe). O código vai por SMS. */
export function forgotPassword(phone: string): Promise<{ challengeId: string }> {
  return api('/v1/auth/password/forgot', { method: 'POST', body: { phone } });
}

/** Troca a senha e encerra todas as sessões. */
export function resetPassword(challengeId: string, code: string, newPassword: string): Promise<void> {
  return api<void>('/v1/auth/password/reset', { method: 'POST', body: { challengeId, code, newPassword } });
}
