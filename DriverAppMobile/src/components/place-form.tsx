import { Stack } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { placeKind } from '@/components/domain';
import { Badge, Banner, Button, Card, Chip, Field, Kicker, ListRow, Muted, Screen, Toggle } from '@/components/ui';
import { isApiError } from '@/lib/api/client';
import {
  addPlace,
  deletePlace,
  lookupCep,
  matchCondominium,
  requestMembership,
  updatePlace,
  useMemberships,
  type PlaceInput,
} from '@/lib/api/drivers';
import { fieldErrors, messageFor } from '@/lib/api/errors';
import { qk, queryClient } from '@/lib/api/query';
import type { Address, CondoMatch, Place, PlaceKind } from '@/lib/api/types';
import { maskCep, onlyDigits } from '@/lib/documents';
import { addressFromCoords, currentCoords, geocodeAddress, type Coords } from '@/lib/location';
import { fonts, palette, radius, space } from '@/theme/tokens';

const KINDS: PlaceKind[] = ['home', 'work', 'gym', 'other'];
const EMPTY: Address = { street: '', number: '', district: '', city: '', state: '', zip: '', complement: '' };

export const CONDO_HINT = 'Mora em condomínio que usa o RecarPlug nos carregadores? Informe o endereço do condomínio.';

function initialAddress(existing?: Place): Address {
  return existing ? { ...EMPTY, ...existing.address, zip: maskCep(existing.address.zip) } : EMPTY;
}

/**
 * Formulário de endereço (conta e onboarding).
 *  - CEP com 8 dígitos preenche rua, bairro, cidade e UF.
 *  - CEP + número de um condomínio cliente mostra o cartão do condomínio e permite pedir
 *    acesso de morador (a aprovação é do síndico/administradora, pela gestão).
 */
