import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { connectorName } from '@/components/domain';
import { Banner, Button, Card, Divider, ErrorState, KeyValue, LoadingState, Muted, Screen, Section } from '@/components/ui';
import { useLiveSession, useReceipt } from '@/lib/api/charging';
import { isApiError } from '@/lib/api/client';
import { downloadAuthed } from '@/lib/api/download';
import { messageFor } from '@/lib/api/errors';
import type { Receipt, SocSource } from '@/lib/api/types';
import { hideCpf, maskCnpj } from '@/lib/documents';
import { co2FromGrams, dateTime, duration, kwh, money } from '@/lib/format';
import { useBrand } from '@/theme/brand-context';
import { fonts, palette, radius, space } from '@/theme/tokens';

/**
 * Recibo imutável (RN-M1-06), aberto pelo id da recarga. Correção aparece como
 * ReceiptAdjustment no mesmo documento. Contestação abre chamado com a recarga (Fluxo 5).
 */
export default function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // O estado da recarga diz se o recibo ainda vai sair (cartão: depois da captura) ou se não existe.
  const session = useLiveSession(id);
  const completed = session.data?.state === 'completed';
  const receipt = useReceipt(id, { retryUntilIssued: completed });

  if (receipt.data) return <ReceiptView receipt={receipt.data} />;

  if (receipt.isPending || session.isPending) {
    return (
      <Screen edges={['bottom']}>
        <LoadingState />
      </Screen>
    );
  }

  const notFound = isApiError(receipt.error, 'not_found');
  return (
    <Screen edges={['bottom']}>
      {notFound && completed ? (
        <View style={styles.waitingBox}>
          <ActivityIndicator color={palette.ink} />
          <Text style={styles.waitingTitle}>Gerando o recibo</Text>
          <Muted style={{ textAlign: 'center' }}>Estamos confirmando a cobrança no cartão. Isso costuma levar poucos segundos.</Muted>
        </View>
      ) : notFound && session.data?.state === 'failed' ? (
        <>
          <Banner
            tone="neutral"
            icon="information-circle"
            title="Esta recarga não gerou recibo"
            text={session.data.failureReason ?? 'Nenhuma energia foi entregue e nada foi cobrado.'}
          />
          <Button
            label="Abrir chamado"
            variant="outline"
            icon="chatbox-ellipses-outline"
            onPress={() => router.push({ pathname: '/ajuda/novo', params: { sessao: id } })}
          />
        </>
      ) : (
        <ErrorState message={messageFor(receipt.error)} onRetry={() => receipt.refetch()} />
      )}
    </Screen>
  );
}

