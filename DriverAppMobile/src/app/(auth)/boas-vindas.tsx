import Ionicons from '@expo/vector-icons/Ionicons';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Screen } from '@/components/ui';
import { useBrand } from '@/theme/brand-context';
import { fonts, palette, radius, space } from '@/theme/tokens';

export default function Welcome() {
  const brand = useBrand();
  return (
    <Screen dark edges={['top', 'bottom']} contentStyle={styles.content}>
      <StatusBar style="light" />
      <View style={{ gap: space.xl }}>
        {/* Mesmo desenho do ícone do app: duas barras no quadrado da cor da marca. */}
        <View style={[styles.mark, { backgroundColor: brand.primaryColor }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={styles.bar} />
          <View style={styles.bar} />
        </View>
        <Text style={styles.word}>{brand.displayName}</Text>
        <Text style={styles.slogan}>{brand.texts.slogan}</Text>
        <Text style={styles.lead}>{brand.texts.welcome}</Text>
      </View>

      <View style={styles.steps}>
        {[
          { icon: 'qr-code' as const, text: 'Escaneie o QR do carregador' },
          { icon: 'speedometer' as const, text: 'Acompanhe kWh, % e valor' },
          { icon: 'receipt' as const, text: 'Receba o recibo na hora' },
        ].map((s) => (
          <View key={s.text} style={styles.step}>
            <Ionicons name={s.icon} size={18} color={brand.primaryColor} />
            <Text style={styles.stepText}>{s.text}</Text>
          </View>
        ))}
      </View>

      <View style={{ gap: space.sm }}>
        <Button label="Criar conta" href="/cadastro" />
        <Button label="Já tenho conta" href="/entrar" variant="ghostLight" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, minHeight: 640, justifyContent: 'space-between', paddingTop: space.xxxl, paddingBottom: space.xl },
  // Proporções do ícone: barras de 5/32 x 16/32 do lado, com vão de 4/32.
  mark: { width: 64, height: 64, borderRadius: radius.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  bar: { width: 10, height: 32, borderRadius: 5, backgroundColor: palette.ink },
  word: { fontFamily: fonts.display, fontSize: 22, color: palette.surface, letterSpacing: -0.5 },
  slogan: { fontFamily: fonts.display, fontSize: 40, lineHeight: 46, color: palette.surface, letterSpacing: -1 },
  lead: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: '#B9B9B2' },
  steps: { gap: space.md, paddingVertical: space.xl },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepText: { fontFamily: fonts.bodyMedium, fontSize: 15, color: '#E4E4DC' },
});
