/** Peças do domínio: marca, estações (barra de agora, linha e cartão), status de conector e alerta, gráfico do dia. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Line, Path, Stop } from 'react-native-svg';

import type { AlertSeverity, ConnectorBuckets, LiveConnector, StationAccess, StationOverview } from '@/lib/api/types';
import { duration, kw, kwh, money, relative } from '@/lib/format';
import { alertSeverityLabel, condoLabel, standardLabel } from '@/lib/labels';
import { fonts, palette, radius, space } from '@/theme/tokens';

import { Pill, type PillKind } from './ui';

/** Marca: quadrado lima com as duas barras (mesmo ícone do app). */
export function Mark({ size = 32 }: { size?: number }) {
  const bar = { width: size * 0.16, height: size * 0.44, borderRadius: size * 0.08, backgroundColor: palette.ink };
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.25, backgroundColor: palette.lime, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: size * 0.14 }}>
      <View style={bar} />
      <View style={bar} />
    </View>
  );
}

/** Cores dos buckets, as mesmas das pílulas: carregando = papel, livre = lima, fora = falha. */
const bucketColor = { charging: palette.paper, available: palette.lime, down: palette.danger } as const;

/** Barra empilhada de agora: carregando, livres e fora, proporcionais ao total de conectores. */
export function NowBar({ connectors, height = 10 }: { connectors: ConnectorBuckets; height?: number }) {
  const parts = (['charging', 'available', 'down'] as const).filter((k) => connectors[k] > 0);
  return (
    <View
      accessible
      accessibilityLabel={`${connectors.charging} carregando, ${connectors.available} livres, ${connectors.down} fora`}
      style={[styles.bar, { height, borderRadius: height / 2 }]}>
      {parts.map((k) => (
        <View key={k} style={{ flex: connectors[k], backgroundColor: bucketColor[k] }} />
      ))}
    </View>
  );
}

/** Legenda da barra: "4 carregando · 2 livres · 1 fora", com o ponto de cada cor. */
export function NowLegend({ connectors }: { connectors: ConnectorBuckets }) {
  const items = [
    { key: 'charging', label: `${connectors.charging} carregando` },
    { key: 'available', label: `${connectors.available} ${connectors.available === 1 ? 'livre' : 'livres'}` },
    { key: 'down', label: `${connectors.down} fora` },
  ] as const;
  return (
    <View style={styles.legend}>
      {items.map((i) => (
        <View key={i.key} style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: bucketColor[i.key] }]} />
          <Text style={styles.legendText}>{i.label}</Text>
        </View>
      ))}
    </View>
  );
}

const onlinePill: Record<StationOverview['online'], { label: string; kind: PillKind }> = {
  all: { label: 'No ar', kind: 'ok' },
  partial: { label: 'Parcial', kind: 'wait' },
  none: { label: 'Fora do ar', kind: 'bad' },
};

const onlineDot: Record<StationOverview['online'], string> = { all: palette.lime, partial: palette.warning, none: palette.danger };

/** O que pede atenção primeiro (crítico, fora do ar, parcial, alertas), depois quem fatura mais. */
export function stationRank(a: StationOverview, b: StationOverview) {
  const weight = (s: StationOverview) =>
    (s.criticalUnowned > 0 ? 8 : 0) + (s.online === 'none' ? 4 : s.online === 'partial' ? 2 : 0) + (s.openAlerts > 0 ? 1 : 0);
  return weight(b) - weight(a) || b.day.amountCents - a.day.amountCents || a.name.localeCompare(b.name);
}

const stationHref = (id: string) => ({ pathname: '/estacoes/[id]', params: { id } }) as const;

/** Selo da estação de condomínio (privada); nada na estação pública. */
export function CondoTag({ station }: { station: StationAccess }) {
  if (station.access !== 'private') return null;
  return (
    <View style={styles.condoTag}>
      <Ionicons name="lock-closed" size={11} color={palette.info} />
      <Text style={styles.condoTagText} numberOfLines={1}>
        {condoLabel(station.clientName)}
      </Text>
    </View>
  );
}

