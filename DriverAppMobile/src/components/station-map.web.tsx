import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Station } from '@/lib/api/types';
import type { Coords } from '@/lib/location';
import { useBrand } from '@/theme/brand-context';
import { fonts, palette, radius, space } from '@/theme/tokens';

/**
 * Versão web de StationMap. O react-native-maps só tem implementação nativa (iOS/Android),
 * então no navegador o Metro escolhe este arquivo (.web.tsx): um mapa esquemático, com os
 * pinos nas posições relativas (lat/lng), sem mapa de fundo. Mesmas props da versão nativa.
 */

const PAD = 0.12; // margem em volta dos pontos (fração da área)

type Point = { lat: number; lng: number };

/** Posição de cada ponto em % da área, com norte para cima. */
function project(points: Point[]) {
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const spanLat = Math.max(maxLat - minLat, 1e-4);
  const spanLng = Math.max(maxLng - minLng, 1e-4);
  return (p: Point) => ({
    left: `${(PAD + (1 - 2 * PAD) * ((p.lng - minLng) / spanLng)) * 100}%` as const,
    top: `${(PAD + (1 - 2 * PAD) * ((maxLat - p.lat) / spanLat)) * 100}%` as const,
  });
}

export function StationMap({
  stations,
  selectedId,
  onSelect,
  height = 340,
  me,
}: {
  stations: Station[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  height?: number;
  me?: Coords | null;
  /** Só na versão nativa (aproxima o mapa). Aqui o pino escolhido já aparece pelo selectedId. */
  focusId?: string;
}) {
  const brand = useBrand();
  const pos = useMemo(() => {
    const points: Point[] = [...stations.map((s) => s.location), ...(me ? [me] : [])];
    return points.length ? project(points) : null;
  }, [stations, me]);

  const selected = stations.find((s) => s.id === selectedId);
  const openExternal = () => {
    const target = selected?.location ?? me ?? stations[0]?.location;
    if (target) void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${target.lat},${target.lng}`);
  };

  return (
    <View style={[styles.wrap, { height }]}>
      <View style={styles.grid} pointerEvents="none" />
      {pos &&
        stations.map((s) => {
          const free = s.availableCount;
          const isSel = s.id === selectedId;
          const bg = free > 0 ? palette.ink : '#7A7A74';
          const p = pos(s.location);
          return (
            <Pressable
              key={s.id}
              accessibilityRole="button"
              accessibilityLabel={`${s.name}${s.access === 'private' ? ', condomínio' : ''}, ${free} livres`}
              onPress={() => onSelect?.(s.id)}
              style={[styles.pinWrap, { left: p.left, top: p.top }, isSel && { zIndex: 2 }]}>
              <View style={[styles.pin, { backgroundColor: isSel ? brand.primaryColor : bg }, isSel && styles.pinSelected]}>
                <Ionicons name={s.access === 'private' ? 'business' : 'flash'} size={13} color={isSel ? palette.ink : brand.primaryColor} />
                <Text style={[styles.pinLabel, { color: isSel ? palette.ink : palette.surface }]}>{free}</Text>
              </View>
              <View style={[styles.pinTail, { borderTopColor: isSel ? brand.primaryColor : bg }]} />
            </Pressable>
          );
        })}
      {pos && me && <View style={[styles.me, { left: pos(me).left, top: pos(me).top }]} accessibilityLabel="Você está aqui" />}
      {!stations.length && !me && (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Nenhuma estação para mostrar</Text>
        </View>
      )}
      {(stations.length > 0 || me) && (
        <Pressable accessibilityRole="link" accessibilityLabel="Abrir no Google Maps" onPress={openExternal} style={styles.external}>
          <Ionicons name="open-outline" size={16} color={palette.ink} />
          <Text style={styles.externalText}>Google Maps</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', borderRadius: radius.xl, overflow: 'hidden', backgroundColor: '#E9EAE3' },
  grid: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    // Quadriculado leve para dar noção de área (só web).
    backgroundImage:
      'linear-gradient(rgba(0,0,0,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(0,0,0,0.05) 1px, transparent 1px)',
    backgroundSize: '32px 32px',
  } as object,
  // Ancorado pela ponta do pino: desloca metade da largura e a altura toda.
  pinWrap: { position: 'absolute', alignItems: 'center', transform: [{ translateX: '-50%' }, { translateY: '-100%' }] } as object,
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
  me: {
    position: 'absolute',
    width: 16,
    height: 16,
    marginLeft: -8,
    marginTop: -8,
    borderRadius: 8,
    backgroundColor: '#2F7BF6',
    borderWidth: 3,
    borderColor: palette.surface,
  },
  empty: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontFamily: fonts.body, fontSize: 14, color: palette.slate },
  external: {
    position: 'absolute',
    right: space.md,
    bottom: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.line,
  },
  externalText: { fontFamily: fonts.bodyMedium, fontSize: 13, color: palette.ink },
});
