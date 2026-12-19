import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  Banner,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Field,
  Kicker,
  ListRow,
  LoadingState,
  Muted,
  Screen,
  Toggle,
} from '@/components/ui';
import { isApiError } from '@/lib/api/client';
import { addVehicle, useCarBrands, useCarModels, useCarVehicle, useCarYears, useVehicles } from '@/lib/api/drivers';
import { fieldErrors, messageFor } from '@/lib/api/errors';
import { qk, queryClient } from '@/lib/api/query';
import type { ConnectorStandard, FipeCar, FipeOption, FipeRef } from '@/lib/api/types';
import { fonts, palette, radius, space } from '@/theme/tokens';

/** No Brasil, na prática, só CCS2 (aceita carga rápida) ou Tipo 2 (só carga lenta). */
const FAST_CHARGE: { value: ConnectorStandard; label: string; confirm: string }[] = [
  { value: 'CCS2', label: 'Sim (CCS2)', confirm: 'aceita carga rápida (CCS2)' },
  { value: 'TYPE2', label: 'Não (Tipo 2)', confirm: 'não aceita carga rápida (Tipo 2)' },
];

/** Ano-modelo FIPE "32000-x" = zero km. */
const isZeroKm = (yearCode: string) => yearCode.startsWith('32000');
const yearLabel = (y: FipeOption) => (isZeroKm(y.code) ? 'Zero km' : y.name);

/** Busca sem acento e sem caixa: "eletrico" acha "Elétrico". */
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Erros da cascata: o upstream aqui é a FIPE (o texto padrão fala de pagamento). */
const fipeMessage = (err: unknown) =>
  isApiError(err, 'upstream_error') ? 'A Tabela FIPE não respondeu. Tente de novo em instantes.' : messageFor(err);

/** Cascata GET /v1/cars: marca › modelo › ano-modelo › veículo (RN-M1-14). Só elétricos ou híbridos. */
export function NewVehicleForm({ onDone, intro }: { onDone: () => void; intro?: ReactNode }) {
  const [brand, setBrand] = useState<FipeOption>();
  const [model, setModel] = useState<FipeOption>();
  const [year, setYear] = useState<FipeOption>();
  const [car, setCar] = useState<FipeCar>();
  const [search, setSearch] = useState('');

  const brands = useCarBrands();
  const models = useCarModels(brand?.code);
  const years = useCarYears(brand?.code, model?.code);
  const ref: Partial<FipeRef> = { brandId: brand?.code, modelId: model?.code, yearId: year?.code };
  const vehicle = useCarVehicle(ref);
  const vehicles = useVehicles();

  const step = !brand ? 0 : !model ? 1 : !year ? 2 : 3;
  const reset = (to: number) => {
    if (to <= 0) setBrand(undefined);
    if (to <= 1) setModel(undefined);
    if (to <= 2) setYear(undefined);
    setCar(undefined);
    setSearch('');
  };
  const pick = (set: (o: FipeOption) => void) => (o: FipeOption) => {
    set(o);
    setSearch('');
  };

  const levels = [
    { q: brands, items: (brands.data ?? []).map((b) => ({ key: b.code, label: b.name, pick: () => pick(setBrand)(b) })) },
    { q: models, items: (models.data ?? []).map((m) => ({ key: m.code, label: m.name, pick: () => pick(setModel)(m) })) },
    { q: years, items: (years.data ?? []).map((y) => ({ key: y.code, label: yearLabel(y), pick: () => pick(setYear)(y) })) },
  ] as const;

  // Marcas e modelos podem ter centenas de itens: busca local.
  const searchable = step === 0 || step === 1;
  const level = step < 3 ? levels[step as 0 | 1 | 2] : null;
  const term = fold(search.trim());
  const items = level && searchable && term ? level.items.filter((i) => fold(i.label).includes(term)) : level?.items ?? [];

  return (
    <Screen edges={['bottom']}>
      {intro}
      <View style={styles.crumbs}>
        <Crumb label={brand?.name ?? 'Marca'} active={step === 0} done={!!brand} onPress={() => reset(0)} />
        <Crumb label={model?.name ?? 'Modelo'} active={step === 1} done={!!model} onPress={() => reset(1)} />
        <Crumb label={year ? yearLabel(year) : 'Ano'} active={step === 2} done={!!year} onPress={() => reset(2)} />
        <Crumb label="Veículo" active={step === 3} done={!!car} />
      </View>

      {level ? (
        <>
          <Kicker>{['Escolha a marca', 'Escolha o modelo', 'Escolha o ano-modelo'][step]}</Kicker>
          {searchable && !level.q.isPending && !level.q.isError && (
            <Field
              label={step === 0 ? 'Buscar marca' : 'Buscar modelo'}
              placeholder={step === 0 ? 'Ex.: BYD' : 'Ex.: Dolphin'}
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
              autoCapitalize="none"
            />
          )}
          <OptionList query={level.q} items={items} filtered={!!term} />
        </>
      ) : !car ? (
        <>
          <Kicker>Confirme o veículo</Kicker>
          {vehicle.isPending ? (
            <LoadingState />
          ) : vehicle.isError ? (
            <ErrorState message={fipeMessage(vehicle.error)} onRetry={() => vehicle.refetch()} />
          ) : !vehicle.data?.length ? (
            <EmptyState
              icon="flash-off-outline"
              title="Veículo não elétrico"
              text="Esse modelo e ano não é elétrico nem híbrido na Tabela FIPE. Só esses podem ser cadastrados."
              action={<Button label="Escolher outro ano" variant="outline" onPress={() => reset(2)} />}
            />
          ) : (
            <Card style={{ paddingVertical: space.xs, gap: 0 }}>
              {vehicle.data.map((v) => (
                <Option
                  key={v.fipeCode}
                  label={v.model}
                  sub={[v.fuel, `FIPE ${v.fipeCode}`, `${v.price} (${v.referenceMonth.trim()})`].join(' · ')}
                  onPress={() => setCar(v)}
                />
              ))}
            </Card>
          )}
        </>
      ) : (
        <VehicleForm
          car={car}
          fipeRef={ref as FipeRef}
          label={`${car.brand} ${car.model} ${year ? yearLabel(year) : ''}`.trim()}
          firstVehicle={(vehicles.data?.length ?? 0) === 0}
          onChangeVehicle={() => setCar(undefined)}
          onDone={onDone}
        />
      )}
      <Muted>Marca, modelo e ano vêm da Tabela FIPE. Não é possível digitar livremente.</Muted>
    </Screen>
  );
}

