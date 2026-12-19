'use client';

/**
 * Endereço em partes, usado na estação e no cliente RecarPlug: o CEP preenche rua, bairro, cidade e UF
 * (ViaCEP), que ficam travados até trocar o CEP, e a cidade vem da lista do IBGE. O que o CEP não trouxe,
 * ou tudo, sem os serviços, vale o texto digitado.
 */
import type { StationInput } from '@plugga/core';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { citiesOf, lookupZip, maskZip, normalize, type ZipAddress } from '@/lib/address';
import { Field, Input, Select } from './ui';

const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');

export interface AddressValue {
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
  zip: string;
}

export const emptyAddress = (): AddressValue => ({ street: '', number: '', complement: '', district: '', city: '', state: 'SP', zip: '' });

export function addressToForm(a: StationInput['address'] | null): AddressValue {
  // Cadastro sem endereço chega como null ou objeto vazio.
  if (!a?.street) return emptyAddress();
  return { street: a.street, number: a.number ?? '', complement: a.complement ?? '', district: a.district ?? '', city: a.city, state: a.state, zip: maskZip(a.zip) };
}

/** Municípios da UF (IBGE), guardados na sessão. */
export const useCities = (state: string) =>
  useQuery({ queryKey: ['cidades', state], queryFn: () => citiesOf(state), staleTime: Infinity, gcTime: Infinity, retry: 1, enabled: UFS.includes(state) });

/** Valida com as regras da API. `complete`: número e bairro obrigatórios (o app acha o condomínio pelo CEP e número). */
export function buildAddress(v: AddressValue, opts: { cities?: string[]; complete?: boolean } = {}) {
  const errors: Record<string, string> = {};
  const zip = v.zip.replace(/\D/g, '');
  if (v.street.trim().length < 2) errors['address.street'] = 'Informe a rua';
  if (v.number.trim().length > 20) errors['address.number'] = 'No máximo 20 caracteres';
  else if (opts.complete && !v.number.trim()) errors['address.number'] = 'Informe o número';
  if (opts.complete && v.district.trim().length < 2) errors['address.district'] = 'Informe o bairro';
  const city = opts.cities?.find((c) => normalize(c) === normalize(v.city));
  if (v.city.trim().length < 2) errors['address.city'] = 'Informe a cidade';
  else if (opts.cities && !city) errors['address.city'] = `Escolha uma cidade de ${v.state}`;
  if (!UFS.includes(v.state)) errors['address.state'] = 'Escolha a UF';
  if (zip.length !== 8) errors['address.zip'] = 'CEP com 8 dígitos';
  const address = {
    street: v.street.trim(),
    number: v.number.trim() || 's/n',
    district: v.district.trim() || undefined,
    city: city ?? v.city.trim(),
    state: v.state,
    zip,
    complement: v.complement.trim() || undefined,
  };
  return { address, errors };
}

