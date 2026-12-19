'use client';

/**
 * Cadastro e edição de estação (POST /v1/manage/stations e PATCH /v1/manage/stations/:id).
 * O endereço vai em partes e o horário em faixas por dia; a API monta o texto que o app mostra.
 * Estação antiga, sem endereço em partes ou sem faixas, mantém o texto atual até alguém preencher.
 */
import { fieldErrors, isAllDay, messageFor, parseSlots, slotsText, weekdayLabel, weekdays, type Hours, type Station, type StationAccess, type StationInput, type Weekday } from '@plugga/core';
import { LocateFixed, Plus } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRef, useState, type FormEvent } from 'react';
import { AddressFields, addressToForm, buildAddress, emptyAddress, useCities, type AddressValue } from './address-fields';
import type { MapFocus } from './station-map';
import { UnavailableTag, useClientOptions } from './domain';
import { addressQuery, geocode, GOOGLE_MAPS_KEY } from '@/lib/address';
import { focusFirstInvalid } from '@/lib/hooks';
import { Banner, Button, Card, CardBody, CardHeader, Checkbox, Field, Input, Select, Skeleton, Textarea } from './ui';

const StationMap = dynamic(() => import('./station-map'), { ssr: false, loading: () => <Skeleton className="h-[320px] rounded-lg" /> });

const AMENITY_SUGGESTIONS = ['Estacionamento', 'Coberto', 'Banheiro', 'Café', 'Loja de conveniência', 'Wi-Fi', 'Acessível'];
const ALL_DAY = { open: '00:00', close: '23:59' };

type DayMode = 'closed' | '24h' | 'ranges';
interface DayForm {
  mode: DayMode;
  /** Faixas digitadas, ex. "07:00-12:00, 13:00-22:00". */
  text: string;
}

export interface StationFormValue extends AddressValue {
  name: string;
  /** Cliente RecarPlug dono da estação; vazio = cliente padrão da rede. */
  clientId: string;
  access: StationAccess;
  lat: string;
  lng: string;
  days: Record<Weekday, DayForm>;
  amenities: string[];
  photosText: string;
}

/** Como a estação está gravada quando faltam as partes do endereço ou as faixas do horário. */
export interface StationFormOrigin {
  /** Endereço em texto, quando a API não tem as partes. */
  addressText?: string;
  /** Horário em texto, quando a API não tem as faixas. */
  hoursText?: string | null;
}

/** O que vai para a API. No cadastro, endereço e horário vão sempre; na edição, só se foram preenchidos. */
export type StationPayload = Omit<StationInput, 'address' | 'hours'> & { address?: StationInput['address']; hours?: Hours };

const sameDays = (d: DayForm): Record<Weekday, DayForm> => Object.fromEntries(weekdays.map((w) => [w, { ...d }])) as Record<Weekday, DayForm>;

export function emptyStation(): StationFormValue {
  return {
    name: '',
    ...emptyAddress(),
    clientId: '',
    access: 'public',
    lat: '',
    lng: '',
    days: sameDays({ mode: 'ranges', text: '07:00-22:00' }),
    amenities: ['Estacionamento'],
    photosText: '',
  };
}

function daysFromHours(h: Hours): Record<Weekday, DayForm> {
  return Object.fromEntries(
    weekdays.map((d) => {
      const slots = h[d] ?? [];
      const mode: DayMode = slots.length === 0 ? 'closed' : isAllDay(slots) ? '24h' : 'ranges';
      return [d, { mode, text: mode === 'ranges' ? slotsText(slots) : '07:00-22:00' }];
    }),
  ) as Record<Weekday, DayForm>;
}

export function stationToForm(s: Station): { value: StationFormValue; origin: StationFormOrigin } {
  const a = s.addressParts;
  const origin: StationFormOrigin = {};
  if (!a) origin.addressText = s.address;
  let days: Record<Weekday, DayForm>;
  if (s.hours) days = daysFromHours(s.hours);
  else if (s.openingHours === '24h') days = sameDays({ mode: '24h', text: '07:00-22:00' });
  else {
    origin.hoursText = s.openingHours;
    days = sameDays({ mode: 'ranges', text: '07:00-22:00' });
  }
  return {
    value: {
      name: s.name,
      ...addressToForm(a),
      clientId: s.client?.id ?? '',
      access: s.access,
      lat: String(s.location.lat),
      lng: String(s.location.lng),
      days,
      amenities: [...s.amenities],
      photosText: s.photos.join('\n'),
    },
    origin,
  };
}

