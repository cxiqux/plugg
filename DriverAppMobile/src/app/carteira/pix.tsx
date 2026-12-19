import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { isStepUpCancelled, requestStepUp } from '@/auth/step-up';
import { PixMark } from '@/components/domain';
import { QrCode } from '@/components/qr-code';
import { Banner, Button, Card, Field, Muted, Screen } from '@/components/ui';
import { api, isApiError, newIdempotencyKey } from '@/lib/api/client';
import { messageFor } from '@/lib/api/errors';
import { qk, queryClient } from '@/lib/api/query';
import type { PixCharge, Wallet } from '@/lib/api/types';
import { createPix, useWallet } from '@/lib/api/wallet';
import { clock, money } from '@/lib/format';
import { useBrand } from '@/theme/brand-context';
import { fonts, palette, radius, space } from '@/theme/tokens';

const amounts = [2000, 5000, 10000, 20000];
const MIN_CENTS = 1000;

/**
 * POST /v1/wallet/pix { amountCents } com Idempotency-Key.
 * Mínimo R$ 10 por cobrança; acima do limite diário a API pede step-up (RN-M1-17).
 * A API não tem status do Pix: enquanto a tela está aberta, o saldo é consultado a cada 5 s.
 */
export default function PixTopUp() {
  const brand = useBrand();
  const [amount, setAmount] = useState(5000);
  const [custom, setCustom] = useState('');
  const [charge, setCharge] = useState<PixCharge | null>(null);
  const [baseline, setBaseline] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  // Mesma chave nas novas tentativas do mesmo valor (a API devolve a mesma cobrança).
  const keyRef = useRef<{ amount: number; key: string } | null>(null);

  const waiting = Boolean(charge) && baseline !== null;
  const wallet = useWallet({ refetchInterval: waiting ? 5000 : false });
  const paidCents = waiting && wallet.data && wallet.data.balanceCents > baseline! ? wallet.data.balanceCents - baseline! : 0;
  const paid = paidCents > 0;

  const customCents = custom ? Math.round(Number(custom.replace(/\./g, '').replace(',', '.')) * 100) : null;
  const value = customCents ?? amount;
  const valueInvalid = customCents !== null && (!Number.isFinite(customCents) || customCents < MIN_CENTS);

  const expiresInSec = charge ? Math.max(0, Math.floor((new Date(charge.expiresAt).getTime() - now) / 1000)) : 0;
  const expired = Boolean(charge) && expiresInSec === 0 && !paid;

  // Relógio da validade enquanto aguarda o pagamento.
  useEffect(() => {
    if (!charge || paid) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [charge, paid]);

  // Pagamento confirmado: atualiza saldo e extrato.
  useEffect(() => {
    if (paid) {
      queryClient.invalidateQueries({ queryKey: qk.statement });
    }
  }, [paid]);

  async function generate() {
    if (valueInvalid || creating) return;
    setCreating(true);
    setError(null);
    if (keyRef.current?.amount !== value) keyRef.current = { amount: value, key: newIdempotencyKey() };
    const key = keyRef.current.key;
    try {
      const before = await api<Wallet>('/v1/wallet', { auth: true });
      let created: PixCharge;
      try {
        created = await createPix(value, key);
      } catch (err) {
        if (!isApiError(err, 'step_up_required')) throw err;
        // Acima do limite diário: confirma com código e repete com a mesma chave.
        created = await createPix(value, key, await requestStepUp());
      }
      setBaseline(before.balanceCents);
      setNow(Date.now());
      setCharge(created);
    } catch (err) {
      if (!isStepUpCancelled(err)) setError(messageFor(err));
    } finally {
      setCreating(false);
    }
  }

  function reset() {
    setCharge(null);
    setBaseline(null);
    setCopied(false);
    keyRef.current = null;
  }

  async function copy() {
    if (!charge) return;
    await Clipboard.setStringAsync(charge.qrCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  if (charge && paid) {
    return (
      <Screen edges={['bottom']}>
        <View style={styles.center}>
          <View style={[styles.paidIcon, { backgroundColor: brand.primaryColor }]}>
            <Ionicons name="checkmark" size={36} color={palette.ink} />
          </View>
          <Text style={styles.pixText}>Pagamento recebido</Text>
          <Muted style={{ textAlign: 'center' }}>{money(paidCents)} entrou na sua carteira.</Muted>
        </View>
        <Button label="Voltar para a carteira" onPress={() => router.back()} />
      </Screen>
    );
  }

  if (charge) {
    return (
      <Screen edges={['bottom']}>
        <View style={styles.center}>
          <View style={styles.pixHead}>
            <PixMark size={22} />
            <Text style={styles.pixText}>Pix de {money(charge.amountCents)}</Text>
          </View>
          {expired ? (
            <Banner tone="warning" icon="time" title="Cobrança expirada" text="Gere um novo Pix para adicionar saldo." />
          ) : (
            <>
              <Card style={styles.qrCard}>
                <QrCode value={charge.qrCode} size={220} />
              </Card>
              <Muted style={{ textAlign: 'center' }}>
                Abra o app do seu banco e pague com o QR ou com o código abaixo. Expira em {clock(expiresInSec)}.
              </Muted>
            </>
          )}
        </View>
        {!expired && (
          <Card style={styles.copy}>
            <Text style={styles.code} numberOfLines={2} selectable>
              {charge.qrCode}
            </Text>
            <Button label={copied ? 'Copiado' : 'Copiar'} icon={copied ? 'checkmark' : 'copy-outline'} variant="dark" style={{ minHeight: 40 }} onPress={copy} />
          </Card>
        )}
        {!expired && (
          <View style={styles.waiting}>
            <Ionicons name="time-outline" size={18} color={palette.muted} />
            <Muted style={{ flex: 1 }}>Aguardando pagamento. O saldo entra assim que o banco confirmar; pode fechar esta tela.</Muted>
          </View>
        )}
        <Button label={expired ? 'Gerar outro Pix' : 'Voltar'} variant={expired ? 'primary' : 'ghost'} onPress={expired ? reset : () => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']}>
      <Muted>Saldo atual {wallet.data ? money(wallet.data.availableCents) : '—'}</Muted>
      <Text style={styles.amount}>{money(valueInvalid ? 0 : value)}</Text>
      {error && <Banner tone="danger" icon="alert-circle" title="Não foi possível gerar o Pix" text={error} />}
      <View style={styles.grid}>
        {amounts.map((a) => {
          const selected = customCents === null && amount === a;
          return (
            <Pressable
              key={a}
              onPress={() => {
                setAmount(a);
                setCustom('');
              }}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              style={[styles.option, selected && { backgroundColor: palette.ink, borderColor: palette.ink }]}>
              <Text style={[styles.optionText, selected && { color: brand.primaryColor }]}>{money(a)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Field
        label="Outro valor (R$)"
        placeholder="Ex.: 35,00"
        keyboardType="decimal-pad"
        value={custom}
        onChangeText={(v) => setCustom(v.replace(/[^\d.,]/g, ''))}
        error={valueInvalid ? 'Mínimo de R$ 10,00' : null}
      />
      <Muted>Mínimo de R$ 10 por Pix. O saldo serve só para recargas neste operador e pode ser resgatado para a conta de origem por um chamado.</Muted>
      <Button label={creating ? 'Gerando…' : 'Gerar Pix'} disabled={creating || valueInvalid} onPress={generate} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  amount: { fontFamily: fonts.display, fontSize: 48, color: palette.ink, letterSpacing: -1.5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  option: {
    flexGrow: 1,
    flexBasis: '45%',
    height: 56,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: { fontFamily: fonts.displaySemi, fontSize: 16, color: palette.ink },
  center: { alignItems: 'center', gap: space.lg },
  pixHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  pixText: { fontFamily: fonts.displaySemi, fontSize: 18, color: palette.ink },
  qrCard: { padding: space.xl, alignItems: 'center' },
  copy: { flexDirection: 'row', alignItems: 'center' },
  code: { flex: 1, fontFamily: fonts.body, fontSize: 12, color: palette.slate },
  waiting: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  paidIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginTop: space.xl },
});
