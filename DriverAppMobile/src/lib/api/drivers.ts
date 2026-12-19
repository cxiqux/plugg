import { api } from './client';
import { listData, qk, useApiQuery } from './query';
import type {
  Address,
  CepResult,
  CondoMatch,
  Consent,
  ConsentPurpose,
  ConnectorStandard,
  Device,
  ExportStatus,
  FipeCar,
  FipeOption,
  FipeRef,
  Membership,
  Page,
  Place,
  PlaceKind,
  Profile,
  Vehicle,
} from './types';

const stepUp = (token: string) => ({ 'X-Step-Up-Token': token });

// ───────────── Perfil ─────────────

export const useProfile = () => useApiQuery<Profile>(qk.profile, '/v1/drivers/me');

export interface ProfilePatch {
  fullName?: string;
  cpf?: string;
  phone?: string;
  fiscalDocType?: 'cpf' | 'cnpj';
  fiscalDoc?: string;
  notifySessionPush?: boolean;
}

export function updateProfile(body: ProfilePatch) {
  return api<Profile & { otpChallenges: { challengeId: string; channel: 'sms' }[] }>('/v1/drivers/me', {
    method: 'PATCH',
    body,
    auth: true,
  });
}

/** Troca de e-mail OU celular: manda um código para o novo contato (exige step-up). */
/**
 * Troca de contato (com step-up por SMS).
 *  - celular: devolve o desafio do código enviado ao número novo;
 *  - e-mail: troca na hora, sem código, e devolve { updated, value }.
 */
export type ContactChangeResult = { challengeId: string; channel: 'sms' } | { updated: 'email'; value: string };

export function requestContactChange(change: { email: string } | { phone: string }, stepUpToken: string) {
  return api<ContactChangeResult>('/v1/drivers/me/contact-change', {
    method: 'POST',
    body: change,
    auth: true,
    headers: stepUp(stepUpToken),
  });
}

// ───────────── Veículos ─────────────

export const useVehicles = () => useApiQuery<Page<Vehicle>, Vehicle[]>(qk.vehicles, '/v1/drivers/me/vehicles', { select: listData });

export interface NewVehicle {
  fipeCode: string;
  modelYear: number;
  /** Onde o carro foi escolhido na FIPE: a API usa para incluir no catálogo um carro novo. */
  fipeRef?: FipeRef;
  connectorConfirmed: true;
  /** Só quando o catálogo não traz o conector. */
  connector?: ConnectorStandard;
  /** Só quando o catálogo não traz a bateria. */
  batteryKwh?: number;
  nickname?: string;
  isDefault?: boolean;
}

export const addVehicle = (body: NewVehicle) => api<Vehicle>('/v1/drivers/me/vehicles', { method: 'POST', body, auth: true });

export const updateVehicle = (id: string, body: { nickname?: string | null; isDefault?: true; batteryKwh?: number }) =>
  api<Vehicle>(`/v1/drivers/me/vehicles/${id}`, { method: 'PATCH', body, auth: true });

export const deleteVehicle = (id: string) => api<void>(`/v1/drivers/me/vehicles/${id}`, { method: 'DELETE', auth: true });

// Tabela FIPE em cascata (GET /v1/cars/*): marca › modelo › ano › veículo.
// Cada nível só consulta quando os anteriores foram escolhidos. A FIPE é mensal: 1 h de staleTime.
const FIPE_STALE = 3_600_000;
const dataOf = <T,>(d: { data: T[] }) => d.data;

export const useCarBrands = () =>
  useApiQuery<{ data: FipeOption[] }, FipeOption[]>(qk.cars(), '/v1/cars/brands', { staleTime: FIPE_STALE, select: dataOf });

export const useCarModels = (brandId?: string) =>
  useApiQuery<{ data: FipeOption[] }, FipeOption[]>(qk.cars(brandId), `/v1/cars/brands/${brandId}/models`, {
    staleTime: FIPE_STALE,
    select: dataOf,
    enabled: !!brandId,
  });

export const useCarYears = (brandId?: string, modelId?: string) =>
  useApiQuery<{ data: FipeOption[] }, FipeOption[]>(qk.cars(brandId, modelId), `/v1/cars/brands/${brandId}/models/${modelId}/years`, {
    staleTime: FIPE_STALE,
    select: dataOf,
    enabled: !!brandId && !!modelId,
  });

