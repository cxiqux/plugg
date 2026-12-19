/**
 * Configuração da API. Valores vêm de `.env.local` (EXPO_PUBLIC_* é embutido no bundle pelo Metro).
 * No celular físico a URL precisa ser o IP da máquina na rede, não `localhost`.
 */
const apiUrl = process.env.EXPO_PUBLIC_API_URL;
const clientId = process.env.EXPO_PUBLIC_CLIENT_ID;

if (!apiUrl) {
  console.warn('EXPO_PUBLIC_API_URL não definido: crie AppMotorista/.env.local e reinicie o `expo start`.');
}

export const config = {
  apiUrl: (apiUrl ?? 'http://127.0.0.1:3080').replace(/\/+$/, ''),
  /** public_client_id do app white label (header X-Client-Id). */
  clientId: clientId ?? 'plugga-demo',
  requestTimeoutMs: 15_000,
  /**
   * Versão vigente dos termos do tenant (tenant_settings.terms_version). A API ainda não
   * publica esse valor numa rota anônima; se divergir, o cadastro volta validation_error.
   */
  termsVersion: process.env.EXPO_PUBLIC_TERMS_VERSION ?? '1.0',
};
