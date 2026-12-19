import type { Href } from 'expo-router';

import { api, upload } from './client';
import { qk, useApiQuery, usePagedQuery } from './query';
import type { FaqPage, Ticket, TicketCategory, TicketDetail } from './types';

/**
 * Chamados que já abrem com tipo e assunto escolhidos (parâmetro `assunto` de /ajuda/novo).
 * O assunto precisa existir em `ticketSubjects` do tipo correspondente.
 */
export const ticketPresets = {
  resgate: { category: 'account', subject: 'Resgate de saldo' },
  excluir: { category: 'account', subject: 'Excluir minha conta' },
} as const satisfies Record<string, { category: TicketCategory; subject: string }>;

export type TicketPreset = keyof typeof ticketPresets;

export const ticketHref = (preset: TicketPreset): Href => ({ pathname: '/ajuda/novo', params: { assunto: preset } });

/** Resgate de saldo é feito pela administração: o app abre um chamado já preenchido. */
export const withdrawalTicketHref = ticketHref('resgate');

/** FAQ do operador + WhatsApp do atendimento (meta.whatsappUrl). */
export const useFaq = () => useApiQuery<FaqPage>(qk.faq, '/v1/help/faq', { staleTime: 300_000 });

export const useTickets = () => usePagedQuery<Ticket>(qk.tickets, '/v1/tickets');

export const useTicket = (id: string) => useApiQuery<TicketDetail>(qk.ticket(id), `/v1/tickets/${id}`, { refetchInterval: 30_000 });

/** Anexo (JPEG, PNG ou PDF até 10 MB): sobe antes e entra no chamado pelo id. */
export const uploadAttachment = (file: { uri: string; name: string; type: string }) =>
  upload<{ attachmentId: string; contentType: string; sizeBytes: number }>('/v1/tickets/attachments', file);

export interface NewTicket {
  category: TicketCategory;
  subject: string;
  body: string;
  /** Obrigatória para `dispute`. */
  sessionId?: string;
  /**
   * "Qual carregador?" do problema no carregador sem recarga. Com a estação, o chamado vai para o dono dela;
   * sem ela, fica com a equipe. Com `sessionId`, a API usa a estação da recarga.
   */
  stationId?: string;
  attachmentIds?: string[];
}

export const createTicket = (t: NewTicket) =>
  api<{ ticketId: string; protocol: string; slaDueAt: string }>('/v1/tickets', { method: 'POST', body: t, auth: true });
