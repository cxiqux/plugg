import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Keyboard, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextStyle } from 'react-native';

import { CondoBadge, ConnectorBadge, connectorSpeed } from '@/components/domain';
import { StationMap } from '@/components/station-map';
import { Banner, Button, Card, Chip, EmptyState, ErrorState, Heading, IconButton, Kicker, LoadingState, Muted, Screen } from '@/components/ui';
import { useActiveSession, useStations } from '@/lib/api/charging';
import { useProfile, useVehicles } from '@/lib/api/drivers';
import { messageFor } from '@/lib/api/errors';
import { queryClient } from '@/lib/api/query';
import type { Station } from '@/lib/api/types';
import { useWallet } from '@/lib/api/wallet';
import { kw, money } from '@/lib/format';
import { ensureForegroundPermission, useLocationPermission, useMyCoords } from '@/lib/location';
import { highlightParts, matchStation, searchTokens, suggestStations, type Range, type Suggestion } from '@/lib/station-search';
import { fonts, palette, radius, space } from '@/theme/tokens';

type Filter = 'livres' | 'dc' | 'ac' | 'compativel';

const distanceText = (m: number | null) => (m == null ? null : m < 1000 ? `${m} m` : `${(m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`);

export default function MapScreen() {
  const [view, setView] = useState<'mapa' | 'lista'>('mapa');
  const [filters, setFilters] = useState<Filter[]>(['compativel']);
  const [search, setSearch] = useState('');
  /** Estação escolhida numa sugestão da busca: a tela mostra só ela. */
  const [pickedId, setPickedId] = useState<string>();
  const [selectedId, setSelectedId] = useState<string>();

  const profile = useProfile();
  const vehicles = useVehicles();
  const wallet = useWallet();
  const active = useActiveSession();
  const coords = useMyCoords();
  const permission = useLocationPermission();
  const me = coords.data ?? null;

  const has = (f: Filter) => filters.includes(f);
  const toggle = (f: Filter) => setFilters((cur) => (cur.includes(f) ? cur.filter((x) => x !== f) : [...cur, f]));
  // DC e AC juntos = sem filtro de corrente.
  const current = has('dc') !== has('ac') ? (has('dc') ? 'dc' : 'ac') : undefined;
  const stations = useStations({ lat: me?.lat, lng: me?.lng, current, availableOnly: has('livres') });
  // Todas as estações recebidas, sem os filtros: base das sugestões da busca.
  // Sem chip ligado, é a mesma consulta (mesma chave de cache) que a de cima.
  const allStations = useStations({ lat: me?.lat, lng: me?.lng });

  const vehicle = vehicles.data?.find((v) => v.isDefault) ?? vehicles.data?.[0];
  const tokens = searchTokens(search);
  const picked = pickedId ? allStations.data?.find((s) => s.id === pickedId) : undefined;
  const list = picked
    ? [picked]
    : (stations.data ?? []).filter(
        (s) =>
          // "compatível" usa o cálculo da API com o veículo padrão (null = sem veículo: não filtra).
          (!has('compativel') || s.compatible !== false) && (!tokens.length || matchStation(s, tokens) !== null),
      );
  const selected = list.find((s) => s.id === selectedId) ?? list[0];
  // Visível enquanto há texto e nada escolhido, mesmo com o teclado fechado (como no Google Maps).
  // Não depende do foco: na web o campo perde o foco antes do clique chegar na sugestão.
  const suggestions = tokens.length && !picked && allStations.data ? suggestStations(allStations.data, search) : null;

  function changeSearch(text: string) {
    setSearch(text);
    setPickedId(undefined);
  }

  function pick(s: Station) {
    setSearch(s.address);
    setPickedId(s.id);
    setSelectedId(s.id);
    Keyboard.dismiss();
  }

  async function enableLocation() {
    const granted = await ensureForegroundPermission(true);
    await queryClient.invalidateQueries({ queryKey: ['locationPermission'] });
    if (granted) await coords.refetch();
    else Linking.openSettings();
  }

  const firstName = profile.data?.fullName.split(' ')[0];
  const locationOff = permission.data && !permission.data.granted;

  return (
    <Screen onRefresh={() => stations.refetch()}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Kicker>{firstName ? `Olá, ${firstName}` : 'Olá'}</Kicker>
          <Text style={styles.h1}>Onde carregar?</Text>
        </View>
        <Pressable style={styles.balance} accessibilityRole="button" onPress={() => router.push('/carteira')}>
          <Ionicons name="wallet" size={16} color={palette.ink} />
          <Text style={styles.balanceText}>{wallet.data ? money(wallet.data.availableCents) : '—'}</Text>
        </Pressable>
      </View>

      {active.data && (
        <Banner
          tone="info"
          icon="flash"
          title="Recarga em andamento"
          text={active.data.stationName}
          action={<Button label="Acompanhar" variant="dark" href={`/recarga/${active.data.id}`} style={styles.bannerBtn} />}
        />
      )}
      {profile.data?.status === 'blocked' && (
        <Banner tone="danger" icon="ban" title="Conta bloqueada pelo operador" text="Fale com o suporte para saber mais." />
      )}
      {locationOff && (
        <Banner
          tone="neutral"
          icon="location"
          title="Localização desligada"
          text="Ative para ver os carregadores mais próximos e a distância até eles."
          action={<Button label="Ativar localização" variant="outline" onPress={enableLocation} style={styles.bannerBtn} />}
        />
      )}

      <View style={styles.search}>
        <Ionicons name="search" size={18} color={palette.muted} />
        <TextInput
          value={search}
          onChangeText={changeSearch}
          onSubmitEditing={() => suggestions?.[0] && pick(suggestions[0].station)}
          placeholder="Buscar endereço ou estação"
          placeholderTextColor={palette.muted}
          style={styles.searchInput}
          returnKeyType="search"
          autoCorrect={false}
        />
        {search !== '' && (
          <Pressable accessibilityRole="button" accessibilityLabel="Limpar busca" hitSlop={10} onPress={() => changeSearch('')}>
            <Ionicons name="close-circle" size={18} color={palette.faint} />
          </Pressable>
        )}
        <View style={styles.segment}>
          {(['mapa', 'lista'] as const).map((v) => (
            <Pressable key={v} onPress={() => setView(v)} accessibilityLabel={v === 'mapa' ? 'Ver mapa' : 'Ver lista'} style={[styles.segBtn, view === v && styles.segActive]}>
              <Ionicons name={v === 'mapa' ? 'map' : 'list'} size={16} color={view === v ? palette.surface : palette.slate} />
            </Pressable>
          ))}
        </View>
      </View>
      {suggestions && <SearchSuggestions items={suggestions} onPick={pick} />}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        <Chip
          label={vehicle ? `${vehicle.model} · compatível` : 'Compatível'}
          icon="car-sport"
          active={has('compativel')}
          onPress={() => toggle('compativel')}
        />
        <Chip label="Livres agora" active={has('livres')} onPress={() => toggle('livres')} />
        <Chip label="Rápido (DC)" active={has('dc')} onPress={() => toggle('dc')} />
        <Chip label="Lenta (AC)" active={has('ac')} onPress={() => toggle('ac')} />
      </ScrollView>

      {stations.isPending ? (
        <LoadingState label="Buscando carregadores…" />
      ) : stations.isError ? (
        <ErrorState message={messageFor(stations.error)} onRetry={() => stations.refetch()} />
      ) : view === 'mapa' ? (
        <>
          <StationMap stations={list} selectedId={selected?.id} onSelect={setSelectedId} me={me} focusId={picked?.id} />
          {selected ? <StationCard station={selected} /> : <EmptyResult />}
        </>
      ) : list.length ? (
        <View style={{ gap: space.md }}>
          {list.map((s) => (
            <StationCard key={s.id} station={s} />
          ))}
        </View>
      ) : (
        <EmptyResult />
      )}

      <Card dark style={styles.codeCard}>
        <View style={{ flex: 1, gap: 4 }}>
          <Heading style={{ color: palette.surface }}>Já está no carregador?</Heading>
          <Muted style={{ color: '#A3A39C' }}>Escaneie o QR ou digite o código impresso nele.</Muted>
        </View>
        <IconButton icon="qr-code" label="Escanear" href="/recarregar" />
      </Card>
    </Screen>
  );
}

