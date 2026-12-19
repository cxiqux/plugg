/**
 * Permissões vindas da API (`permissions` do /me). O front só usa para esconder menu e botão;
 * a API revalida papel, escopo e alçada em todo pedido.
 */
import type { ExportReport, Me, Permission, Role, Uuid } from './types';

export const ROLES: Role[] = ['owner', 'admin', 'manager', 'finance', 'support', 'tech'];

/** Papéis de quem é de um cliente RecarPlug. Atendimento é da equipe da rede. */
export const CLIENT_ROLES: Role[] = ['owner', 'admin', 'finance', 'manager', 'tech'];

/** O operador trabalha só pelo app RecarPlug Gestão. */
export const canUsePortal = (role: Role) => role !== 'tech';

/** Quem pode o quê: o mínimo do /me para decidir na tela. */
export type Who = Pick<Me, 'role' | 'permissions' | 'networkWide' | 'stationScope'>;

/** Gerente e operador da rede trabalham só nas estações do escopo. */
export const requiresScope = (role: Role) => role === 'manager' || role === 'tech';

/** A pessoa enxerga a estação? Quem vê a rede inteira enxerga todas. */
export function inScope(who: Who, stationId: Uuid | null | undefined): boolean {
  if (who.networkWide) return true;
  return !!stationId && who.stationScope.includes(stationId);
}

/** Tem a permissão (e, se informada, a estação está no escopo)? */
export function can(who: Who | null | undefined, permission: Permission, opts: { stationId?: Uuid | null } = {}): boolean {
  if (!who) return false;
  if (!who.permissions.includes(permission)) return false;
  if (opts.stationId !== undefined) return inScope(who, opts.stationId);
  return true;
}

/** Dono gerencia todos os papéis; admin gerencia todos menos o dono; os demais, nenhum. */
export function canManageRole(actor: Role, target: Role): boolean {
  if (actor === 'owner') return true;
  if (actor === 'admin') return target !== 'owner';
  return false;
}

/**
 * Papéis que o usuário pode atribuir num convite ou edição. `ofClient`: na equipe de um cliente RecarPlug.
 * Dono não cria outro dono; o dono da rede cria só o de um cliente, e a tela exige o cliente.
 */
export const assignableRoles = (actor: Role, ofClient = false): Role[] =>
  (ofClient ? CLIENT_ROLES.filter((r) => r !== 'owner') : ROLES).filter((r) => canManageRole(actor, r));

/** Permissão exigida por relatório, além de `reports.export`. */
export const reportPermission: Record<ExportReport, Permission> = {
  sessions: 'reports.export',
  finance: 'finance.read',
  refunds: 'finance.read',
  drivers: 'drivers.read',
  commands: 'commands.send',
};

export const REPORTS: ExportReport[] = ['sessions', 'finance', 'refunds', 'drivers', 'commands'];

/** Relatórios que a pessoa pode exportar. */
export function exportableReports(who: Who | null | undefined): ExportReport[] {
  if (!can(who, 'reports.export')) return [];
  return REPORTS.filter((r) => can(who, reportPermission[r]));
}

/** Alçada de estorno: null = sem teto; 0 = não estorna. */
export function refundCeiling(me: Pick<Me, 'permissions' | 'refundLimitCents'>): number | null {
  if (!me.permissions.includes('refunds.create')) return 0;
  return me.refundLimitCents;
}

/** Motivo mínimo exigido em comando, estorno, bloqueio, documento e recusa de tarifa. */
export const MIN_REASON = 8;
