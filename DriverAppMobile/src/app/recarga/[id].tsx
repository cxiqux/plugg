import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { connectorSpeed } from '@/components/domain';
import { Banner, Button, Card, Meter, Screen, Stat } from '@/components/ui';
import { setSocStart, stopSession, useLiveSession } from '@/lib/api/charging';
import { messageFor } from '@/lib/api/errors';
import { qk, queryClient } from '@/lib/api/query';
import type { LiveSession, Tariff } from '@/lib/api/types';
import { useWallet } from '@/lib/api/wallet';
import { clock, kw, kwh, money } from '@/lib/format';
import { useSessionContext } from '@/lib/session-context';
import { useBrand } from '@/theme/brand-context';
import { fonts, palette, radius, space } from '@/theme/tokens';

/** Mesma fórmula da API (src/domain/pricing.ts): minutos cheios depois da carência, com teto. */
function idleEstimate(t: Tariff, idleSec: number) {
  const minutes = Math.ceil(Math.max(0, idleSec - t.idleGraceSec) / 60);
  const cents = minutes * t.idleCents;
  return t.idleCapCents > 0 ? Math.min(cents, t.idleCapCents) : cents;
}

const backToMap = () => router.dismissTo('/mapa');

/**
 * Acompanhamento: GET /v1/sessions/{id} no ritmo de pollAfterSec (3 s).
 * Encerrar = POST /v1/sessions/{id}/stop. Depois do fim da carga começa a contar a ociosidade.
 */