const num = (t: string) => Number(t.trim().replace(',', '.'));
const isUrl = (t: string) => {
  try {
    const u = new URL(t);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
};

/** Monta o corpo e valida com as regras da API, com as mensagens em português. `cities`: municípios da UF (IBGE), quando carregados. */
function build(
  v: StationFormValue,
  opts: { sendAddress: boolean; sendHours: boolean; cities?: string[] },
): { payload: StationPayload | null; errors: Record<string, string> } {
  const e: Record<string, string> = {};
  const name = v.name.trim();
  if (name.length < 2 || name.length > 120) e.name = 'De 2 a 120 caracteres';

  let address: StationInput['address'] | undefined;
  if (opts.sendAddress) {
    const a = buildAddress(v, { cities: opts.cities });
    Object.assign(e, a.errors);
    address = a.address;
  }

  const lat = num(v.lat);
  const lng = num(v.lng);
  if (!v.lat.trim() || !v.lng.trim()) e['geo.lat'] = 'Marque a estação no mapa';
  else {
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) e['geo.lat'] = 'Latitude de -90 a 90';
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) e['geo.lng'] = 'Longitude de -180 a 180';
  }

  let hours: Hours | undefined;
  if (opts.sendHours) {
    hours = {};
    for (const d of weekdays) {
      const day = v.days[d];
      if (day.mode === 'closed') hours[d] = [];
      else if (day.mode === '24h') hours[d] = [{ ...ALL_DAY }];
      else {
        const r = parseSlots(day.text);
        if (r.error !== null) e[`hours.${d}`] = r.error;
        else hours[d] = r.slots;
      }
    }
  }

  const amenities = v.amenities.map((a) => a.trim()).filter(Boolean);
  if (amenities.length > 20) e.amenities = 'No máximo 20 comodidades';
  else if (amenities.some((a) => a.length < 2 || a.length > 40)) e.amenities = 'Cada comodidade com 2 a 40 caracteres';

  const photos = v.photosText.split('\n').map((s) => s.trim()).filter(Boolean);
  if (photos.length > 10) e.photos = 'No máximo 10 fotos';
  else if (photos.some((p) => p.length > 500 || !isUrl(p))) e.photos = 'Uma URL completa (https://…) por linha';

  if (Object.keys(e).length) return { payload: null, errors: e };
  return { payload: { name, address, geo: { lat, lng }, hours, amenities, photos, clientId: v.clientId || undefined, access: v.access }, errors: e };
}