/** Linha compacta da tela inicial: ponto de presença, nome, faturamento de hoje e os três números. */
export function StationRow({ station }: { station: StationOverview }) {
  const c = station.connectors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${station.name}, ${onlinePill[station.online].label}, ${money(station.day.amountCents)} hoje. Ver estação`}
      onPress={() => router.navigate(stationHref(station.id))}
      style={({ pressed }) => [styles.stationRow, pressed && { backgroundColor: palette.ink3 }]}>
      <View style={[styles.presence, { backgroundColor: onlineDot[station.online] }]} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.stationName} numberOfLines={1}>
          {station.name}
        </Text>
        <Text style={styles.stationMeta} numberOfLines={1}>
          {`${c.charging} carregando · ${c.available} livres · ${c.down} fora`}
          {station.openAlerts ? ` · ${station.openAlerts} ${station.openAlerts === 1 ? 'alerta' : 'alertas'}` : ''}
        </Text>
        <CondoTag station={station} />
      </View>
      <Text style={styles.stationAmount}>{money(station.day.amountCents)}</Text>
      <Ionicons name="chevron-forward" size={18} color={palette.faint} />
    </Pressable>
  );
}

/** Cartão da aba Estações: nome, presença, endereço, dia e a barra de agora. */
export function StationCard({ station }: { station: StationOverview }) {
  const pill = onlinePill[station.online];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${station.name}, ${pill.label}. Ver estação`}
      onPress={() => router.push(stationHref(station.id))}
      style={({ pressed }) => [styles.stationCard, pressed && { backgroundColor: palette.ink3 }]}>
      <View style={styles.cardHead}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.cardName} numberOfLines={1}>
            {station.name}
          </Text>
          <Text style={styles.stationMeta} numberOfLines={1}>
            {station.address}
          </Text>
          <CondoTag station={station} />
        </View>
        <Pill label={pill.label} kind={pill.kind} />
      </View>
      <Text style={styles.cardDay}>
        <Text style={styles.cardAmount}>{money(station.day.amountCents)}</Text>
        {` hoje · ${station.day.sessions} ${station.day.sessions === 1 ? 'sessão' : 'sessões'} · ${kwh(station.day.energyWh)}`}
      </Text>
      <NowBar connectors={station.connectors} height={8} />
      <View style={styles.cardFoot}>
        <NowLegend connectors={station.connectors} />
        {station.openAlerts ? (
          <View style={styles.alertTag}>
            <Ionicons name="notifications" size={12} color={station.criticalUnowned ? palette.danger : palette.warning} />
            <Text style={[styles.alertTagText, { color: station.criticalUnowned ? palette.danger : palette.warning }]}>{station.openAlerts}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Pílula do conector no protótipo: Livre, Carga, Parado, Offline, Falha… */
export function connectorPill(c: LiveConnector): { label: string; kind: PillKind } {
  if (c.charger && !c.charger.online) return { label: 'Offline', kind: 'bad' };
  switch (c.status) {
    case 'available':
      return { label: 'Livre', kind: 'ok' };
    case 'faulted':
      return { label: 'Falha', kind: 'alert' };
    case 'unavailable':
      return { label: 'Indisponível', kind: 'bad' };
    case 'reserved':
      return { label: 'Reserva', kind: 'idle' };
    case 'preparing':
      return { label: 'Conectado', kind: 'wait' };
    case 'finishing':
      return { label: 'Finalizando', kind: 'wait' };
    case 'suspended_ev':
    case 'suspended_evse':
      return { label: 'Parado', kind: 'wait' };
    case 'charging':
      return c.session?.chargingEndedAt ? { label: 'Parado', kind: 'wait' } : { label: 'Carga', kind: 'wait' };
  }
}

export function ConnectorPill({ connector }: { connector: LiveConnector }) {
  const p = connectorPill(connector);
  return <Pill label={p.label} kind={p.kind} />;
}

/** "CCS2-A · 150 kW" do protótipo: código, padrão e potência. */
export const connectorTitle = (c: LiveConnector) => `${c.publicCode} · ${standardLabel[c.standard]} · ${kw(c.powerW)}`;

/** Linha de baixo do conector: o que está acontecendo agora. */
export function connectorLine(c: LiveConnector, now: number): string {
  if (c.charger && !c.charger.online) return `Carregador ${c.charger.ocppId} sem heartbeat ${relative(c.charger.offlineSince ?? c.charger.lastSeenAt, now)}`;
  const s = c.session;
  if (s) {
    if (s.state === 'stopping') return `Encerrando a sessão · ${s.nickname}`;
    if (s.chargingEndedAt) {
      const idle = duration(s.idleDurationSec);
      return `${kwh(s.energyWh)} · carga terminou, parado há ${idle} · ${s.idleCents > 0 ? 'cobrando ociosidade' : 'na tolerância'}`;
    }
    const battery = s.socStartPct !== null && s.socNowPct !== null ? `${s.socStartPct}% → ${s.socNowPct}%` : kw(s.powerW);
    return `${kwh(s.energyWh)} · ${battery} · ${s.nickname}`;
  }
  const since = relative(c.statusUpdatedAt, now);
  switch (c.status) {
    case 'available':
      return `Livre ${since}`;
    case 'faulted':
      return `Em falha ${since}`;
    case 'unavailable':
      return `Fora do mapa do motorista ${since}`;
    case 'preparing':
      return `Cabo conectado ${since}, aguardando início`;
    default:
      return `Sem sessão · ${since}`;
  }
}

const severityKind: Record<AlertSeverity, PillKind> = { critical: 'alert', high: 'wait', info: 'idle' };

export function SeverityPill({ severity }: { severity: AlertSeverity }) {
  return <Pill label={alertSeverityLabel[severity]} kind={severityKind[severity]} />;
}

/** Gráfico de área por hora (lima, como o protótipo). */
export function AreaChart({ values, startHour, height = 120 }: { values: number[]; startHour: number; height?: number }) {
  const [width, setWidth] = useState(0);
  const max = Math.max(1, ...values);
  const pad = 4;
  const w = Math.max(0, width);
  const h = height - 22;
  const n = values.length;
  const x = (i: number) => (n <= 1 ? w / 2 : pad + (i * (w - 2 * pad)) / (n - 1));
  const y = (v: number) => pad + (h - 2 * pad) * (1 - v / max);
  const line = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = n ? `${line} L${x(n - 1).toFixed(1)},${h} L${x(0).toFixed(1)},${h} Z` : '';
  const ticks = n > 1 ? [0, Math.floor((n - 1) / 2), n - 1] : [0];
  return (
    <View style={{ height }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {w > 0 && n > 0 ? (
        <>
          <Svg width={w} height={h}>
            <Defs>
              <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={palette.lime} stopOpacity={0.35} />
                <Stop offset="1" stopColor={palette.lime} stopOpacity={0.02} />
              </LinearGradient>
            </Defs>
            <Line x1={0} y1={h - 0.5} x2={w} y2={h - 0.5} stroke={palette.line} strokeWidth={1} />
            <Path d={area} fill="url(#fill)" />
            <Path d={line} stroke={palette.lime} strokeWidth={2} fill="none" strokeLinejoin="round" />
          </Svg>
          <View style={{ height: 22 }}>
            {ticks.map((i) => (
              <Text key={i} style={[styles.tick, { left: Math.min(Math.max(0, x(i) - 14), w - 28) }]}>
                {`${startHour + i}h`}
              </Text>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', overflow: 'hidden', gap: 2, backgroundColor: palette.ink3 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: 4, flex: 1 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontFamily: fonts.body, fontSize: 13, color: palette.paper2 },
  stationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.ink2,
  },
  presence: { width: 10, height: 10, borderRadius: 5 },
  stationName: { fontFamily: fonts.displaySemi, fontSize: 15, color: palette.paper },
  stationMeta: { fontFamily: fonts.body, fontSize: 12, color: palette.mist },
  condoTag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginTop: 2,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: palette.infoBg,
  },
  condoTagText: { flexShrink: 1, fontFamily: fonts.bodyMedium, fontSize: 12, color: palette.info },
  stationAmount: { fontFamily: fonts.bodyBold, fontSize: 14, color: palette.paper },
  stationCard: {
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.ink2,
  },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  cardName: { fontFamily: fonts.display, fontSize: 18, color: palette.paper },
  cardDay: { fontFamily: fonts.body, fontSize: 13, color: palette.mist },
  cardAmount: { fontFamily: fonts.bodyBold, fontSize: 15, color: palette.paper },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  alertTag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: palette.ink3 },
  alertTagText: { fontFamily: fonts.bodyBold, fontSize: 12 },
  tick: { position: 'absolute', top: 4, width: 28, textAlign: 'center', fontFamily: fonts.body, fontSize: 11, color: palette.mist },
});
