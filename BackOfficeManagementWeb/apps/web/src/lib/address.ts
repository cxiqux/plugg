/**
 * Endereço do cliente no navegador: máscara do CEP, CEP → endereço (ViaCEP) e cidades da UF (IBGE).
 * Só sai do portal o endereço, nunca dado de pessoa. Os dois serviços aceitam chamada direta do navegador.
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
