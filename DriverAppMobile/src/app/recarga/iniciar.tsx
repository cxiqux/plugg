import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CardBrand, CondoBadge, ConnectorBadge, connectorLabel, connectorName, connectorSpeed, PixMark, PlugIcon, vehicleCharge } from '@/components/domain';
import { Banner, Button, Card, ErrorState, Heading, LoadingState, Muted, Screen, Section, Toggle } from '@/components/ui';
import { findActiveSession, startSession, useResolvedConnector } from '@/lib/api/charging';
import { isApiError, newIdempotencyKey } from '@/lib/api/client';
import { useVehicles } from '@/lib/api/drivers';
import { messageFor } from '@/lib/api/errors';
import { qk, queryClient } from '@/lib/api/query';
import type { PayMethod, Tariff } from '@/lib/api/types';
import { useCards, useWallet } from '@/lib/api/wallet';
import { isSlowFallback, vehicleAccepts } from '@/lib/connectors';
import { duration, kw, money } from '@/lib/format';
import { saveSessionContext } from '@/lib/session-context';
import { useBrand } from '@/theme/brand-context';
import { fonts, palette, radius, space } from '@/theme/tokens';

/**
 * Confirmação antes do POST /v1/sessions (com Idempotency-Key).
 * - Carteira: exige saldo disponível >= mínimo do operador (RN-M1-03, RN-M1-29).
 * - Cartão: pré-autorização, ajustada ao valor final (RN-M1-36).
 * - % da bateria: opcional aqui; se o carregador não enviar, o acompanhamento pergunta (RN-M1-13).
 */
