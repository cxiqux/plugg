import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { fonts, palette, radius, space } from '@/theme/tokens';

import type { IconName } from './ui';

/** Provedores do MVP 0: Google, Microsoft e Facebook (RN-M1-16, RN-M1-22). */
const providers: { id: string; label: string; icon: IconName }[] = [
  { id: 'google', label: 'Google', icon: 'logo-google' },
  { id: 'microsoft', label: 'Microsoft', icon: 'logo-windows' },
  { id: 'facebook', label: 'Facebook', icon: 'logo-facebook' },
];

export function SocialLogin() {
  return (
    <View style={{ gap: space.sm }}>
      {providers.map((p) => (
        <Pressable
          key={p.id}
          accessibilityRole="button"
          onPress={() => router.push('/cadastro?social=1')}
          style={({ pressed }) => [styles.btn, pressed && { opacity: 0.85 }]}>
          <Ionicons name={p.icon} size={18} color={palette.ink} />
          <Text style={styles.label}>Continuar com {p.label}</Text>
        </Pressable>
      ))}
      <View style={styles.or}>
        <View style={styles.line} />
        <Text style={styles.orText}>ou com e-mail</Text>
        <View style={styles.line} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  btn: {
    minHeight: 50,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  label: { fontFamily: fonts.bodyMedium, fontSize: 15, color: palette.ink },
  or: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.sm },
  line: { flex: 1, height: 1, backgroundColor: palette.line },
  orText: { fontFamily: fonts.body, fontSize: 13, color: palette.muted },
});