function OptionList({
  query,
  items,
  filtered,
}: {
  query: { isPending: boolean; isError: boolean; error: Error | null; refetch: () => unknown };
  items: readonly { key: string; label: string; pick: () => void }[];
  filtered: boolean;
}) {
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState message={fipeMessage(query.error)} onRetry={() => query.refetch()} />;
  if (!items.length) {
    return filtered ? (
      <EmptyState title="Nada encontrado" text="Nenhuma opção com esse nome. Confira a grafia." />
    ) : (
      <EmptyState title="Nada encontrado" text="A Tabela FIPE não tem opções aqui." />
    );
  }
  return (
    <Card style={{ paddingVertical: space.xs, gap: 0 }}>
      {items.map((i) => (
        <Option key={i.key} label={i.label} onPress={i.pick} />
      ))}
    </Card>
  );
}

/** Conector (a FIPE não informa), bateria opcional, apelido e padrão. */
function VehicleForm({
  car,
  fipeRef,
  label,
  firstVehicle,
  onChangeVehicle,
  onDone,
}: {
  car: FipeCar;
  fipeRef: FipeRef;
  label: string;
  firstVehicle: boolean;
  onChangeVehicle: () => void;
  onDone: () => void;
}) {
  const [connector, setConnector] = useState<ConnectorStandard>();
  const [confirmed, setConfirmed] = useState(false);
  const [battery, setBattery] = useState('');
  const [nickname, setNickname] = useState('');
  const [isDefault, setIsDefault] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const batteryValue = battery ? Number(battery.replace(',', '.')) : undefined;
  const batteryInvalid = batteryValue !== undefined && (!Number.isFinite(batteryValue) || batteryValue <= 0 || batteryValue > 300);

  async function save() {
    if (!connector || !confirmed || batteryInvalid) return;
    setSaving(true);
    setError(null);
    setErrors({});
    try {
      await addVehicle({
        fipeCode: car.fipeCode,
        modelYear: car.modelYear,
        fipeRef,
        connectorConfirmed: true,
        connector,
        ...(batteryValue !== undefined ? { batteryKwh: batteryValue } : {}),
        ...(nickname.trim() ? { nickname: nickname.trim() } : {}),
        isDefault: firstVehicle || isDefault,
      });
      await queryClient.invalidateQueries({ queryKey: qk.vehicles });
      onDone();
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length) setErrors(fe);
      setError(messageFor(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Card style={{ paddingVertical: space.sm, gap: 0 }}>
        <ListRow icon="car-sport" title={label} subtitle={`${car.fuel} · FIPE ${car.fipeCode}`} onPress={onChangeVehicle} />
      </Card>
      {error && <Banner tone="danger" icon="alert-circle" title="Não foi possível salvar" text={error} />}

      <View style={{ gap: space.sm }}>
        <Kicker>Conector do veículo</Kicker>
        <Text style={styles.question}>Seu carro aceita carga rápida?</Text>
        <Muted>A Tabela FIPE não informa. Carro com entrada CCS2 aceita carga rápida e também a lenta (Tipo 2).</Muted>
        <View style={styles.chips}>
          {FAST_CHARGE.map((o) => (
            <Chip key={o.value} label={o.label} active={connector === o.value} onPress={() => setConnector(o.value)} />
          ))}
        </View>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: confirmed }}
          onPress={() => setConfirmed(!confirmed)}
          style={styles.check}>
          <View style={[styles.box, confirmed && styles.boxOn]}>{confirmed && <Ionicons name="checkmark" size={14} color={palette.surface} />}</View>
          <Text style={styles.checkText}>
            Confirmo que meu carro {FAST_CHARGE.find((o) => o.value === connector)?.confirm ?? '…'}.
          </Text>
        </Pressable>
        {errors.connector && <Text style={styles.error}>{errors.connector}</Text>}
      </View>

      <Field
        label="Bateria (kWh)"
        optional
        placeholder="Ex.: 60"
        keyboardType="decimal-pad"
        value={battery}
        onChangeText={setBattery}
        hint="Ajuda a estimar o tempo de recarga. A Tabela FIPE não informa."
        error={batteryInvalid ? 'Informe um valor entre 1 e 300' : errors.batteryKwh}
      />
      <Field label="Apelido" optional placeholder="Ex.: Carro da família" value={nickname} onChangeText={setNickname} maxLength={40} />
      {!firstVehicle && (
        <ListRow
          icon="star"
          title="Usar como veículo padrão"
          subtitle="Usado para filtrar carregadores compatíveis e nas recargas"
          chevron={false}
          onPress={() => setIsDefault(!isDefault)}
          right={<Toggle value={isDefault} onChange={setIsDefault} />}
        />
      )}
      <Button
        label={saving ? 'Salvando…' : 'Salvar veículo'}
        disabled={saving || !connector || !confirmed || batteryInvalid}
        onPress={save}
      />
    </>
  );
}