/** Autocomplete da busca: só endereços de estações cadastradas, com o trecho digitado em negrito. */
function SearchSuggestions({ items, onPick }: { items: Suggestion[]; onPick: (s: Station) => void }) {
  return (
    <View style={styles.suggestions} accessibilityLabel="Sugestões de endereço">
      {items.length === 0 ? (
        <Muted style={styles.noSuggestion}>Nenhum carregador com esse endereço</Muted>
      ) : (
        items.map((it, i) => {
          const distance = distanceText(it.station.distanceM);
          return (
            <Pressable
              key={it.station.id}
              accessibilityRole="button"
              accessibilityLabel={`${it.station.address}, ${it.station.name}${distance ? `, a ${distance}` : ''}`}
              onPress={() => onPick(it.station)}
              style={({ pressed }) => [styles.suggestion, i > 0 && styles.suggestionDivider, pressed && { backgroundColor: palette.paper }]}>
              <Ionicons name="location-outline" size={18} color={palette.muted} />
              <View style={{ flex: 1, gap: 2 }}>
                <Highlighted text={it.station.address} ranges={it.address} style={styles.suggestionMain} />
                <Highlighted text={[it.station.name, distance].filter(Boolean).join(' · ')} ranges={it.name} style={styles.suggestionSub} />
              </View>
            </Pressable>
          );
        })
      )}
    </View>
  );
}