export function StationForm({
  initial,
  origin = {},
  submitLabel,
  onSubmit,
  editing,
}: {
  initial: StationFormValue;
  origin?: StationFormOrigin;
  submitLabel: string;
  onSubmit: (p: StationPayload) => Promise<unknown>;
  editing?: boolean;
}) {
  const [v, setV] = useState(initial);
  const [hoursTouched, setHoursTouched] = useState(false);
  const [newAmenity, setNewAmenity] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [geo, setGeo] = useState<{ kind: 'idle' | 'loading' | 'exact' | 'approx' | 'notfound' | 'error'; message?: string }>({ kind: 'idle' });
  const [focus, setFocus] = useState<MapFocus | null>(null);
  /** A pessoa já pôs o pino (clique, arrasto ou digitou a coordenada): a busca automática não mexe mais nele. */
  const pinTouched = useRef(!!editing);
  /** Última busca no Google, para não repetir. */
  const lastQuery = useRef('');

  const cities = useCities(v.state);
  const clients = useClientOptions();
  // No portal do cliente a estação já é dele, com o acesso do tipo dele. Só a administradora escolhe o condomínio.
  const ofGroup = !!clients.data?.some((c) => c.type.isGroup);
  // Sem dono informado, a estação fica com o cliente padrão da rede.
  const client = clients.data?.find((c) => (v.clientId ? c.id === v.clientId : c.isDefault));

  const set = <K extends keyof StationFormValue>(k: K, val: StationFormValue[K]) => setV((x) => ({ ...x, [k]: val }));
  const setDay = (d: Weekday, patch: Partial<DayForm>) => {
    setHoursTouched(true);
    setV((x) => ({ ...x, days: { ...x.days, [d]: { ...x.days[d], ...patch } } }));
  };

  const addressMissing = origin.addressText !== undefined;
  const addressFilled = [v.street, v.number, v.complement, v.district, v.zip].some((t) => t.trim() !== '');
  const sendAddress = !editing || !addressMissing || addressFilled;
  const hoursMissing = origin.hoursText !== undefined;
  const sendHours = !editing || !hoursMissing || hoursTouched;

  /** Erro do campo ou do primeiro subcampo (a API aponta, por exemplo, hours.mon.0.open). */
  const err = (k: string) => errors[k] ?? Object.entries(errors).find(([f]) => f.startsWith(`${k}.`))?.[1];

  /** Endereço → pino, pelo Google. `auto`: só se a pessoa ainda não pôs o pino e a busca mudou. */
  async function locate(a: AddressValue, auto: boolean) {
    if (!GOOGLE_MAPS_KEY) return;
    if (a.street.trim().length < 2 || a.city.trim().length < 2) {
      if (!auto) setGeo({ kind: 'notfound', message: 'Preencha a rua e a cidade (ou o CEP) antes de localizar.' });
      return;
    }
    const query = addressQuery(a);
    if (auto && (pinTouched.current || query === lastQuery.current)) return;
    lastQuery.current = query;
    setGeo({ kind: 'loading' });
    try {
      const hit = await geocode(query);
      if (!hit) {
        setGeo({ kind: 'notfound', message: 'O Google não encontrou este endereço. Confira o número ou clique no mapa.' });
        return;
      }
      pinTouched.current = false;
      setV((x) => ({ ...x, lat: String(hit.lat), lng: String(hit.lng) }));
      clearGeoErrors();
      setFocus({ lat: hit.lat, lng: hit.lng, key: (focus?.key ?? 0) + 1 });
      setGeo({ kind: hit.exact ? 'exact' : 'approx' });
    } catch (x) {
      setGeo({ kind: 'error', message: x instanceof Error ? x.message : 'Não foi possível localizar o endereço agora.' });
    }
  }

  /** Tira os erros da coordenada quando o pino muda. */
  const clearGeoErrors = () => setErrors((x) => Object.fromEntries(Object.entries(x).filter(([k]) => !k.startsWith('geo.'))));

  /** Pino posto pela pessoa: clique, arrasto ou coordenada digitada. */
  function pick(lat: number, lng: number) {
    pinTouched.current = true;
    setV((x) => ({ ...x, lat: String(lat), lng: String(lng) }));
    setGeo({ kind: 'idle' });
    clearGeoErrors();
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setError(null);
    const { payload, errors: local } = build(v, { sendAddress, sendHours, cities: cities.data });
    setErrors(local);
    if (!payload) {
      setError('Confira os campos destacados.');
      focusFirstInvalid(form);
      return;
    }
    setBusy(true);
    try {
      await onSubmit({ ...payload, access: undefined });
    } catch (x) {
      setErrors(fieldErrors(x));
      setError(messageFor(x));
      focusFirstInvalid(form);
    } finally {
      setBusy(false);
    }
  }

  const suggestions = [...AMENITY_SUGGESTIONS, ...v.amenities.filter((a) => !AMENITY_SUGGESTIONS.includes(a))];
  const lat = num(v.lat);
  const lng = num(v.lng);
  // Campo vazio vira 0 em Number(''): sem coordenada digitada, não há pino.
  const hasPin = v.lat.trim() !== '' && v.lng.trim() !== '' && Number.isFinite(lat) && Number.isFinite(lng);
  const point = hasPin ? [{ id: 'x', name: v.name || 'Nova estação', lat, lng, tone: 'ok' as const }] : [];

  function addAmenity() {
    const a = newAmenity.trim();
    if (!a) return;
    if (!v.amenities.includes(a)) set('amenities', [...v.amenities, a]);
    setNewAmenity('');
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
      <Card>
        <CardHeader title="Identificação e endereço" description="O nome aparece no mapa e no recibo do motorista." />
        <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-6">
          <Field label="Nome da estação" required className="sm:col-span-6" error={err('name')} htmlFor="name">
            <Input id="name" value={v.name} onChange={(e) => set('name', e.target.value)} placeholder="Eletroposto Paulista" maxLength={120} aria-invalid={!!err('name')} />
          </Field>
          {addressMissing && (
            <div className="sm:col-span-6">
              <Banner tone="info" title="Endereço gravado só em texto">
                Hoje: {origin.addressText}. Deixe os campos abaixo em branco para manter, ou preencha todos para trocar.
              </Banner>
            </div>
          )}
          <AddressFields
            value={v}
            onChange={(patch) => setV((x) => ({ ...x, ...patch }))}
            err={err}
            required={!addressMissing}
            onSettled={(a, newZip) => {
              // CEP novo é endereço novo: o pino do anterior não vale mais.
              if (newZip) pinTouched.current = false;
              void locate(a, true);
            }}
          />
        </CardBody>
      </Card>

      {ofGroup && (
        <Card>
          <CardHeader title="Condomínio" description="O dono da estação recebe o repasse das recargas, menos a comissão dele." />
          <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Condomínio da estação" error={err('clientId')} hint={clients.isError ? 'Não foi possível carregar os clientes agora.' : client ? client.type.label : undefined} htmlFor="clientId">
              <Select
                id="clientId"
                value={client?.id ?? ''}
                disabled={!clients.data}
                onChange={(e) => {
                  const next = clients.data?.find((c) => c.id === e.target.value);
                  if (next) setV((x) => ({ ...x, clientId: next.id }));
                }}
                aria-invalid={!!err('clientId')}
              >
                {!clients.data ? <option value="">Carregando…</option> : !client && <option value="">Escolha</option>}
                {(clients.data ?? [])
                  .filter((c) => c.id === client?.id || (c.status === 'active' && !c.type.isGroup))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.displayName}
                    </option>
                  ))}
              </Select>
            </Field>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Localização"
          description="O pino é o ponto que o motorista vê no mapa. Localize pelo endereço e ajuste clicando no mapa ou arrastando o pino."
          actions={
            <Button size="sm" icon={<LocateFixed className="size-3.5" />} loading={geo.kind === 'loading'} disabled={!GOOGLE_MAPS_KEY} onClick={() => void locate(v, false)}>
              Localizar endereço no mapa
            </Button>
          }
        />
        <CardBody className="flex flex-col gap-4">
          {!GOOGLE_MAPS_KEY && (
            <Banner tone="neutral" title="Busca no Google não configurada">
              Falta a chave NEXT_PUBLIC_GOOGLE_MAPS_API_KEY. Clique no mapa para posicionar o pino.
            </Banner>
          )}
          {geo.kind === 'approx' && <Banner tone="warning">Posição aproximada: confira o pino e arraste se precisar.</Banner>}
          {geo.kind === 'exact' && <Banner tone="success">Endereço localizado. Ajuste o pino se a entrada da estação for em outro ponto.</Banner>}
          {(geo.kind === 'notfound' || geo.kind === 'error') && <Banner tone={geo.kind === 'error' ? 'danger' : 'warning'}>{geo.message}</Banner>}
          <StationMap height={320} points={point} focus={focus} onPick={pick} />
          {err('geo.lat') === 'Marque a estação no mapa' && <p className="text-xs text-danger">Marque a estação no mapa: localize pelo endereço ou clique no ponto certo.</p>}
          <div className="grid grid-cols-2 gap-4 sm:max-w-md">
            <Field label="Latitude" error={err('geo.lat') === 'Marque a estação no mapa' ? undefined : err('geo.lat')} htmlFor="lat">
              <Input
                id="lat"
                inputMode="decimal"
                value={v.lat}
                onChange={(e) => {
                  pinTouched.current = true;
                  set('lat', e.target.value);
                  clearGeoErrors();
                }}
                className="h-9 text-[13px]"
                aria-invalid={!!err('geo.lat')}
              />
            </Field>
            <Field label="Longitude" error={err('geo.lng')} htmlFor="lng">
              <Input
                id="lng"
                inputMode="decimal"
                value={v.lng}
                onChange={(e) => {
                  pinTouched.current = true;
                  set('lng', e.target.value);
                  clearGeoErrors();
                }}
                className="h-9 text-[13px]"
                aria-invalid={!!err('geo.lng')}
              />
            </Field>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Horário de funcionamento" description="Faixas no formato 07:00-22:00, separadas por vírgula (até 4 por dia). O app mostra o resumo." />
        <CardBody className="flex flex-col divide-y divide-line">
          {hoursMissing && !hoursTouched && (
            <div className="pb-3">
              <Banner tone="info" title="Horário gravado só em texto">
                Hoje: {origin.hoursText || 'não informado'}. Mude qualquer dia abaixo para gravar o horário por faixas.
              </Banner>
            </div>
          )}
          {weekdays.map((d) => {
            const day = v.days[d];
            return (
              <div key={d} className="grid grid-cols-1 items-center gap-2 py-2.5 sm:grid-cols-[110px_160px_1fr]">
                <span className="text-sm font-medium">{weekdayLabel[d]}</span>
                <Select aria-label={`Horário de ${weekdayLabel[d]}`} value={day.mode} onChange={(e) => setDay(d, { mode: e.target.value as DayMode })}>
                  <option value="ranges">Faixas</option>
                  <option value="24h">24 horas</option>
                  <option value="closed">Fechada</option>
                </Select>
                {day.mode === 'ranges' ? (
                  <Input aria-label={`Faixas de ${weekdayLabel[d]}`} value={day.text} onChange={(e) => setDay(d, { text: e.target.value })} aria-invalid={!!err(`hours.${d}`)} />
                ) : (
                  <span className="text-sm text-muted">{day.mode === '24h' ? 'Aberta o dia todo' : 'Fechada'}</span>
                )}
                {err(`hours.${d}`) && <p className="text-xs text-danger sm:col-start-3">{err(`hours.${d}`)}</p>}
              </div>
            );
          })}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Comodidades e fotos" />
        <CardBody className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div className="flex flex-col gap-2.5">
            {suggestions.map((a) => (
              <Checkbox
                key={a}
                label={a}
                checked={v.amenities.includes(a)}
                onChange={(on) => set('amenities', on ? [...v.amenities, a] : v.amenities.filter((y) => y !== a))}
              />
            ))}
            <div className="mt-1 flex gap-2">
              <Input
                aria-label="Outra comodidade"
                aria-invalid={!!err('amenities')}
                placeholder="Outra comodidade"
                value={newAmenity}
                maxLength={40}
                onChange={(e) => setNewAmenity(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addAmenity();
                  }
                }}
              />
              <Button icon={<Plus className="size-4" />} onClick={addAmenity} disabled={newAmenity.trim().length < 2}>
                Incluir
              </Button>
            </div>
            {err('amenities') && <p className="text-xs text-danger">{err('amenities')}</p>}
          </div>
          <div className="flex flex-col gap-4">
            <Field label="Fotos" hint="Uma URL por linha, até 10. O envio de arquivo depende do armazenamento de fotos." error={err('photos')} htmlFor="photos">
              <Textarea id="photos" value={v.photosText} onChange={(e) => set('photosText', e.target.value)} placeholder="https://..." aria-invalid={!!err('photos')} />
            </Field>
            {editing && (
              <Field label="Situação" htmlFor="status" hint="Tirar a estação do mapa do motorista.">
                <div className="flex flex-wrap items-center gap-2">
                  <Select id="status" value="active" disabled className="max-w-40">
                    <option value="active">Ativa</option>
                  </Select>
                  <UnavailableTag />
                </div>
              </Field>
            )}
          </div>
        </CardBody>
      </Card>

      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="submit" variant="dark" loading={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
