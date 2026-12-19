/** Nomes em português dos enums da ManagementAPI, iguais no web e no app. */
import type {
  AlertKind,
  AlertSeverity,
  AlertStatus,
  AuditResult,
  BankAccountType,
  ClientLedgerKind,
  ClientPayoutStatus,
  ClientStatus,
  CommandName,
  CommandStatus,
  ConnectorStandard,
  ConnectorStatus,
  CurrentType,
  DriverStatus,
  ExportReport,
  MembershipStatus,
  OcppResult,
  PixKeyType,
  ReconciliationKind,
  ReconciliationStatus,
  Role,
  SessionRefund,
  SessionState,
  StartChannel,
  StationAccess,
  StopReason,
  TariffStatus,
  TicketCategory,
  TicketEventKind,
  TicketRoute,
  TicketStatus,
  UserStatus,
  WalletStatus,
  Weekday,
} from './types';

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'accent';

/** Aviso padrão das funções que a tela já tem e a API ainda não. */
export const UNAVAILABLE_IN_API = 'Ainda não disponível na API';

export const roleLabel: Record<Role, string> = {
  owner: 'Dono',
  admin: 'Administrador',
  manager: 'Gerente',
  finance: 'Financeiro',
  support: 'Atendimento N1',
  tech: 'Operador',
};

export const roleHint: Record<Role, string> = {
  owner: 'Tudo, inclusive convidar outro dono. Estorno sem teto.',
  admin: 'Tudo, menos criar ou alterar dono. Estorno sem teto.',
  manager: 'Opera as estações do escopo: monitor, alertas, comandos, sessões, moradores e estorno na alçada.',
  finance: 'Repasses, conciliação, relatórios, motoristas e rascunho de tarifa. Estorno na alçada.',
  support: 'Chamados, motoristas (bloqueio) e estorno na alçada.',
  tech: 'Só pelo app: alertas e comandos nas estações do escopo. Sem estorno e sem dados do motorista.',
};

/** O que cada papel faz na equipe de um cliente RecarPlug. */
export const clientRoleHint: Record<Role, string> = {
  owner: 'Tudo no portal do cliente, inclusive convidar outro dono.',
  admin: 'Tudo no portal do cliente, menos criar ou alterar dono.',
  finance: 'Extrato, repasses, relatórios e proposta de tarifa.',
  manager: 'Operação das estações: monitor, alertas, comandos e relatórios. Vê o extrato e, em condomínio, aprova moradores.',
  support: 'Só na equipe da rede.',
  tech: 'Só pelo app RecarPlug Gestão: alertas e comandos. Não entra no portal.',
};

export const userStatusLabel: Record<UserStatus, string> = {
  invited: 'Convidado',
  active: 'Ativo',
  disabled: 'Desativado',
};

export const connectorStatusLabel: Record<ConnectorStatus, string> = {
  available: 'Livre',
  preparing: 'Cabo conectado',
  charging: 'Carregando',
  suspended_ev: 'Pausado pelo carro',
  suspended_evse: 'Pausado pelo carregador',
  finishing: 'Finalizando',
  reserved: 'Reservado',
  unavailable: 'Indisponível',
  faulted: 'Com falha',
};

export const connectorStatusTone: Record<ConnectorStatus, Tone> = {
  available: 'success',
  preparing: 'accent',
  charging: 'info',
  suspended_ev: 'warning',
  suspended_evse: 'warning',
  finishing: 'warning',
  reserved: 'accent',
  unavailable: 'neutral',
  faulted: 'danger',
};

export const connectorStatusOrder: ConnectorStatus[] = [
  'charging',
  'suspended_ev',
  'suspended_evse',
  'finishing',
  'preparing',
  'available',
  'reserved',
  'faulted',
  'unavailable',
];

/** Agrupamento da API para contagens: livre, em uso, fora. */
export const connectorStatusBucket: Record<ConnectorStatus, 'available' | 'busy' | 'down' | 'other'> = {
  available: 'available',
  preparing: 'available',
  charging: 'busy',
  suspended_ev: 'busy',
  suspended_evse: 'busy',
  finishing: 'busy',
  reserved: 'other',
  unavailable: 'down',
  faulted: 'down',
};

export const standardLabel: Record<ConnectorStandard, string> = {
  CCS2: 'CCS2',
  TYPE2: 'Tipo 2',
  CHADEMO: 'CHAdeMO',
  GBT: 'GB/T',
};

export const currentLabel: Record<CurrentType, string> = { ac: 'AC', dc: 'DC' };