export function AddressFields({
  value: v,
  onChange,
  err,
  required = true,
  complete,
  onSettled,
}: {
  value: AddressValue;
  onChange: (patch: Partial<AddressValue>) => void;
  /** Erro do campo, ex. `address.zip`. */
  err: (field: string) => string | undefined;
  required?: boolean;
  complete?: boolean;
  /** O CEP mudou (`newZip`) ou a pessoa saiu da rua, do número ou da cidade. */
  onSettled?: (next: AddressValue, newZip?: boolean) => void;
}) {
  const [zipStatus, setZipStatus] = useState<{ kind: 'idle' | 'loading' | 'filled' | 'notfound' | 'error'; message?: string }>({ kind: 'idle' });
  /** Último CEP consultado, para não repetir. */
  const lastZip = useRef(v.zip.replace(/\D/g, ''));
  const zipRequest = useRef(0);
  const cities = useCities(v.state);
  /** O que o último CEP digitado trouxe; null = nenhum CEP digitado ainda. */
  const [lookup, setLookup] = useState<{ found: ZipAddress | null } | null>(null);
  // Na edição, o CEP gravado diz quais campos vieram dele. O que estiver diferente fica livre para corrigir.
  const [initial] = useState(v);
  const savedZip = initial.zip.replace(/\D/g, '');
  const saved = useQuery({ queryKey: ['cep', savedZip], queryFn: () => lookupZip(savedZip), staleTime: Infinity, retry: false, enabled: savedZip.length === 8 });

  /** Campo preenchido pelo CEP: só muda com outro CEP. Cidade fora da lista do IBGE fica livre, para não travar o cadastro. */
  function locked(k: keyof ZipAddress): boolean {
    const value = lookup ? lookup.found?.[k] : v[k] === initial[k] ? saved.data?.[k] : undefined;
    if (!value || normalize(value) !== normalize(v[k])) return false;
    return k !== 'city' || !cities.data || cities.data.some((c) => normalize(c) === normalize(value));
  }
  /** O que a pessoa digitou fica; o que veio do CEP anterior sai. */
  const typed = (k: keyof ZipAddress) => (locked(k) ? '' : v[k]);

  /** CEP com máscara; com 8 dígitos novos, preenche rua, bairro, cidade e UF pelo ViaCEP. */
  async function changeZip(text: string) {
    const zip = maskZip(text);
    onChange({ zip });
    const digits = zip.replace(/\D/g, '');
    if (digits.length !== 8) {
      if (zipStatus.kind !== 'idle') setZipStatus({ kind: 'idle' });
      return;
    }
    if (digits === lastZip.current) return;
    lastZip.current = digits;
    const req = ++zipRequest.current;
    setZipStatus({ kind: 'loading' });
    let a: ZipAddress | null = null;
    let failed = false;
    try {
      a = await lookupZip(digits);
    } catch {
      failed = true;
    }
    if (req !== zipRequest.current) return;
    if (failed) lastZip.current = '';
    const found = { street: a?.street || typed('street'), district: a?.district || typed('district'), city: a?.city || typed('city'), state: a && UFS.includes(a.state) ? a.state : v.state };
    // Saiu da rua do CEP anterior: o número e o complemento eram dela.
    const moved = locked('street') && normalize(found.street) !== normalize(v.street);
    const patch = { ...found, ...(moved ? { number: '', complement: '' } : {}) };
    setLookup({ found: a });
    onChange(patch);
    if (failed) setZipStatus({ kind: 'error', message: 'Não foi possível consultar o CEP agora. Preencha o endereço à mão.' });
    else if (!a) setZipStatus({ kind: 'notfound', message: 'CEP não encontrado. Confira os números ou preencha o endereço à mão.' });
    else setZipStatus({ kind: 'filled', message: a.street ? 'Endereço preenchido pelo CEP. Complete o número.' : 'CEP geral da cidade: preencha a rua e o número.' });
    onSettled?.({ ...v, ...patch, zip }, true);
  }

  /** Cidade digitada sem acento vira o nome do IBGE ("sao paulo" → "São Paulo"). */
  function settleCity() {
    const match = cities.data?.find((c) => normalize(c) === normalize(v.city));
    if (match && match !== v.city) onChange({ city: match });
    onSettled?.(v);
  }

  return (
    <>
      <Field
        label="CEP"
        required={required}
        className="sm:col-span-2"
        error={err('address.zip') ?? (zipStatus.kind === 'notfound' || zipStatus.kind === 'error' ? zipStatus.message : undefined)}
        hint={zipStatus.kind === 'loading' ? 'Buscando o CEP…' : zipStatus.kind === 'filled' ? zipStatus.message : 'Preenche rua, bairro, cidade e UF.'}
        htmlFor="zip"
      >
        <Input id="zip" inputMode="numeric" autoComplete="postal-code" value={v.zip} onChange={(e) => void changeZip(e.target.value)} placeholder="00000-000" maxLength={9} aria-invalid={!!err('address.zip')} />
      </Field>
      <Field label="Rua" required={required} className="sm:col-span-4" error={err('address.street')} hint={locked('street') ? 'Para trocar a rua, digite outro CEP.' : undefined} htmlFor="street">
        <Input id="street" disabled={locked('street')} value={v.street} onChange={(e) => onChange({ street: e.target.value })} onBlur={() => onSettled?.(v)} maxLength={200} aria-invalid={!!err('address.street')} />
      </Field>
      <Field label="Número" required={complete} className="sm:col-span-2" error={err('address.number')} htmlFor="number" hint={complete ? undefined : 'Em branco: s/n'}>
        <Input id="number" value={v.number} onChange={(e) => onChange({ number: e.target.value })} onBlur={() => onSettled?.(v)} maxLength={20} aria-invalid={!!err('address.number')} />
      </Field>
      <Field label="Complemento" className="sm:col-span-2" error={err('address.complement')} htmlFor="complement">
        <Input id="complement" value={v.complement} onChange={(e) => onChange({ complement: e.target.value })} placeholder="Ex.: Estacionamento G2" maxLength={100} aria-invalid={!!err('address.complement')} />
      </Field>
      <Field label="Bairro" required={complete} className="sm:col-span-2" error={err('address.district')} htmlFor="district">
        <Input id="district" disabled={locked('district')} value={v.district} onChange={(e) => onChange({ district: e.target.value })} maxLength={100} aria-invalid={!!err('address.district')} />
      </Field>
      <Field label="UF" required={required} className="sm:col-span-2" error={err('address.state')} htmlFor="uf">
        {/* Troca manual de UF: a cidade da UF anterior deixa de valer. */}
        <Select id="uf" disabled={locked('state')} value={v.state} onChange={(e) => onChange({ state: e.target.value, city: e.target.value === v.state ? v.city : '' })} aria-invalid={!!err('address.state')}>
          {UFS.map((u) => (
            <option key={u}>{u}</option>
          ))}
        </Select>
      </Field>
      <Field
        label="Cidade"
        required={required}
        className="sm:col-span-4"
        error={err('address.city')}
        hint={locked('city') ? undefined : cities.isPending ? `Carregando as cidades de ${v.state}…` : cities.isError ? 'Lista de cidades indisponível: digite o nome.' : `Digite e escolha da lista de ${v.state}.`}
        htmlFor="city"
      >
        <Input id="city" disabled={locked('city')} list="cidades-da-uf" autoComplete="off" value={v.city} onChange={(e) => onChange({ city: e.target.value })} onBlur={settleCity} maxLength={100} aria-invalid={!!err('address.city')} />
        <datalist id="cidades-da-uf">
          {(cities.data ?? []).map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </Field>
    </>
  );
}