/** Lista com 0 ou 1 carro: vazia quando o modelo/ano não é elétrico nem híbrido. */
export const useCarVehicle = (ref: Partial<FipeRef>) =>
  useApiQuery<{ data: FipeCar[] }, FipeCar[]>(
    qk.cars(ref.brandId, ref.modelId, ref.yearId),
    `/v1/cars/brands/${ref.brandId}/models/${ref.modelId}/years/${ref.yearId}`,
    { staleTime: FIPE_STALE, select: dataOf, enabled: !!ref.brandId && !!ref.modelId && !!ref.yearId },
  );

// ───────────── Endereços ─────────────

export const usePlaces = () => useApiQuery<Page<Place>, Place[]>(qk.places, '/v1/drivers/me/places', { select: listData });

export interface PlaceInput {
  kind: PlaceKind;
  label: string;
  address: Address;
  isPrimary?: boolean;
  /** A API não geocodifica: mande sempre (sem ela o PATCH apaga as coordenadas). */
  location?: { lat: number; lng: number };
}

export const addPlace = (body: PlaceInput) => api<Place>('/v1/drivers/me/places', { method: 'POST', body, auth: true });
export const updatePlace = (id: string, body: PlaceInput) =>
  api<Place>(`/v1/drivers/me/places/${id}`, { method: 'PATCH', body, auth: true });
export const deletePlace = (id: string) => api<void>(`/v1/drivers/me/places/${id}`, { method: 'DELETE', auth: true });

// ───────────── CEP e condomínio ─────────────

const digits = (s: string) => s.replace(/\D/g, '');

/** Rua, bairro, cidade e UF pelo CEP (8 dígitos). */
export const lookupCep = (zip: string) => api<CepResult>(`/v1/addresses/cep/${digits(zip)}`, { auth: true });

/** O CEP + número é de um condomínio que usa o RecarPlug nos carregadores? */
export const matchCondominium = (zip: string, number: string) =>
  api<{ match: CondoMatch | null }>(
    `/v1/condominiums/match?zip=${digits(zip)}&number=${encodeURIComponent(number.trim())}`,
    { auth: true },
  ).then((r) => r.match);

// ───────────── Condomínios (vínculo de morador) ─────────────

export const useMemberships = () =>
  useApiQuery<Page<Membership>, Membership[]>(qk.memberships, '/v1/drivers/me/memberships', { select: listData });

export const requestMembership = (body: { clientId: string; placeId?: string; unit?: string }) =>
  api<Membership>('/v1/drivers/me/memberships', { method: 'POST', body, auth: true });

export const cancelMembership = (id: string) => api<void>(`/v1/drivers/me/memberships/${id}`, { method: 'DELETE', auth: true });

// ───────────── Consentimentos ─────────────

export const useConsents = () => useApiQuery<Page<Consent>, Consent[]>(qk.consents, '/v1/drivers/me/consents', { select: listData });

export const grantConsent = (purpose: ConsentPurpose, version: string) =>
  api<Consent>('/v1/drivers/me/consents', { method: 'POST', body: { purpose, version }, auth: true });

export const revokeMarketing = () => api<void>('/v1/drivers/me/consents/marketing', { method: 'DELETE', auth: true });

/** Consentimento vigente por finalidade (o mais recente sem revogação). */
export function activeConsent(list: Consent[] | undefined, purpose: ConsentPurpose): Consent | undefined {
  return list?.find((c) => c.purpose === purpose && !c.revokedAt);
}

// ───────────── Aparelhos ─────────────

export const useDevices = () => useApiQuery<Page<Device>, Device[]>(qk.devices, '/v1/drivers/me/devices', { select: listData });
export const revokeDevice = (id: string) => api<void>(`/v1/drivers/me/devices/${id}`, { method: 'DELETE', auth: true });

// ───────────── Exportação e exclusão (LGPD) ─────────────

export const requestExport = (stepUpToken: string) =>
  api<{ exportId: string }>('/v1/drivers/me/export', { method: 'POST', auth: true, headers: stepUp(stepUpToken) });

export const getExport = (id: string) => api<ExportStatus>(`/v1/drivers/me/export/${id}`, { auth: true });

export const deleteAccount = (password: string | undefined, stepUpToken: string) =>
  api<void>('/v1/drivers/me', {
    method: 'DELETE',
    body: { confirm: 'EXCLUIR', ...(password ? { password } : {}) },
    auth: true,
    headers: stepUp(stepUpToken),
  });