export default function LiveSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const brand = useBrand();
  const live = useLiveSession(id);
  const ctx = useSessionContext(id);
  const s = live.data;
  const charging = s?.state === 'charging';
  const wallet = useWallet({ refetchInterval: charging && s?.payMethod === 'wallet' ? 10_000 : false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Terminou: saldo, extrato e histórico mudaram.
  const finished = s?.state === 'completed' || s?.state === 'failed';
  useEffect(() => {
    if (!finished) return;
    for (const key of [qk.wallet, qk.statement, qk.sessions]) queryClient.invalidateQueries({ queryKey: key });
  }, [finished]);

  async function stop() {
    setBusy(true);
    setError(null);
    try {
      await stopSession(id);
      await live.refetch();
    } catch (err) {
      setError(messageFor(err));
      live.refetch();
    } finally {
      setBusy(false);
    }
  }

  if (live.isPending) {
    return (
      <Screen dark edges={['top', 'bottom']} contentStyle={styles.centered}>
        <StatusBar style="light" />
        <ActivityIndicator color={palette.surface} />
      </Screen>
    );
  }
  if (live.isError || !s) {
    return (
      <Screen dark edges={['top', 'bottom']}>
        <StatusBar style="light" />
        <Banner tone="danger" icon="alert-circle" title="Não foi possível acompanhar esta recarga" text={messageFor(live.error)} />
        <Button label="Tentar de novo" onPress={() => live.refetch()} />
        <Button label="Voltar ao mapa" variant="ghostLight" onPress={backToMap} />
      </Screen>
    );
  }

  const c = ctx.data;
  const chargeDone = charging && s.powerW === 0 && s.idleSec > 0;
  // O carregador aceitou o "Encerrar": a energia parou e a transação só fecha ao desplugar o cabo.
  const stoppedAwaitingUnplug = s.state === 'stopping' && s.chargingEndedAt != null;
  // Cancelada pelo próprio motorista antes de o carregador liberar: não é falha.
  const cancelled = s.state === 'failed' && s.stopReason === 'user' && s.energyWh === 0;
  const title =
    s.state === 'authorizing'
      ? 'Liberando o carregador…'
      : stoppedAwaitingUnplug
        ? 'Recarga encerrada'
        : s.state === 'stopping'
          ? 'Encerrando…'
        : s.state === 'completed'
          ? 'Recarga concluída'
          : cancelled
            ? 'Recarga cancelada'
            : s.state === 'failed'
              ? 'Recarga não concluída'
            : chargeDone
              ? 'Carga concluída'
              : 'Carregando';
  const pill = charging && s.powerW > 0 ? kw(s.powerW) : s.state === 'authorizing' ? 'aguardando' : 'parado';
  const pct = s.socNowPct ?? null;

  return (
    <Screen dark edges={['top', 'bottom']}>
      <StatusBar style="light" />
      <View style={styles.top}>
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker} numberOfLines={1}>
            {c ? [c.stationName, c.code ?? connectorSpeed[c.standard]].join(' · ') : ' '}
          </Text>
          <Text style={styles.title}>{title}</Text>
        </View>
        <View style={[styles.live, { backgroundColor: charging && s.powerW > 0 ? brand.primaryColor : '#3A3A36' }]}>
          <Ionicons name="flash" size={14} color={charging && s.powerW > 0 ? palette.ink : palette.surface} />
          <Text style={[styles.liveText, !(charging && s.powerW > 0) && { color: palette.surface }]}>{pill}</Text>
        </View>
      </View>

      {error && <Banner tone="danger" icon="alert-circle" title="Não deu certo" text={error} />}

      {s.state === 'authorizing' ? (
        <View style={styles.socWrap}>
          <ActivityIndicator color={brand.primaryColor} size="large" />
          <Text style={styles.socSub}>Conecte o cabo ao carro se ainda não conectou. O carregador costuma liberar em poucos segundos.</Text>
        </View>
      ) : (
        <View style={styles.socWrap}>
          <Text style={styles.soc}>{pct != null ? `${pct}%` : kwh(s.energyWh)}</Text>
          <Text style={styles.socSub}>
            {s.socStartPct != null ? `chegou com ${s.socStartPct}%` : pct != null ? 'carga atual' : 'energia entregue'}
          </Text>
          {pct != null && <Meter value={pct} track="#2A2A27" />}
        </View>
      )}

      {s.state !== 'authorizing' && (
        <View style={styles.stats}>
          <Stat dark label="Energia" value={kwh(s.energyWh)} />
          <Stat dark label="Valor" value={money(s.amountCents)} />
          <Stat dark label="Tempo" value={clock(s.elapsedSec)} />
        </View>
      )}

      {charging && s.payMethod === 'wallet' && wallet.data && (
        <Card dark style={styles.wallet}>
          <Ionicons name="wallet-outline" size={18} color="#A3A39C" />
          <Text style={styles.walletText}>Saldo disponível {money(wallet.data.availableCents)}</Text>
        </Card>
      )}

      {s.socPromptNeeded && <SocPrompt sessionId={id} />}
      {(chargeDone || stoppedAwaitingUnplug) && <IdleNotice tariff={c?.tariff} idleSec={s.idleSec} />}

      {cancelled && <Banner tone="info" icon="information-circle" title="Nada foi cobrado" text="O carregador não chegou a liberar a energia." />}
      {s.state === 'failed' && !cancelled && (
        <Banner
          tone="danger"
          icon="close-circle"
          title={s.failureReason ?? 'A recarga não foi concluída'}
          text={s.payMethod === 'wallet' ? 'O que foi debitado volta para a sua carteira.' : 'A pré-autorização do cartão é cancelada.'}
        />
      )}
      {s.state === 'stopping' && stoppedAwaitingUnplug && (
        <Banner tone="success" icon="checkmark-circle" title="Energia interrompida" text="Desconecte o cabo do carro para finalizar e gerar o recibo." />
      )}
      {s.state === 'stopping' && !stoppedAwaitingUnplug && (
        <Banner tone="info" icon="hourglass" title="Aguardando o carregador confirmar" text="Se demorar, desconecte o cabo do carro: isso também encerra a recarga." />
      )}

      <View style={{ gap: space.sm, marginTop: space.lg }}>
        {s.state === 'authorizing' && (
          <Button label={busy ? 'Cancelando…' : 'Cancelar'} variant="ghostLight" icon="close" disabled={busy} onPress={stop} />
        )}
        {charging && (
          <Button label={busy ? 'Encerrando…' : 'Encerrar recarga'} icon="stop-circle" disabled={busy} onPress={stop} />
        )}
        {s.state === 'completed' && <Button label="Ver recibo" icon="receipt" onPress={() => router.replace(`/recibo/${id}`)} />}
        {((s.state === 'failed' && !cancelled) || s.state === 'charging' || s.state === 'stopping') && (
          <Button
            label={s.state === 'failed' ? 'Abrir chamado' : 'Problema com o carregador'}
            variant="ghostLight"
            icon="alert-circle-outline"
            onPress={() => router.push({ pathname: '/ajuda/novo', params: { sessao: id } })}
          />
        )}
        <Button label={finished ? 'Voltar ao mapa' : 'Voltar ao mapa (a recarga continua)'} variant="ghostLight" onPress={backToMap} />
      </View>
    </Screen>
  );
}