function Crumb({ label, active, done, onPress }: { label: string; active: boolean; done: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={done ? onPress : undefined} style={[styles.crumb, active && styles.crumbActive, done && styles.crumbDone]}>
      <Text style={[styles.crumbText, active && { color: palette.surface }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function Option({ label, sub, onPress }: { label: string; sub?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.option, pressed && { backgroundColor: palette.paper }]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.optionText}>{label}</Text>
        {sub ? <Muted>{sub}</Muted> : null}
      </View>
      <Ionicons name="chevron-forward" size={20} color={palette.faint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  crumbs: { flexDirection: 'row', gap: 6 },
  crumb: { flex: 1, height: 34, borderRadius: radius.pill, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.line, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  crumbActive: { backgroundColor: palette.ink, borderColor: palette.ink },
  crumbDone: { backgroundColor: '#EEF9D0', borderColor: '#D9F08A' },
  crumbText: { fontFamily: fonts.bodyMedium, fontSize: 12, color: palette.slate },
  option: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: space.xs, borderRadius: radius.sm },
  optionText: { fontFamily: fonts.bodyMedium, fontSize: 15, color: palette.ink },
  question: { fontFamily: fonts.displaySemi, fontSize: 17, lineHeight: 22, color: palette.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  check: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start', paddingVertical: space.xs },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: palette.faint, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  boxOn: { backgroundColor: palette.ink, borderColor: palette.ink },
  checkText: { flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: palette.slate },
  error: { fontFamily: fonts.body, fontSize: 12, color: palette.danger },
});