export const weekdayLabel: Record<Weekday, string> = {
  mon: 'Segunda',
  tue: 'Terça',
  wed: 'Quarta',
  thu: 'Quinta',
  fri: 'Sexta',
  sat: 'Sábado',
  sun: 'Domingo',
};

export const weekdayShort: Record<Weekday, string> = {
  mon: 'seg',
  tue: 'ter',
  wed: 'qua',
  thu: 'qui',
  fri: 'sex',
  sat: 'sáb',
  sun: 'dom',
};

export const weekdays: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** Dia ISO das janelas de tarifa: 1 = segunda … 7 = domingo. */
export const isoDayOf: Record<Weekday, number> = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7 };
export const weekdayOfIso = (n: number): Weekday => weekdays[(n - 1 + 7) % 7] as Weekday;

/** Dias ISO de uma janela de tarifa em texto curto: "todo dia", "seg a sex", "sáb e dom", "seg, qua". */
export function daysText(days: number[]): string {
  const set = new Set(days);
  if (set.size === 7) return 'todo dia';
  if (set.size === 5 && [1, 2, 3, 4, 5].every((d) => set.has(d))) return 'seg a sex';
  if (set.size === 2 && set.has(6) && set.has(7)) return 'sáb e dom';
  return [...set]
    .sort((a, b) => a - b)
    .map((d) => weekdayShort[weekdayOfIso(d)])
    .join(', ');
}

/** Corrente de uma tarifa: sem corrente vale para AC e DC. */
export const tariffCurrentLabel = (current: CurrentType | null): string => (current ? currentLabel[current] : 'AC e DC');

/** Alvo de uma tarifa: a estação ou a rede inteira. */
export const tariffTargetLabel = (t: { stationId: string | null; stationName: string | null }): string =>
  t.stationId ? (t.stationName ?? 'Estação fora do seu escopo') : 'Rede inteira';

export const tariffStatusLabel: Record<TariffStatus, string> = {
  draft: 'Aguardando aprovação',
  approved: 'Aprovada, aguardando vigência',
  active: 'Vigente',
  superseded: 'Substituída',
  rejected: 'Recusada',
};

export const tariffStatusTone: Record<TariffStatus, Tone> = {
  draft: 'warning',
  approved: 'info',
  active: 'success',
  superseded: 'neutral',
  rejected: 'danger',
};

export const sessionStateLabel: Record<SessionState, string> = {
  authorizing: 'Autorizando',
  charging: 'Carregando',
  stopping: 'Encerrando',
  completed: 'Concluída',
  failed: 'Falhou',
};

export const sessionStateTone: Record<SessionState, Tone> = {
  authorizing: 'neutral',
  charging: 'info',
  stopping: 'warning',
  completed: 'success',
  failed: 'danger',
};

export const startChannelLabel: Record<StartChannel, string> = {
  qr: 'QR do carregador',
  code: 'Código público',
  map: 'Mapa',
  reservation: 'Reserva',
};

export const stopReasonLabel: Record<StopReason, string> = {
  user: 'Motorista encerrou',
  unplug: 'Cabo desconectado',
  balance_zero: 'Saldo acabou',
  charger_fault: 'Falha do carregador',
  timeout: 'Tempo esgotado',
  operator: 'Encerrada pelo operador',
};

export const refundStatusLabel: Record<SessionRefund['status'], string> = {
  completed: 'Estornado',
  pending: 'Aguardando o gateway',
  sent: 'Enviado ao gateway',
  failed: 'Falhou',
};

export const commandLabel: Record<CommandName, string> = {
  stop: 'Encerrar sessão',
  reset: 'Reiniciar carregador',
  unlock: 'Destravar conector',
  unavailable: 'Indisponibilizar',
  available: 'Disponibilizar',
};

export const commandHint: Record<CommandName, string> = {
  stop: 'Pede RemoteStopTransaction. A sessão fica com motivo "encerrada pelo operador" e fecha quando o carregador confirmar.',
  reset: 'Envia Reset. O carregador reinicia e reconecta em alguns segundos.',
  unlock: 'Envia UnlockConnector para liberar o cabo preso.',
  unavailable: 'Envia ChangeAvailability Inoperative. O conector deixa de aceitar recargas.',
  available: 'Envia ChangeAvailability Operative. O conector volta a aceitar recargas.',
};

export const commandStatusLabel: Record<CommandStatus, string> = {
  pending: 'Aguardando o carregador',
  succeeded: 'Aceito',
  failed: 'Falhou',
};

export const commandStatusTone: Record<CommandStatus, Tone> = {
  pending: 'neutral',
  succeeded: 'success',
  failed: 'danger',
};

