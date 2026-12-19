import { File, Paths } from 'expo-file-system';

import { config } from '@/lib/config';

import { refreshSession } from './client';
import { getAccessToken } from './tokens';

/**
 * Baixa um arquivo da API que exige Bearer (ex.: PDF do recibo) para o cache do app
 * e devolve o caminho local. Se o token venceu, renova uma vez e tenta de novo.
 */
export async function downloadAuthed(path: string, fileName: string): Promise<string> {
  const attempt = (token: string) =>
    File.downloadFileAsync(`${config.apiUrl}${path}`, new File(Paths.cache, fileName), {
      headers: { Authorization: `Bearer ${token}`, 'X-Client-Id': config.clientId },
      idempotent: true,
    });
  const token = getAccessToken() ?? (await refreshSession()).accessToken;
  try {
    return (await attempt(token)).uri;
  } catch {
    return (await attempt((await refreshSession()).accessToken)).uri;
  }
}