/** % de chegada quando o carregador não informa (PATCH uma única vez). */
function SocPrompt({ sessionId }: { sessionId: string }) {
  const [value, setValue] = useState(20);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      queryClient.setQueryData<LiveSession>(qk.session(sessionId), await setSocStart(sessionId, value));
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card dark style={styles.prompt}>
      <Text style={styles.promptTitle}>Com quanto a bateria chegou?</Text>
      <Text style={styles.walletText}>O carregador não informou. Veja no painel do carro; isso entra no recibo.</Text>
      <View style={styles.socRow}>
        <Pressable style={styles.socBtn} onPress={() => setValue(Math.max(0, value - 5))} accessibilityLabel="Diminuir">
          <Ionicons name="remove" size={22} color={palette.surface} />
        </Pressable>
        <Text style={styles.promptValue}>{value}%</Text>
        <Pressable style={styles.socBtn} onPress={() => setValue(Math.min(100, value + 5))} accessibilityLabel="Aumentar">
          <Ionicons name="add" size={22} color={palette.surface} />
        </Pressable>
      </View>
      {error && <Text style={styles.promptError}>{error}</Text>}
      <Button label={saving ? 'Salvando…' : 'Salvar'} disabled={saving} onPress={save} />
    </Card>
  );
}

function IdleNotice({ tariff, idleSec }: { tariff?: Tariff; idleSec: number }) {
  if (!tariff) {
    return (
      <View style={styles.idle}>
        <Ionicons name="alarm" size={20} color={palette.ink} />
        <View style={{ flex: 1 }}>
          <Text style={styles.idleTitle}>Libere a vaga</Text>
          <Text style={styles.idleText}>A carga terminou. Desconecte o cabo para encerrar e evitar a taxa de ociosidade.</Text>
        </View>
      </View>
    );
  }
  const graceLeft = tariff.idleGraceSec - idleSec;
  const fee = idleEstimate(tariff, idleSec);
  return (
    <View style={styles.idle}>
      <Ionicons name="alarm" size={20} color={palette.ink} />
      <View style={{ flex: 1 }}>
        <Text style={styles.idleTitle}>{graceLeft > 0 ? `Libere a vaga em ${clock(graceLeft)}` : `Ociosidade: ${money(fee)}`}</Text>
        <Text style={styles.idleText}>
          {graceLeft > 0 ? 'Depois disso, ' : 'Cobrança de '}
          {money(tariff.idleCents)}/min{tariff.idleCapCents > 0 ? `, até ${money(tariff.idleCapCents)}` : ''}. Desconecte o cabo para encerrar.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, minHeight: 500, alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingTop: space.md },
  kicker: { fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 1.4, textTransform: 'uppercase', color: '#8A8A84' },
  title: { fontFamily: fonts.display, fontSize: 26, color: palette.surface, marginTop: 2 },
  live: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: space.md, height: 32, borderRadius: radius.pill },
  liveText: { fontFamily: fonts.bodySemi, fontSize: 13, color: palette.ink },
  socWrap: { gap: space.sm, paddingVertical: space.xl },
  soc: { fontFamily: fonts.display, fontSize: 96, lineHeight: 104, color: palette.surface, letterSpacing: -4 },
  socSub: { fontFamily: fonts.body, fontSize: 15, color: '#8A8A84', marginTop: -8, marginBottom: space.sm },
  stats: { flexDirection: 'row', gap: space.md },
  wallet: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1D1D1B', borderColor: '#2A2A27' },
  walletText: { fontFamily: fonts.body, fontSize: 14, color: '#D4D4CD' },
  prompt: { backgroundColor: '#1D1D1B', borderColor: '#2A2A27', gap: space.md },
  promptTitle: { fontFamily: fonts.displaySemi, fontSize: 17, color: palette.surface },
  promptValue: { fontFamily: fonts.display, fontSize: 40, color: palette.surface },
  promptError: { fontFamily: fonts.body, fontSize: 13, color: '#FF9C8F' },
  socRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  socBtn: { width: 52, height: 52, borderRadius: radius.pill, backgroundColor: '#2A2A27', alignItems: 'center', justifyContent: 'center' },
  idle: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.md,
    backgroundColor: '#FFD27A',
  },
  idleTitle: { fontFamily: fonts.bodySemi, fontSize: 15, color: palette.ink },
  idleText: { fontFamily: fonts.body, fontSize: 13, color: palette.slate, lineHeight: 18 },
});