export const ocppResultLabel: Record<OcppResult, string> = {
  Accepted: 'Aceito pelo carregador',
  Rejected: 'Recusado pelo carregador',
  timeout: 'Sem resposta do carregador',
  error: 'Erro ao falar com o carregador',
};

export const alertKindLabel: Record<AlertKind, string> = {
  offline: 'Carregador offline',
  fault: 'Falha no conector',
  long_idle: 'Ocupação longa',
  payment: 'Falha de pagamento',
  stop_failed: 'Recarga não parou',
};

export const alertSeverityLabel: Record<AlertSeverity, string> = {
  critical: 'Crítico',
  high: 'Alto',
  info: 'Info',
};

export const alertSeverityTone: Record<AlertSeverity, Tone> = {
  critical: 'danger',
  high: 'warning',
  info: 'info',
};

export const alertStatusLabel: Record<AlertStatus, string> = {
  open: 'Aberto',
  assumed: 'Assumido',
  resolved: 'Resolvido',
};

export const driverStatusLabel: Record<DriverStatus, string> = {
  pending_profile: 'Perfil incompleto',
  pending_bureau: 'Em análise',
  active: 'Ativo',
  blocked: 'Bloqueado',
  deleted: 'Excluído',
};

export const driverStatusTone: Record<DriverStatus, Tone> = {
  pending_profile: 'neutral',
  pending_bureau: 'warning',
  active: 'success',
  blocked: 'danger',
  deleted: 'neutral',
};

export const walletStatusLabel: Record<WalletStatus, string> = {
  closed: 'Fechada',
  open: 'Aberta',
  blocked: 'Bloqueada',
};

export const walletEntryLabel: Record<string, string> = {
  pix_in: 'Pix recebido',
  session_debit: 'Recarga',
  refund: 'Estorno',
  promo: 'Crédito promocional',
  idle: 'Ociosidade',
  withdrawal: 'Resgate',
  med_block: 'Bloqueio por MED',
  med_release: 'Liberação de MED',
  med_return: 'Devolução por MED',
};

export const stationAccessLabel: Record<StationAccess, string> = {
  public: 'Pública',
  private: 'Privada (moradores)',
};

export const clientStatusLabel: Record<ClientStatus, string> = {
  active: 'Ativo',
  suspended: 'Suspenso',
  closed: 'Encerrado',
};

export const clientStatusTone: Record<ClientStatus, Tone> = {
  active: 'success',
  suspended: 'warning',
  closed: 'neutral',
};

export const clientLedgerLabel: Record<ClientLedgerKind, string> = {
  session_gross: 'Recarga',
  commission: 'Comissão RecarPlug',
  gateway_fee: 'Taxa do meio de pagamento',
  advance_fee: 'Taxa de antecipação',
  refund_adjustment: 'Estorno ao motorista',
  payout: 'Repasse',
  payout_reversal: 'Repasse devolvido',
};

export const clientPayoutStatusLabel: Record<ClientPayoutStatus, string> = {
  requested: 'Enviando ao banco',
  sent: 'Pago',
  failed: 'Falhou',
};

export const clientPayoutStatusTone: Record<ClientPayoutStatus, Tone> = {
  requested: 'info',
  sent: 'success',
  failed: 'danger',
};

export const bankAccountTypeLabel: Record<BankAccountType, string> = {
  checking: 'Conta corrente',
  savings: 'Poupança',
  payment: 'Conta de pagamento',
};

export const pixKeyTypeLabel: Record<PixKeyType, string> = {
  cnpj: 'CNPJ',
  cpf: 'CPF',
  email: 'E-mail',
  phone: 'Celular',
  random: 'Chave aleatória',
};

export const membershipStatusLabel: Record<MembershipStatus, string> = {
  requested: 'Aguardando',
  approved: 'Aprovado',
  rejected: 'Recusado',
  revoked: 'Removido',
  cancelled: 'Cancelado pelo morador',
};

export const membershipStatusTone: Record<MembershipStatus, Tone> = {
  requested: 'warning',
  approved: 'success',
  rejected: 'danger',
  revoked: 'neutral',
  cancelled: 'neutral',
};

export const ticketStatusLabel: Record<TicketStatus, string> = {
  open: 'Aberto',
  pending_operator: 'Com o operador',
  pending_n2: 'No N2',
  closed: 'Fechado',
};

export const ticketStatusTone: Record<TicketStatus, Tone> = {
  open: 'warning',
  pending_operator: 'info',
  pending_n2: 'accent',
  closed: 'success',
};

/** No Gestão o chamado é do cliente: "operador" e "N2" viram quem atende e a RecarPlug. */
export const clientTicketStatusLabel: Record<TicketStatus, string> = {
  open: 'Aberto',
  pending_operator: 'Em atendimento',
  pending_n2: 'Com a RecarPlug',
  closed: 'Fechado',
};

