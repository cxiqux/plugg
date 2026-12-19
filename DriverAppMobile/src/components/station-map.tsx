import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import type { Station } from '@/lib/api/types';
import type { Coords } from '@/lib/location';
import { useBrand } from '@/theme/brand-context';
import { fonts, palette, radius, space } from '@/theme/tokens';

type Region = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

// Centro de São Paulo, só enquanto não há estações nem localização.
const FALLBACK: Region = { latitude: -23.5505, longitude: -46.6333, latitudeDelta: 0.12, longitudeDelta: 0.12 };

/** Região que mostra o motorista (se houver) e as estações. */
function regionFor(stations: Station[], me?: Coords | null): Region {
  const points = [...stations.map((s) => s.location), ...(me ? [me] : [])];
  if (!points.length) return FALLBACK;
  if (me && stations.length === 0) return { latitude: me.lat, longitude: me.lng, latitudeDelta: 0.05, longitudeDelta: 0.05 };
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max(0.01, (maxLat - minLat) * 1.4),
    longitudeDelta: Math.max(0.01, (maxLng - minLng) * 1.4),
  };
}

/** Mapa (react-native-maps) com as estações; o número no pino é a quantidade de conectores livres. */
export function StationMap({
  stations,
  selectedId,
  onSelect,
  height = 340,
  me,
  focusId,
}: {
  stations: Station[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  height?: number;
  /** Posição do motorista: mostra o ponto azul e o botão de centralizar. */
  me?: Coords | null;
  /** Estação escolhida na busca: o mapa aproxima nela quando muda. */
  focusId?: string;
}) {
  const brand = useBrand();
  const mapRef = useRef<MapView>(null);
  const initial = useMemo(() => regionFor(stations, me), [stations, me]);

  // Quando a posição ou a lista chega depois do mapa, reenquadra.
  const framedFor = useRef<string>('');
  useEffect(() => {
    const signature = `${stations.length}:${me ? 'me' : ''}`;
    if (framedFor.current === signature) return;
    framedFor.current = signature;
    mapRef.current?.animateToRegion(regionFor(stations, me), 400);
  }, [stations, me]);

  // Depois do reenquadramento acima, para valer quando os dois rodam juntos.
  // Só quando a estação escolhida muda: as atualizações da lista não tiram o mapa de onde a pessoa deixou.
  const focusedOn = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (focusedOn.current === focusId) return;
    const target = stations.find((s) => s.id === focusId);
    if (focusId && !target) return;
    focusedOn.current = focusId;
    if (target) {
      mapRef.current?.animateToRegion({ latitude: target.location.lat, longitude: target.location.lng, latitudeDelta: 0.01, longitudeDelta: 0.01 }, 400);
    }
  }, [focusId, stations]);

  const recenter = () => {
    if (me) mapRef.current?.animateToRegion({ latitude: me.lat, longitude: me.lng, latitudeDelta: 0.03, longitudeDelta: 0.03 }, 400);
  };

  return (
    <View style={[styles.wrap, { height }]}>
      <MapView ref={mapRef} style={StyleSheet.absoluteFill} initialRegion={initial} showsUserLocation={Boolean(me)} showsMyLocationButton={false} toolbarEnabled={false}>
        {stations.map((s) => (
          <StationPin key={s.id} station={s} selected={s.id === selectedId} accent={brand.primaryColor} onSelect={onSelect} />
        ))}
      </MapView>
      {me && (
        <Pressable accessibilityRole="button" accessibilityLabel="Minha localização" onPress={recenter} style={styles.locate}>
          <Ionicons name="locate" size={20} color={palette.ink} />
        </Pressable>
      )}
    </View>
  );
}

/** Tempo para o Android desenhar o conteúdo do pino antes de congelar a imagem do marcador. */
const PIN_SETTLE_MS = 500;

/**
 * No Android o marcador customizado vira uma imagem. Com tracksViewChanges desligado desde o
 * início, a imagem é capturada antes do ícone e do número aparecerem (pino em branco). Por isso o
 * acompanhamento fica ligado enquanto o conteúdo muda e é desligado logo depois, sem remontar o
 * marcador; com muitos pinos, acompanhar o tempo todo pesa.
 */
function StationPin({
  station: s,
  selected,
  accent,
  onSelect,
}: {
  station: Station;
  selected: boolean;
  accent: string;
  onSelect?: (id: string) => void;
}) {
  const free = s.availableCount;
  const bg = free > 0 ? palette.ink : '#7A7A74';
  const fill = selected ? accent : bg;
  // Acompanha enquanto o conteúdo atual ainda não foi "assentado" na imagem do marcador.
  const content = `${selected ? 1 : 0}:${free}:${fill}:${accent}:${s.access ?? ''}`;
  const [settled, setSettled] = useState<string | null>(null);
  const tracking = settled !== content;

  useEffect(() => {
    const t = setTimeout(() => setSettled(content), PIN_SETTLE_MS);
    return () => clearTimeout(t);
  }, [content]);

  return (
    <Marker
      coordinate={{ latitude: s.location.lat, longitude: s.location.lng }}
      onPress={() => onSelect?.(s.id)}
      tracksViewChanges={tracking}
      accessibilityLabel={`${s.name}${s.access === 'private' ? ', condomínio' : ''}, ${free} livres`}>
      <View style={styles.pinWrap}>
        <View style={[styles.pin, { backgroundColor: fill }, selected && styles.pinSelected]}>
          <Ionicons name={s.access === 'private' ? 'business' : 'flash'} size={13} color={selected ? palette.ink : accent} />
          <Text style={[styles.pinLabel, { color: selected ? palette.ink : palette.surface }]}>{free}</Text>
        </View>
        <View style={[styles.pinTail, { borderTopColor: fill }]} />
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', borderRadius: radius.xl, overflow: 'hidden', backgroundColor: '#E9EAE3' },
  pinWrap: { alignItems: 'center' },
  pin: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 9, height: 30, borderRadius: radius.pill },
  pinSelected: { borderWidth: 2, borderColor: palette.ink },
  pinLabel: { fontFamily: fonts.bodySemi, fontSize: 13 },
  pinTail: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 7,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },
  locate: {
    position: 'absolute',
    right: space.md,
    bottom: space.md,
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.line,
  },
});
