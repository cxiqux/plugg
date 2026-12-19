import { router } from 'expo-router';
import { useState } from 'react';

import { Banner, Button, Field, Muted, Screen, Title } from '@/components/ui';
import { messageFor } from '@/lib/api/errors';
import { qk, queryClient } from '@/lib/api/query';
import { redeemCoupon } from '@/lib/api/wallet';
import { money } from '@/lib/format';

/** Resgate de Coupon (M3): gera CouponRedemption e LedgerEntry promo. */
export default function CouponScreen() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [credited, setCredited] = useState<number | null>(null);

  async function redeem() {
    if (code.trim().length < 3 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const entry = await redeemCoupon(code);
      setCredited(entry.amountCents);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.wallet }),
        queryClient.invalidateQueries({ queryKey: qk.statement }),
      ]);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  if (credited !== null) {
    return (
      <Screen edges={['bottom']}>
        <Title>Cupom aplicado</Title>
        <Banner tone="success" icon="pricetag" title={`${money(credited)} na sua carteira`} text="O crédito vale para recargas neste operador." />
        <Button label="Voltar para a carteira" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']}>
      <Title>Tem um cupom?</Title>
      <Muted>O crédito entra na carteira e vale para recargas neste operador. Crédito de cupom não pode ser resgatado.</Muted>
      {error && <Banner tone="danger" icon="alert-circle" title="Cupom não aplicado" text={error} />}
      <Field
        label="Código"
        placeholder="EX.: BEMVINDO"
        autoCapitalize="characters"
        autoCorrect={false}
        value={code}
        onChangeText={(v) => setCode(v.toUpperCase())}
        maxLength={40}
        onSubmitEditing={redeem}
        editable={!busy}
      />
      <Button label={busy ? 'Aplicando…' : 'Resgatar'} disabled={code.trim().length < 3 || busy} onPress={redeem} />
    </Screen>
  );
}
