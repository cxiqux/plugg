import { api } from './client';
import { qk, useApiQuery } from './query';
import type { Command, CommandAccepted, CommandInput, Page } from './types';

/**
 * Comando ao carregador. A API grava o RemoteCommand antes do envio (RN-M2-03) e responde 202;
 * o resultado chega depois, em GET /commands/{id}. Recusa, timeout de 15 s e carregador offline
 * voltam como `failed`, nunca como sucesso.
 */
export const sendCommand = (chargerId: string, input: CommandInput) =>
  api<CommandAccepted>(`/v1/operator/chargers/${chargerId}/commands`, { method: 'POST', body: input, auth: true });

/** Consulta o comando enquanto espera a resposta do carregador. */
export const useCommand = (commandId: string | undefined) =>
  useApiQuery<Command>(qk.command(commandId ?? ''), `/v1/operator/commands/${commandId}`, {
    enabled: Boolean(commandId),
    staleTime: 0,
    refetchInterval: (c) => (!c || c.status === 'pending' ? (c?.pollAfterSec ?? 2) * 1000 : false),
  });

/** Últimos comandos enviados ao carregador. */
export const useChargerCommands = (chargerId: string | undefined) =>
  useApiQuery<Page<Command>, Command[]>(qk.chargerCommands(chargerId ?? ''), `/v1/operator/chargers/${chargerId}/commands`, {
    enabled: Boolean(chargerId),
    select: (p) => p.data,
    refetchInterval: 10_000,
  });