export function PlaceEditor({
  existing,
  onDone,
  title,
  intro,
}: {
  existing?: Place;
  /** Depois de salvar ou remover. */
  onDone: () => void;
  /** Título do cabeçalho; sem ele, "Novo endereço"/"Editar endereço". */
  title?: string;
  /** Conteúdo acima do formulário (ex.: texto e "Pular" do onboarding). */
  intro?: ReactNode;
}) {
  const [kind, setKind] = useState<PlaceKind>(existing?.kind ?? 'home');
  const [label, setLabel] = useState(existing?.label ?? placeKind.home.label);
  const [labelTouched, setLabelTouched] = useState(Boolean(existing));
  const [address, setAddress] = useState<Address>(() => initialAddress(existing));
  const [isPrimary, setIsPrimary] = useState(existing?.isPrimary ?? true);
  // Coordenadas confiáveis para um endereço específico (da localização atual ou do cadastro).
  const [coords, setCoords] = useState<{ value: Coords; forAddress: string } | null>(() =>
    existing?.location ? { value: existing.location, forAddress: JSON.stringify(initialAddress(existing)) } : null,
  );
  const [busy, setBusy] = useState<'save' | 'locate' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // CEP → endereço. Só busca quando o CEP muda (não ao abrir um endereço já salvo).
  const [cepBusy, setCepBusy] = useState(false);
  const lastCep = useRef(onlyDigits(existing?.address.zip ?? ''));
  // Condomínio cliente no CEP + número.
  // Resposta da busca guardada com o CEP + número consultados: vale só enquanto eles não mudam.
  const [found, setFound] = useState<{ key: string; match: CondoMatch | null } | null>(null);
  const appliedCondo = useRef<string | null>(null);
  const [unit, setUnit] = useState(existing?.address.complement ?? '');
  const [askAccess, setAskAccess] = useState(true);
  const memberships = useMemberships();

  const zipDigits = onlyDigits(address.zip);
  const number = address.number.trim();
  const condoKey = zipDigits.length === 8 && number ? `${zipDigits}:${number}` : null;
  const condo = found && found.key === condoKey ? found.match : null;

  useEffect(() => {
    if (zipDigits.length !== 8 || zipDigits === lastCep.current) return;
    lastCep.current = zipDigits;
    let alive = true;
    setCepBusy(true);
    lookupCep(zipDigits)
      .then((r) => {
        if (!alive) return;
        setAddress((cur) => ({
          ...cur,
          street: r.street || cur.street,
          district: r.district || cur.district,
          city: r.city || cur.city,
          state: r.state || cur.state,
        }));
        setErrors((cur) => ({ ...cur, 'address.zip': '' }));
      })
      .catch((err) => {
        if (!alive) return;
        // CEP inexistente avisa no campo; serviço fora: preenche à mão, sem alarde.
        if (isApiError(err, 'not_found')) setErrors((cur) => ({ ...cur, 'address.zip': 'CEP não encontrado' }));
      })
      .finally(() => alive && setCepBusy(false));
    return () => {
      alive = false;
    };
  }, [zipDigits]);

  useEffect(() => {
    if (!condoKey) return;
    let alive = true;
    const t = setTimeout(() => {
      matchCondominium(zipDigits, number)
        .then((m) => {
          if (!alive) return;
          setFound({ key: condoKey, match: m });
          // Condomínio reconhecido: completa o endereço com o cadastrado e usa o nome dele
          // (só quando o nome ainda é o padrão do tipo, ou seja, o motorista não digitou outro).
          if (!m || appliedCondo.current === m.clientId) return;
          appliedCondo.current = m.clientId;
          const parts = m.addressParts;
          if (parts) {
            setAddress((cur) => ({
              ...cur,
              street: parts.street || cur.street,
              district: parts.district || cur.district,
              city: parts.city || cur.city,
              state: parts.state || cur.state,
            }));
          }
          setLabel((cur) => (KINDS.some((k) => placeKind[k].label === cur) ? m.name.slice(0, 60) : cur));
        })
        .catch(() => alive && setFound({ key: condoKey, match: null }));
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [condoKey, zipDigits, number]);

  const activeMembership = condo
    ? memberships.data?.find((m) => m.clientId === condo.clientId && (m.status === 'requested' || m.status === 'approved'))
    : undefined;

  const set = (k: keyof Address) => (v: string) => {
    setAddress((cur) => ({ ...cur, [k]: k === 'zip' ? maskCep(v) : k === 'state' ? v.toUpperCase().slice(0, 2) : v }));
    if (errors[`address.${k}`]) setErrors((cur) => ({ ...cur, [`address.${k}`]: '' }));
  };

  function pickKind(k: PlaceKind) {
    setKind(k);
    if (!labelTouched) setLabel(condo ? condo.name.slice(0, 60) : placeKind[k].label);
  }

  async function fillFromMyLocation() {
    setBusy('locate');
    setError(null);
    const c = await currentCoords();
    if (!c) {
      setBusy(null);
      setError('Não conseguimos sua localização. Ative a permissão de localização ou preencha o endereço.');
      return;
    }
    const found = await addressFromCoords(c);
    const next = { ...address, ...Object.fromEntries(Object.entries(found ?? {}).filter(([, v]) => v)) } as Address;
    next.zip = maskCep(next.zip);
    lastCep.current = onlyDigits(next.zip); // já veio completo: não sobrescreve com o CEP
    setAddress(next);
    setCoords({ value: c, forAddress: JSON.stringify(next) });
    setBusy(null);
  }

  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!label.trim()) e.label = 'Dê um nome ao endereço';
    if (!address.street.trim()) e['address.street'] = 'Informe a rua';
    if (!address.number.trim()) e['address.number'] = 'Informe o número (ou s/n)';
    if (!address.district.trim()) e['address.district'] = 'Informe o bairro';
    if (!address.city.trim()) e['address.city'] = 'Informe a cidade';
    if (!/^[A-Z]{2}$/.test(address.state)) e['address.state'] = 'UF com 2 letras';
    if (onlyDigits(address.zip).length !== 8) e['address.zip'] = 'CEP com 8 dígitos';
    return e;
  }

  async function save() {
    const e = validate();
    setErrors(e);
    setError(null);
    if (Object.keys(e).length) return;
    setBusy('save');
    // No condomínio, a unidade vira o complemento do endereço.
    const complement = (condo ? unit : address.complement ?? '').trim();
    const clean: Address = {
      street: address.street.trim(),
      number: address.number.trim(),
      district: address.district.trim(),
      city: address.city.trim(),
      state: address.state,
      zip: onlyDigits(address.zip),
      ...(complement ? { complement } : {}),
    };
    // A API não geocodifica: reaproveita coordenadas do mesmo endereço ou geocodifica no aparelho.
    const location = coords && coords.forAddress === JSON.stringify(address) ? coords.value : await geocodeAddress(clean);
    const body: PlaceInput = { kind, label: label.trim(), address: clean, isPrimary, ...(location ? { location } : {}) };
    let place: Place;
    try {
      place = existing ? await updatePlace(existing.id, body) : await addPlace(body);
      await queryClient.invalidateQueries({ queryKey: qk.places });
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length) setErrors(fe);
      setError(messageFor(err));
      setBusy(null);
      return;
    }

    if (condo && askAccess && !activeMembership) {
      try {
        await requestMembership({ clientId: condo.clientId, placeId: place.id, ...(unit.trim() ? { unit: unit.trim() } : {}) });
        await queryClient.invalidateQueries({ queryKey: qk.memberships });
        Alert.alert(
          'Pedido enviado',
          `O ${condo.name} vai analisar seu pedido de morador. Quando aprovar, os carregadores do condomínio aparecem no seu mapa.`,
        );
      } catch (err) {
        // O endereço já foi salvo: o pedido pode ser refeito em Conta › Condomínios.
        Alert.alert('Endereço salvo, mas o pedido de morador falhou', `${messageFor(err)} Tente de novo em Conta › Condomínios.`);
      }
    }
    setBusy(null);
    onDone();
  }

  function confirmDelete() {
    if (!existing) return;
    Alert.alert('Remover endereço?', existing.label, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Remover',
        style: 'destructive',
        onPress: async () => {
          setBusy('delete');
          try {
            await deletePlace(existing.id);
            await queryClient.invalidateQueries({ queryKey: qk.places });
            onDone();
          } catch (err) {
            setError(messageFor(err));
            setBusy(null);
          }
        },
      },
    ]);
  }

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: title ?? (existing ? 'Editar endereço' : 'Novo endereço') }} />
      {intro}
      {error && <Banner tone="danger" icon="alert-circle" title="Atenção" text={error} />}
      {!existing && <Banner icon="business" title="Condomínio com RecarPlug" text={CONDO_HINT} />}

      <View style={{ gap: space.sm }}>
        <Kicker>Tipo</Kicker>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {KINDS.map((k) => (
            <Chip key={k} label={placeKind[k].label} icon={placeKind[k].icon} active={kind === k} onPress={() => pickKind(k)} />
          ))}
        </View>
      </View>
      <Field
        label="Nome"
        value={label}
        onChangeText={(v) => {
          setLabel(v);
          setLabelTouched(true);
        }}
        maxLength={60}
        error={errors.label}
      />

      <Button
        label={busy === 'locate' ? 'Buscando sua localização…' : 'Usar minha localização atual'}
        icon="locate"
        variant="outline"
        disabled={busy !== null}
        onPress={fillFromMyLocation}
      />

      <Field
        label="CEP"
        placeholder="00000-000"
        keyboardType="number-pad"
        value={address.zip}
        onChangeText={set('zip')}
        maxLength={9}
        hint={cepBusy ? 'Buscando o endereço…' : undefined}
        error={errors['address.zip']}
      />
      <Field label="Rua" value={address.street} onChangeText={set('street')} autoComplete="street-address" error={errors['address.street']} />
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <Field label="Número" value={address.number} onChangeText={set('number')} error={errors['address.number']} />
        </View>
        {!condo && (
          <View style={{ flex: 2 }}>
            <Field label="Complemento" placeholder="Opcional" value={address.complement ?? ''} onChangeText={set('complement')} />
          </View>
        )}
      </View>

      {condo && (
        <Card style={styles.condo}>
          <View style={{ gap: 4 }}>
            <Kicker>Condomínio com RecarPlug</Kicker>
            <Text style={styles.condoName}>{condo.name}</Text>
            {condo.address ? <Muted>{condo.address}</Muted> : null}
          </View>
          <Field label="Apartamento / unidade" optional placeholder="Ex.: Apto 12B" value={unit} onChangeText={setUnit} maxLength={40} />
          {activeMembership ? (
            <Badge
              label={activeMembership.status === 'approved' ? 'Você já é morador aprovado' : 'Pedido de morador aguardando aprovação'}
              tone={activeMembership.status === 'approved' ? 'success' : 'warning'}
            />
          ) : (
            <ListRow
              icon="key"
              title="Solicitar acesso de morador"
              subtitle="O síndico ou a administradora aprova. Depois disso, os carregadores do condomínio aparecem no seu mapa."
              chevron={false}
              onPress={() => setAskAccess(!askAccess)}
              right={<Toggle value={askAccess} onChange={setAskAccess} />}
            />
          )}
        </Card>
      )}

      <Field label="Bairro" value={address.district} onChangeText={set('district')} error={errors['address.district']} />
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ flex: 3 }}>
          <Field label="Cidade" value={address.city} onChangeText={set('city')} error={errors['address.city']} />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="UF" value={address.state} onChangeText={set('state')} autoCapitalize="characters" maxLength={2} error={errors['address.state']} />
        </View>
      </View>

      <ListRow
        icon="star"
        title="Principal deste tipo"
        subtitle={`Seu ${placeKind[kind].label.toLowerCase()} principal`}
        chevron={false}
        onPress={() => setIsPrimary(!isPrimary)}
        right={<Toggle value={isPrimary} onChange={setIsPrimary} />}
      />

      <Button
        label={busy === 'save' ? 'Salvando…' : condo && askAccess && !activeMembership ? 'Salvar e pedir acesso' : 'Salvar endereço'}
        disabled={busy !== null}
        onPress={save}
      />
      {existing && <Button label={busy === 'delete' ? 'Removendo…' : 'Remover endereço'} variant="danger" disabled={busy !== null} onPress={confirmDelete} />}
      <Muted>A posição no mapa é calculada no seu aparelho a partir do endereço.</Muted>
    </Screen>
  );
}

const styles = StyleSheet.create({
  condo: { gap: space.md, borderWidth: 1, borderColor: palette.info, borderRadius: radius.md },
  condoName: { fontFamily: fonts.display, fontSize: 17, lineHeight: 22, color: palette.ink },
});