export default function StartCharging() {
  const { code, canal } = useLocalSearchParams<{ code?: string; canal?: string }>();
  const channel = canal === 'qr' || canal === 'code' ? canal : 'map';
  const brand = useBrand();
  const resolved = useResolvedConnector(code);
  const vehicles = useVehicles();
  const wallet = useWallet();
  const cards = useCards();

  const [vehicleChoice, setVehicleChoice] = useState<string>();
  const [pickingVehicle, setPickingVehicle] = useState(false);
  const [methodChoice, setMethodChoice] = useState<PayMethod>();
  const [askSoc, setAskSoc] = useState(false);
  const [soc, setSoc] = useState(20);
  const [starting, setStarting] = useState(false);
  // O início libera o carregador na hora: só com o motorista ao lado dele e o cabo no carro.
  const [atCharger, setAtCharger] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  // Uma chave por tentativa de início: repetir o toque não manda um segundo RemoteStart.
  const [idemKey, setIdemKey] = useState(() => newIdempotencyKey());

  if (!code) {
    return (
      <Screen edges={['bottom']}>
        <ErrorState message="Conector não informado. Escaneie o QR ou escolha pelo mapa." />
      </Screen>
    );
  }
  if (resolved.isPending || vehicles.isPending || wallet.isPending || cards.isPending) {
    return (
      <Screen edges={['bottom']}>
        <LoadingState />
      </Screen>
    );
  }
  if (resolved.isError || !resolved.data) {
    return (
      <Screen edges={['bottom']}>
        <ErrorState message={messageFor(resolved.error)} onRetry={() => resolved.refetch()} />
      </Screen>
    );
  }

  const r = resolved.data;
  const list = vehicles.data ?? [];
  const vehicle = list.find((v) => v.id === vehicleChoice) ?? list.find((v) => v.isDefault) ?? list[0];
  const w = wallet.data;
  const card = (cards.data ?? []).find((c) => c.isDefault && c.status === 'active') ?? (cards.data ?? []).find((c) => c.status === 'active');
  const walletOk = Boolean(w && w.availableCents >= w.minStartCents);
  const method: PayMethod = methodChoice ?? (walletOk || !card ? 'wallet' : 'card');

  const free = r.status === 'available' || r.status === 'preparing';
  let block: string | null = null;
  if (!vehicle) block = 'Cadastre um veículo para recarregar.';
  else if (!vehicleAccepts(vehicle.connector, r.standard))
    block = `Seu ${vehicle.model} não aceita este conector (${connectorName(r.standard)}).`;
  else if (!free || (!r.canStart && r.compatible !== false)) block = r.reason ?? 'Este conector não está disponível agora.';
  const walletClosed = w && w.status !== 'open';
  const lowBalance = method === 'wallet' && !walletOk;
  const noCard = method === 'card' && !card;
  const canStart = !block && !walletClosed && !lowBalance && !noCard && !starting && atCharger;

  async function start() {
    if (!canStart || !vehicle) return;
    setStarting(true);
    setError(null);
    setActiveId(null);
    try {
      const res = await startSession(
        {
          connectorId: r.connectorId,
          vehicleId: vehicle.id,
          method,
          ...(method === 'card' && card ? { cardId: card.id } : {}),
          channel,
          ...(askSoc ? { socStartPct: soc } : {}),
        },
        idemKey,
      );
      await saveSessionContext(res.sessionId, {
        stationId: r.stationId,
        stationName: r.stationName,
        code: r.code,
        standard: r.standard,
        current: r.current,
        powerW: r.powerW,
        tariff: r.tariff,
      });
      queryClient.invalidateQueries({ queryKey: qk.sessions });
      router.replace(`/recarga/${res.sessionId}`);
    } catch (err) {
      if (isApiError(err, 'active_session_exists')) {
        const active = await findActiveSession().catch(() => null);
        setActiveId(active?.id ?? null);
      }
      // Corpo diferente com a mesma chave: gera outra para a próxima tentativa.
      if (isApiError(err, 'idempotency_conflict')) setIdemKey(newIdempotencyKey());
      setError(messageFor(err));
      resolved.refetch();
    } finally {
      setStarting(false);
    }
  }

  return (
    <Screen edges={['bottom']}>
      <Card style={styles.connector}>
        <PlugIcon current={r.current} />
        <View style={{ flex: 1, gap: 2 }}>
          <Heading>
            {r.code} · {connectorSpeed[r.standard]}
          </Heading>
          <Muted>
            {connectorLabel[r.standard]} · {r.stationName} · até {kw(r.powerW)}
          </Muted>
          {r.access === 'private' && (
            <View style={styles.condo}>
              <CondoBadge access={r.access} />
              {r.clientName ? <Muted numberOfLines={1} style={{ flex: 1 }}>{r.clientName}</Muted> : null}
            </View>
          )}
        </View>
        <ConnectorBadge status={r.status} />
      </Card>
      {block && <Banner tone="warning" icon="alert-circle" title="Não dá para iniciar aqui" text={block} />}
      {!block && vehicle && isSlowFallback(vehicle.connector, r.standard) && (
        <Banner
          tone="info"
          icon="speedometer-outline"
          title="Este conector é de carga lenta"
          text={`Seu carro aceita carga rápida, mas neste conector (${connectorLabel[r.standard]}) a recarga é mais lenta.`}
        />
      )}
      {error && (
        <Banner
          tone="danger"
          icon="alert-circle"
          title="A recarga não começou"
          text={error}
          action={activeId ? <Button label="Ver recarga em andamento" variant="dark" href={`/recarga/${activeId}`} style={styles.bannerBtn} /> : undefined}
        />
      )}

      <Section title="Veículo">
        {vehicle ? (
          <Card style={{ gap: space.sm }}>
            <View style={styles.inline}>
              <Ionicons name="car-sport" size={22} color={palette.ink} />
              <View style={{ flex: 1 }}>
                <Text style={styles.strong}>{vehicle.nickname || `${vehicle.brand} ${vehicle.model} ${vehicle.year}`}</Text>
                <Muted>
                  {vehicle.version} · {vehicleCharge[vehicle.connector]}
                  {vehicle.batteryKwh != null ? ` · ${vehicle.batteryKwh.toLocaleString('pt-BR')} kWh` : ''}
                </Muted>
              </View>
              {list.length > 1 && <Button label={pickingVehicle ? 'Fechar' : 'Trocar'} variant="ghost" onPress={() => setPickingVehicle(!pickingVehicle)} style={styles.link} />}
            </View>
            {pickingVehicle &&
              list
                .filter((v) => v.id !== vehicle.id)
                .map((v) => (
                  <Pressable
                    key={v.id}
                    accessibilityRole="button"
                    onPress={() => {
                      setVehicleChoice(v.id);
                      setPickingVehicle(false);
                    }}
                    style={styles.vehicleOption}>
                    <Text style={styles.strong}>{v.nickname || `${v.brand} ${v.model} ${v.year}`}</Text>
                    <Muted>{vehicleCharge[v.connector]}</Muted>
                  </Pressable>
                ))}
          </Card>
        ) : (
          <Button label="Cadastrar veículo" icon="add" variant="dark" href="/conta/veiculo-novo" />
        )}
      </Section>

      <Section title="Bateria agora">
        <Card style={{ gap: space.md }}>
          <View style={styles.inline}>
            <Muted style={{ flex: 1 }}>Informar a % do painel agora (se o carregador não enviar, perguntamos depois).</Muted>
            <Toggle value={askSoc} onChange={setAskSoc} />
          </View>
          {askSoc && (
            <View style={styles.socRow}>
              <Pressable style={styles.socBtn} onPress={() => setSoc(Math.max(0, soc - 5))} accessibilityLabel="Diminuir">
                <Ionicons name="remove" size={22} color={palette.ink} />
              </Pressable>
              <Text style={styles.soc}>{soc}%</Text>
              <Pressable style={styles.socBtn} onPress={() => setSoc(Math.min(100, soc + 5))} accessibilityLabel="Aumentar">
                <Ionicons name="add" size={22} color={palette.ink} />
              </Pressable>
            </View>
          )}
          <View style={styles.inline}>
            <Ionicons name="information-circle-outline" size={16} color={palette.muted} />
            <Muted style={{ flex: 1 }}>
              Se o carregador informar a bateria do carro, usamos o valor dele no acompanhamento e no recibo, no lugar do que você digitar.
            </Muted>
          </View>
        </Card>
      </Section>

      <Section title="Pagamento">
        <View style={{ gap: space.sm }}>
          <PayOption
            selected={method === 'wallet'}
            onPress={() => setMethodChoice('wallet')}
            icon={<PixMark size={22} />}
            title="Carteira Pix"
            subtitle={w ? `Saldo ${money(w.availableCents)} · mínimo ${money(w.minStartCents)}` : 'Saldo indisponível'}
            accent={brand.primaryColor}
          />
          {card ? (
            <PayOption
              selected={method === 'card'}
              onPress={() => setMethodChoice('card')}
              icon={<CardBrand brand={card.brand} />}
              title={`Cartão •••• ${card.last4}`}
              subtitle="Pré-autorização no cartão, ajustada ao valor final"
              accent={brand.primaryColor}
            />
          ) : (
            <Muted>Sem cartão salvo. Você pode pagar com o saldo da carteira.</Muted>
          )}
        </View>
      </Section>

      {walletClosed && (
        <Banner tone="warning" icon="hourglass" title="Carteira ainda não liberada" text={w?.closedReason ?? 'A recarga fica disponível quando o CPF for validado.'} />
      )}
      {!walletClosed && lowBalance && w && (
        <Banner
          tone="warning"
          icon="wallet"
          title="Saldo abaixo do mínimo"
          text={`Adicione pelo menos ${money(w.minStartCents - w.availableCents)} para começar.`}
          action={<Button label="Adicionar com Pix" variant="dark" href="/carteira/pix" style={styles.bannerBtn} />}
        />
      )}

      <PriceNote tariff={r.tariff} />
      {!block && (
        <Banner
          tone="danger"
          icon="location"
          title="Atenção: você está ao lado do carregador?"
          text={`Ao tocar em Iniciar recarga, o carregador ${r.code} é liberado na hora e a cobrança começa. Só inicie se estiver junto dele, com o cabo já conectado ao carro.`}
          action={
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: atCharger }}
              onPress={() => setAtCharger(!atCharger)}
              style={styles.confirm}>
              <Ionicons name={atCharger ? 'checkbox' : 'square-outline'} size={24} color={palette.ink} />
              <Text style={[styles.strong, { flex: 1 }]}>Estou ao lado do carregador {r.code} e o cabo está conectado</Text>
            </Pressable>
          }
        />
      )}
      <Button label={starting ? 'Iniciando…' : 'Iniciar recarga'} icon="flash" disabled={!canStart} onPress={start} />
    </Screen>
  );
}