function Highlighted({ text, ranges, style }: { text: string; ranges: Range[]; style: StyleProp<TextStyle> }) {
  return (
    <Text style={style} numberOfLines={1}>
      {highlightParts(text, ranges).map((p, i) => (
        <Text key={i} style={p.strong ? styles.strong : undefined}>
          {p.text}
        </Text>
      ))}
    </Text>
  );
}

function EmptyResult() {
  return <EmptyState icon="flash-off-outline" title="Nenhum carregador" text="Tente tirar algum filtro ou mudar a busca." />;
}

function StationCard({ station }: { station: Station }) {
  const maxPower = Math.max(...station.connectors.map((c) => c.powerW));
  const minKwh = Math.min(...station.connectors.map((c) => c.tariff.kwhCents));
  const free = station.availableCount;
  const distance = distanceText(station.distanceM);
  return (
    <Card>
      <View style={styles.cardHead}>
        <View style={{ flex: 1, gap: 2 }}>
          <Heading numberOfLines={1}>{station.name}</Heading>
          <Muted numberOfLines={1}>{[distance, station.address].filter(Boolean).join(' · ')}</Muted>
          {station.access === 'private' && (
            <View style={styles.condo}>
              <CondoBadge access={station.access} />
              {station.clientName ? <Muted numberOfLines={1} style={{ flex: 1 }}>{station.clientName}</Muted> : null}
            </View>
          )}
        </View>
        <View style={[styles.freeBox, free === 0 && { backgroundColor: palette.paper }]}>
          <Text style={styles.freeNum}>{free}</Text>
          <Text style={styles.freeLabel}>livre{free === 1 ? '' : 's'}</Text>
        </View>
      </View>
      <View style={styles.connRow}>
        {station.connectors.map((c) => (
          <View key={c.id} style={styles.conn}>
            <Text style={styles.connText}>
              {connectorSpeed[c.standard]} · {kw(c.powerW)}
              {c.compatible === false ? ' · incompatível' : ''}
            </Text>
            <ConnectorBadge status={c.status} />
          </View>
        ))}
      </View>
      <View style={styles.cardFoot}>
        <Muted style={{ flex: 1 }}>
          {station.connectors.length > 1 ? 'a partir de ' : ''}
          {money(minKwh)}/kWh · até {kw(maxPower)}
        </Muted>
        <Button label="Ver estação" variant="dark" href={`/estacao/${station.id}`} style={styles.smallBtn} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  condo: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 2 },
  header: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  h1: { fontFamily: fonts.display, fontSize: 26, color: palette.ink, letterSpacing: -0.5, marginTop: 2 },
  balance: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.line,
    paddingHorizontal: space.md,
    height: 38,
    borderRadius: radius.pill,
  },
  balanceText: { fontFamily: fonts.bodySemi, fontSize: 14, color: palette.ink },
  bannerBtn: { marginTop: space.sm, minHeight: 40, alignSelf: 'flex-start' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 52,
    paddingLeft: space.lg,
    paddingRight: 6,
    borderRadius: radius.md,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.line,
  },
  searchInput: { flex: 1, fontFamily: fonts.body, fontSize: 15, color: palette.ink, height: '100%' },
  suggestions: {
    marginTop: -space.sm,
    borderRadius: radius.md,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.line,
    overflow: 'hidden',
  },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  suggestionDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.line },
  suggestionMain: { fontFamily: fonts.body, fontSize: 15, color: palette.ink },
  suggestionSub: { fontFamily: fonts.body, fontSize: 13, color: palette.muted },
  strong: { fontFamily: fonts.bodySemi, color: palette.ink },
  noSuggestion: { paddingHorizontal: space.lg, paddingVertical: space.md },
  segment: { flexDirection: 'row', backgroundColor: palette.paper, borderRadius: radius.sm, padding: 3 },
  segBtn: { width: 36, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  segActive: { backgroundColor: palette.ink },
  cardHead: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  freeBox: { alignItems: 'center', backgroundColor: '#EEF9D0', borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 6 },
  freeNum: { fontFamily: fonts.display, fontSize: 18, color: palette.ink },
  freeLabel: { fontFamily: fonts.body, fontSize: 11, color: palette.slate },
  connRow: { gap: space.sm },
  conn: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  connText: { fontFamily: fonts.bodyMedium, fontSize: 14, color: palette.slate },
  cardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  // O preço ao lado quebra linha; o botão nunca encolhe nem sai do card.
  smallBtn: { minHeight: 40, paddingHorizontal: space.md, flexShrink: 0 },
  codeCard: { flexDirection: 'row', alignItems: 'center' },
});