export const ticketRouteLabel: Record<TicketRoute, string> = {
  client: 'Cliente',
  network: 'RecarPlug',
};

export const ticketCategoryLabel: Record<TicketCategory, string> = {
  dispute: 'Contestação',
  charger_defect: 'Defeito no carregador',
  account: 'Conta',
  other: 'Outro',
};

export const ticketEventLabel: Record<TicketEventKind, string> = {
  status_change: 'Mudou o status',
  note: 'Nota interna',
  refund: 'Estorno',
  refund_request: 'Pedido de estorno',
};

export const reconciliationKindLabel: Record<ReconciliationKind, string> = {
  missing_in_gateway: 'Falta no gateway',
  missing_in_ledger: 'Falta no extrato interno',
  amount_mismatch: 'Valor diferente',
  status_mismatch: 'Situação diferente',
};

export const reconciliationStatusLabel: Record<ReconciliationStatus, string> = {
  open: 'Em aberto',
  confirmed: 'Confirmado',
  refunded: 'Estornado',
};

export const reconciliationStatusTone: Record<ReconciliationStatus, Tone> = {
  open: 'warning',
  confirmed: 'success',
  refunded: 'info',
};

export const exportReportLabel: Record<ExportReport, string> = {
  sessions: 'Sessões de recarga',
  finance: 'Repasses diários',
  refunds: 'Estornos',
  drivers: 'Motoristas',
  commands: 'Comandos aos carregadores',
};

export const auditResultLabel: Record<AuditResult, string> = {
  pending: 'Em andamento',
  ok: 'Feito',
  denied: 'Negado',
  error: 'Erro',
};

export const auditResultTone: Record<AuditResult, Tone> = {
  pending: 'neutral',
  ok: 'success',
  denied: 'warning',
  error: 'danger',
};

/** Ações gravadas pela API (`action` da trilha). */
export const auditActionLabel: Record<string, string> = {
  'auth.login': 'Entrou no portal',
  'auth.logout': 'Saiu do portal',
  'auth.enrollment_started': 'Começou a cadastrar o autenticador',
  'auth.mfa_enabled': 'Cadastrou o autenticador',
  'auth.invite_accepted': 'Aceitou o convite',
  'user.invite': 'Convidou usuário',
  'user.update': 'Alterou usuário',
  'user.reset_mfa': 'Zerou o autenticador de um usuário',
  'station.create': 'Criou estação',
  'station.update': 'Alterou estação',
  'charger.create': 'Cadastrou carregador',
  'charger.credential_rotated': 'Gerou nova senha OCPP',
  'connector.create': 'Cadastrou conector',
  'connector.update': 'Alterou conector',
  'connector.delete': 'Removeu conector',
  'tariff.draft': 'Criou rascunho de tarifa',
  'tariff.approve': 'Aprovou tarifa',
  'tariff.reject': 'Recusou tarifa',
  'tariff.delete_draft': 'Apagou rascunho de tarifa',
  'tariff.activated': 'Tarifa entrou em vigor',
  'alert.assume': 'Assumiu alerta',
  'alert.resolve': 'Resolveu alerta',
  'command.stop': 'Encerrou sessão pelo carregador',
  'command.reset': 'Reiniciou carregador',
  'command.unlock': 'Destravou conector',
  'command.unavailable': 'Indisponibilizou',
  'command.available': 'Disponibilizou',
  'refund.create': 'Estornou',
  'refund.request': 'Pediu estorno acima da alçada',
  'refund.request_rejected': 'Recusou pedido de estorno',
  'refund.card_result': 'Resultado do estorno no cartão',
  'client.create': 'Cadastrou cliente RecarPlug',
  'client.update': 'Alterou cliente RecarPlug',
  'client.terms': 'Alterou a comissão e os termos de um cliente',
  'client.bank_account': 'Trocou a conta bancária de um cliente',
  'client.bank_account_verified': 'Conferiu a conta bancária de um cliente',
  'membership.approve': 'Aprovou morador',
  'membership.reject': 'Recusou morador',
  'membership.revoke': 'Removeu morador',
  'driver.block': 'Bloqueou motorista',
  'driver.unblock': 'Desbloqueou motorista',
  'driver.document_viewed': 'Viu o documento do motorista',
  'ticket.status': 'Mudou status de chamado',
  'finance.reconciliation_resolved': 'Resolveu divergência da conciliação',
  'finance.close_requested': 'Pediu o fechamento do dia',
  'branding.update': 'Alterou a marca',
  'policies.update': 'Alterou as políticas do operador',
};
