/** Nomes em português dos enums da ManagementAPI. Os mesmos de `Gestao/packages/core/src/labels.ts`. */
import type {
  AlertKind,
  AlertSeverity,
  AlertStatus,
  CommandName,
  CommandStatus,
  ConnectorStandard,
  ConnectorStatus,
  CurrentType,
  MembershipStatus,
  OcppResult,
  Role,
  SessionRefund,
  SessionState,
  StartChannel,
  StopReason,
} from '@/lib/api/types';

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export const roleLabel: Record<Role, string> = {
  owner: 'Dono',
  admin: 'Administrador',
  manager: 'Gerente',
  finance: 'Financeiro',
  support: 'Atendimento N1',
  tech: 'Operador',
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

/** Ordem da lista de conectores: o que pede atenção primeiro. */
export const connectorStatusOrder: ConnectorStatus[] = [
  'faulted',
  'suspended_ev',
  'suspended_evse',
  'finishing',
  'charging',
  'preparing',
  'reserved',
  'available',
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

/** Selo da estação de condomínio. O nome do cliente já pode começar com "Condomínio". */
export const condoLabel = (clientName: string | null) =>
  !clientName ? 'Condomínio' : /^condom[ií]nio/i.test(clientName) ? clientName : `Condomínio · ${clientName}`;