function PriceNote({ tariff: t }: { tariff: Tariff }) {
  const extras = [t.sessionCents > 0 ? `taxa de ${money(t.sessionCents)} por sessão` : null, t.minuteCents > 0 ? `${money(t.minuteCents)} por minuto` : null].filter(Boolean);
  return (
    <Card style={{ gap: space.sm, backgroundColor: palette.paper }}>
      <Text style={styles.strong}>Preço deste conector</Text>
      <Muted>
        {money(t.kwhCents)}/kWh{extras.length ? `, mais ${extras.join(' e ')}` : ''}. Depois que a carga terminar, você tem{' '}
        {duration(t.idleGraceSec)} para liberar a vaga; depois disso, {money(t.idleCents)}/min
        {t.idleCapCents > 0 ? ` até ${money(t.idleCapCents)}` : ''}. Avisamos antes.
      </Muted>
    </Card>
  );
}

function PayOption({
  selected,
  onPress,
  icon,
  title,
  subtitle,
  accent,
}: {
  selected: boolean;
  onPress: () => void;
  icon: ReactNode;
  title: string;
  subtitle: string;
  accent: string;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.pay, selected && { borderColor: palette.ink, borderWidth: 2 }]}>
      {icon}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.strong}>{title}</Text>
        <Muted>{subtitle}</Muted>
      </View>
      <View style={[styles.radio, selected && { borderColor: palette.ink }]}>
        {selected && <View style={[styles.radioDot, { backgroundColor: palette.ink, borderColor: accent }]} />}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  condo: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 2 },
  connector: { flexDirection: 'row', alignItems: 'center' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  strong: { fontFamily: fonts.bodySemi, fontSize: 15, color: palette.ink },
  link: { minHeight: 36, paddingHorizontal: space.sm },
  bannerBtn: { marginTop: space.sm, minHeight: 40, alignSelf: 'flex-start' },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm, minHeight: 44 },
  vehicleOption: { paddingVertical: space.sm, paddingHorizontal: space.xs, borderTopWidth: 1, borderTopColor: palette.line, gap: 2 },
  socRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  socBtn: {
    width: 52,
    height: 52,
    borderRadius: radius.pill,
    backgroundColor: palette.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  soc: { fontFamily: fonts.display, fontSize: 44, color: palette.ink, letterSpacing: -1 },
  pay: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.line,
  },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: palette.faint, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
});