function ReceiptView({ receipt: r }: { receipt: Receipt }) {
  const brand = useBrand();
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const adjusted = r.adjustments.length > 0;

  async function share() {
    setSharing(true);
    setShareError(null);
    try {
      const uri = await downloadAuthed(r.pdfUrl, `recibo-${r.number}.pdf`);
      if (!(await Sharing.isAvailableAsync())) throw new Error('Compartilhamento indisponível neste aparelho');
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: `Recibo ${r.number}` });
    } catch (err) {
      setShareError(err instanceof Error && !isApiError(err) ? 'Não foi possível baixar o PDF do recibo.' : messageFor(err));
    } finally {
      setSharing(false);
    }
  }

  const fiscalDoc = r.fiscalDoc ? (r.fiscalDocType === 'cnpj' ? maskCnpj(r.fiscalDoc) : hideCpf(r.fiscalDoc)) : null;

  return (
    <Screen edges={['bottom']}>
      <View style={styles.hero}>
        <View style={[styles.check, { backgroundColor: brand.primaryColor }]}>
          <Ionicons name="checkmark" size={26} color={palette.ink} />
        </View>
        <Text style={styles.total}>{money(r.adjustedTotalCents)}</Text>
        <Muted style={{ textAlign: 'center' }}>
          {r.stationName} · {dateTime(r.issuedAt)}
        </Muted>
      </View>

      <Card>
        <View style={styles.socRow}>
          <SocBox label="Chegada" value={r.socStartPct != null ? `${r.socStartPct}%` : '—'} source={r.socStartPct != null ? r.socStartSource : null} />
          <Ionicons name="arrow-forward" size={18} color={palette.faint} />
          <SocBox
            label="Saída"
            value={r.socEndPct != null ? `${r.socEndPct}%` : '—'}
            source={r.socEndPct != null ? r.socEndSource : null}
            highlight={brand.primaryColor}
          />
        </View>
        <Divider />
        <KeyValue label="Energia" value={kwh(r.energyWh)} />
        <KeyValue label="Tempo de carga" value={duration(r.chargeDurationSec)} />
        <KeyValue label="Tempo parado após a carga" value={duration(r.idleDurationSec)} />
        <KeyValue label="Tempo total no eletroposto" value={duration(r.dwellSec)} />
        <KeyValue label="Conector" value={connectorName(r.connectorStandard)} />
        {r.vehicleLabel && <KeyValue label="Veículo" value={r.vehicleLabel} />}
        {r.co2AvoidedG != null && r.co2AvoidedG > 0 && <KeyValue label="CO₂ evitado" value={co2FromGrams(r.co2AvoidedG)} />}
      </Card>

      <Section title="Valores">
        <Card>
          <KeyValue label={`Energia · ${kwh(r.energyWh)}`} value={money(r.energyCents)} />
          {r.timeCents > 0 && <KeyValue label="Tempo e taxa da sessão" value={money(r.timeCents)} />}
          <KeyValue label="Ociosidade" value={money(r.idleCents)} />
          {r.discountCents > 0 && <KeyValue label="Abatimento (saldo acabou)" value={`− ${money(r.discountCents)}`} />}
          {adjusted && (
            <>
              <Divider />
              <KeyValue label="Total original" value={money(r.totalCents)} />
              {r.adjustments.map((a) => (
                <KeyValue
                  key={a.id}
                  label={a.amountCents < 0 ? 'Estorno do operador' : 'Correção do operador'}
                  value={`${a.amountCents < 0 ? '− ' : '+ '}${money(Math.abs(a.amountCents))}`}
                />
              ))}
            </>
          )}
          <Divider />
          <KeyValue label="Total" value={money(r.adjustedTotalCents)} strong />
        </Card>
      </Section>

      {adjusted && (
        <Section title="Ajustes">
          {r.adjustments.map((a) => (
            <View key={a.id} style={styles.adjust}>
              <Ionicons name="create-outline" size={18} color={palette.info} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.adjustTitle}>
                  {a.amountCents < 0 ? 'Estorno' : 'Correção'} de {money(Math.abs(a.amountCents))} · {dateTime(a.createdAt)}
                </Text>
                <Text style={styles.adjustText}>{a.reason}</Text>
              </View>
            </View>
          ))}
        </Section>
      )}

      <Muted>
        Nota fiscal {r.fiscalStatus === 'issued' ? 'emitida' : 'em emissão'}
        {fiscalDoc ? ` · ${r.fiscalDocType.toUpperCase()} ${fiscalDoc}` : ''}.
      </Muted>
      <Muted>Recibo nº {r.number} · não pode ser alterado. Correções aparecem acima, feitas pelo operador.</Muted>
      {shareError && <Banner tone="danger" icon="alert-circle" title="Não foi possível compartilhar" text={shareError} />}
      <View style={{ gap: space.sm }}>
        <Button label={sharing ? 'Preparando o PDF…' : 'Compartilhar recibo (PDF)'} icon="share-outline" variant="outline" disabled={sharing} onPress={share} />
        <Button
          label="Contestar esta recarga"
          icon="chatbox-ellipses-outline"
          variant="ghost"
          onPress={() => router.push({ pathname: '/ajuda/novo', params: { sessao: r.sessionId } })}
        />
      </View>
    </Screen>
  );
}

const socSourceLabel: Partial<Record<SocSource, string>> = {
  charger: 'Medido pelo carregador',
  driver: 'Informado por você',
};

function SocBox({ label, value, source, highlight }: { label: string; value: string; source?: SocSource | null; highlight?: string }) {
  const note = source ? socSourceLabel[source] : undefined;
  return (
    <View style={[styles.socBox, highlight ? { backgroundColor: highlight } : null]}>
      <Text style={styles.socLabel}>{label}</Text>
      <Text style={styles.socValue}>{value}</Text>
      {note && <Text style={styles.socSource}>{note}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: space.sm, paddingVertical: space.lg },
  check: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  total: { fontFamily: fonts.display, fontSize: 40, color: palette.ink, letterSpacing: -1 },
  socRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  socBox: { flex: 1, backgroundColor: palette.paper, borderRadius: radius.md, padding: space.md, alignItems: 'center' },
  socLabel: { fontFamily: fonts.body, fontSize: 12, color: palette.slate },
  socValue: { fontFamily: fonts.display, fontSize: 26, color: palette.ink },
  socSource: { fontFamily: fonts.body, fontSize: 11, color: palette.slate, textAlign: 'center', marginTop: 2 },
  adjust: { flexDirection: 'row', gap: space.md, padding: space.lg, borderRadius: radius.md, backgroundColor: palette.infoBg },
  adjustTitle: { fontFamily: fonts.bodySemi, fontSize: 14, color: palette.info },
  adjustText: { fontFamily: fonts.body, fontSize: 13, color: palette.slate },
  waitingBox: { alignItems: 'center', gap: space.md, paddingVertical: space.xxl },
  waitingTitle: { fontFamily: fonts.displaySemi, fontSize: 18, color: palette.ink },
});
