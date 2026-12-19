/**
 * Configuração da API. EXPO_PUBLIC_* vem de `.env.local` e é embutido no bundle pelo Metro.
 *
 * Sem `EXPO_PUBLIC_API_URL` o app usa o backend simulado (`src/mock`), com a rede de demonstração.
 * Para ligar na ManagementAPI, defina a URL (no celular, o IP da máquina na rede, não `localhost`)
 * e reinicie o `expo start`.
 */
const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();

export const config = {
  apiUrl: apiUrl ? apiUrl.replace(/\/+$/, '') : null,
  /** Dados simulados dentro do app. */
  mock: !apiUrl,
  /** Rede (tenant) do login quando o e-mail existe em mais de uma (header X-Client-Id). */
  clientId: process.env.EXPO_PUBLIC_CLIENT_ID ?? 'plugga-demo',
  requestTimeoutMs: 15_000,
};
