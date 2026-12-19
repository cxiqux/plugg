/**
 * Endereço no navegador (estação e cliente): máscara do CEP, CEP → endereço (ViaCEP), cidades da UF (IBGE)
 * e endereço → coordenada (Google, Maps JavaScript API). Só sai do portal o endereço,
 * nunca dado de pessoa. Os três serviços aceitam chamada direta do navegador.
 */

/** "01310100" ou "01310-10" → "01310-100" / "01310-10" (até 8 dígitos). */
export function maskZip(text: string): string {
  const d = text.replace(/\D/g, '').slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

/** Comparação de nomes sem acento e sem diferença de maiúsculas. */
export const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

export interface ZipAddress {
  street: string;
  district: string;
  city: string;
  state: string;
}

/** CEP de 8 dígitos no ViaCEP. null = CEP inexistente; erro = serviço fora do ar. */
export async function lookupZip(zip: string, signal?: AbortSignal): Promise<ZipAddress | null> {
  const res = await fetch(`https://viacep.com.br/ws/${zip}/json/`, { signal });
  if (!res.ok) throw new Error('Não foi possível consultar o CEP agora.');
  const j = (await res.json()) as { erro?: boolean | string; logradouro?: string; bairro?: string; localidade?: string; uf?: string };
  if (j.erro) return null;
  return { street: j.logradouro ?? '', district: j.bairro ?? '', city: j.localidade ?? '', state: j.uf ?? '' };
}

/** Municípios da UF pelo IBGE, em ordem alfabética. */
export async function citiesOf(uf: string): Promise<string[]> {
  const res = await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios?orderBy=nome`);
  if (!res.ok) throw new Error('Não foi possível carregar as cidades agora.');
  return ((await res.json()) as { nome: string }[]).map((c) => c.nome);
}

// ───────── Google (Maps JavaScript API, serviço Geocoder) ─────────

export const GOOGLE_MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || null;

/** Só o que o portal usa do Geocoder; evita a dependência dos tipos do Google. */
interface GeocoderResult {
  geometry: { location: { lat(): number; lng(): number }; location_type: string };
}
interface GeocodingLibrary {
  Geocoder: new () => {
    geocode(request: { address: string; region?: string; componentRestrictions?: { country: string } }): Promise<{ results: GeocoderResult[] }>;
  };
}
interface GoogleMaps {
  importLibrary(name: 'geocoding'): Promise<GeocodingLibrary>;
}
/** O `window` com o que o script do Google cria e com a função de retorno do carregamento. */
type MapsWindow = { google?: { maps?: GoogleMaps }; [callback: string]: unknown };

let loading: Promise<GeocodingLibrary> | null = null;

/** Carrega a Maps JavaScript API uma vez (script assíncrono) e devolve a biblioteca de geocodificação. */
function loadGeocoding(): Promise<GeocodingLibrary> {
  const key = GOOGLE_MAPS_KEY;
  if (!key) return Promise.reject(new Error('Busca no Google não configurada.'));
  if (loading) return loading;
  loading = new Promise<GeocodingLibrary>((resolve, reject) => {
    const w = window as unknown as MapsWindow;
    if (w.google?.maps?.importLibrary) {
      w.google.maps.importLibrary('geocoding').then(resolve, reject);
      return;
    }
    const callback = '__pluggaMapsReady';
    w[callback] = () => {
      const maps = (window as unknown as MapsWindow).google?.maps;
      if (maps) maps.importLibrary('geocoding').then(resolve, reject);
      else reject(new Error('O Google Maps não carregou.'));
    };
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&loading=async&callback=${callback}&language=pt-BR&region=BR`;
    s.async = true;
    s.onerror = () => {
      loading = null;
      reject(new Error('Não foi possível carregar o Google Maps. Confira a conexão.'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export interface GeocodeHit {
  lat: number;
  lng: number;
  /** ROOFTOP: o número da rua foi encontrado; o resto é aproximado. */
  exact: boolean;
}

/** Endereço → coordenada. null = o Google não achou o endereço. */
export async function geocode(address: string): Promise<GeocodeHit | null> {
  const lib = await loadGeocoding();
  try {
    const { results } = await new lib.Geocoder().geocode({ address, region: 'br', componentRestrictions: { country: 'BR' } });
    const first = results[0];
    if (!first) return null;
    const loc = first.geometry.location;
    return { lat: Number(loc.lat().toFixed(6)), lng: Number(loc.lng().toFixed(6)), exact: first.geometry.location_type === 'ROOFTOP' };
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === 'ZERO_RESULTS') return null;
    if (code === 'REQUEST_DENIED')
      throw new Error('O Google recusou a busca. Confira se a Maps JavaScript API e a Geocoding API estão ativadas no projeto da chave e se a chave aceita este endereço do portal.');
    if (code === 'OVER_QUERY_LIMIT') throw new Error('Limite de buscas do Google atingido. Tente de novo em instantes.');
    throw new Error('Não foi possível localizar o endereço agora.');
  }
}

/** Texto do endereço para o Google: rua, número, bairro, cidade, UF e CEP. */
export function addressQuery(a: { street: string; number: string; district: string; city: string; state: string; zip: string }): string {
  const zip = a.zip.replace(/\D/g, '');
  return [
    [a.street.trim(), a.number.trim()].filter(Boolean).join(', '),
    a.district.trim(),
    [a.city.trim(), a.state].filter(Boolean).join(' - '),
    zip.length === 8 ? maskZip(zip) : '',
    'Brasil',
  ]
    .filter(Boolean)
    .join(', ');
}
