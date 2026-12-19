import { useQuery } from '@tanstack/react-query';
import * as Location from 'expo-location';

import type { Address } from '@/lib/api/types';

export type Coords = { lat: number; lng: number };

/** Permissão "durante o uso". Com `ask`, pede se ainda não foi decidida. */
export async function ensureForegroundPermission(ask = true): Promise<boolean> {
  const current = await Location.getForegroundPermissionsAsync();
  if (current.granted) return true;
  if (!ask || !current.canAskAgain) return false;
  return (await Location.requestForegroundPermissionsAsync()).granted;
}

const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);

/** Posição atual (última conhecida primeiro, que é instantânea). Null sem permissão ou sem sinal. */
export async function currentCoords(opts: { ask?: boolean } = {}): Promise<Coords | null> {
  if (!(await ensureForegroundPermission(opts.ask ?? true))) return null;
  try {
    const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 });
    const pos = last ?? (await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }), 10_000));
    return pos ? { lat: pos.coords.latitude, lng: pos.coords.longitude } : null;
  } catch {
    return null;
  }
}

/** Endereço → coordenadas pelo geocoder do aparelho (no Android exige a permissão). */
export async function geocodeAddress(a: Address): Promise<Coords | null> {
  if (!(await ensureForegroundPermission(true))) return null;
  const text = `${a.street}, ${a.number} - ${a.district}, ${a.city} - ${a.state}, ${a.zip.slice(0, 5)}-${a.zip.slice(5)}, Brasil`;
  try {
    const [hit] = await Location.geocodeAsync(text);
    return hit ? { lat: hit.latitude, lng: hit.longitude } : null;
  } catch {
    return null;
  }
}

const UF_BY_NAME: Record<string, string> = {
  acre: 'AC', alagoas: 'AL', amapa: 'AP', amazonas: 'AM', bahia: 'BA', ceara: 'CE', 'distrito federal': 'DF',
  'espirito santo': 'ES', goias: 'GO', maranhao: 'MA', 'mato grosso': 'MT', 'mato grosso do sul': 'MS',
  'minas gerais': 'MG', para: 'PA', paraiba: 'PB', parana: 'PR', pernambuco: 'PE', piaui: 'PI',
  'rio de janeiro': 'RJ', 'rio grande do norte': 'RN', 'rio grande do sul': 'RS', rondonia: 'RO', roraima: 'RR',
  'santa catarina': 'SC', 'sao paulo': 'SP', sergipe: 'SE', tocantins: 'TO',
};

/** "São Paulo" ou "SP" → "SP". */
function toUf(region: string | null | undefined): string | undefined {
  if (!region) return undefined;
  if (/^[A-Za-z]{2}$/.test(region)) return region.toUpperCase();
  const key = region.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^estado d[eo] /, '');
  return UF_BY_NAME[key];
}

/** Coordenadas → campos de endereço (para pré-preencher o formulário). */
export async function addressFromCoords(c: Coords): Promise<Partial<Address> | null> {
  try {
    const [a] = await Location.reverseGeocodeAsync({ latitude: c.lat, longitude: c.lng });
    if (!a) return null;
    return {
      street: a.street ?? undefined,
      number: a.streetNumber ?? undefined,
      district: a.district ?? a.subregion ?? undefined,
      city: a.city ?? a.subregion ?? undefined,
      state: toUf(a.region),
      zip: a.postalCode ? a.postalCode.replace(/\D/g, '') : undefined,
    };
  } catch {
    return null;
  }
}

/** Distância em metros entre dois pontos (haversine). */
export function distanceMeters(a: Coords, b: Coords): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/** Posição atual sem pedir permissão (quem pede é a tela de permissão ou um botão). */
export const useMyCoords = () =>
  useQuery({ queryKey: ['myCoords'], queryFn: () => currentCoords({ ask: false }), staleTime: 60_000 });

/** Estado da permissão "durante o uso". */
export const useLocationPermission = () =>
  useQuery({ queryKey: ['locationPermission'], queryFn: () => Location.getForegroundPermissionsAsync(), staleTime: 10_000 });
