/**
 * Permissões vindas da API (`permissions` do login e do /me). O app só usa para esconder botão;
 * a API revalida papel, escopo e alçada em todo pedido. Base: `Gestao/packages/core/src/permissions.ts`.
 */
import type { Me, Permission, Role, Uuid } from '@/lib/api/types';

/** Papéis que usam o app de gestão (EF M2). Financeiro e atendimento ficam no portal web. */
export const APP_ROLES: Role[] = ['owner', 'admin', 'manager', 'tech'];
export const canUseApp = (role: Role) => APP_ROLES.includes(role);

export type Who = Pick<Me, 'role' | 'permissions' | 'networkWide' | 'stationScope'>;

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

/** Alçada de estorno: null = sem teto; 0 = não estorna. */
export function refundCeiling(me: Pick<Me, 'permissions' | 'refundLimitCents'>): number | null {
  if (!me.permissions.includes('refunds.create')) return 0;
  return me.refundLimitCents;
}

/** Motivo mínimo em comando e estorno (RN-M2-02). */
export const MIN_REASON = 8;
/** Nota mínima para resolver um alerta (a API pede 3). */
export const MIN_NOTE = 3;
