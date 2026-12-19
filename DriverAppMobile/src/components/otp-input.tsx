import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native';

import { fonts, palette, radius, space } from '@/theme/tokens';

export interface OtpInputHandle {
  /** Abre o teclado, mesmo que o campo já esteja focado com o teclado fechado. */
  focus(): void;
}

/**
 * Seis caixas de dígito sobre um TextInput invisível. O toque nas caixas abre o teclado;
 * o campo nunca é desabilitado durante a conferência (editable=false fecharia o teclado).
 */
export function OtpInput({
  value,
  onChange,
  locked = false,
  autoFocus = true,
  ref,
}: {
  value: string;
  /** Recebe só dígitos, no máximo 6. */
  onChange: (digits: string) => void;
  locked?: boolean;
  autoFocus?: boolean;
  ref?: Ref<OtpInputHandle>;
}) {
  const inputRef = useRef<TextInputInstance>(null);

  function focus() {
    const input = inputRef.current;
    if (!input) return;
    if (input.isFocused()) input.blur();
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  useImperativeHandle(ref, () => ({ focus }), []);

  return (
    <Pressable
      style={styles.boxes}
      onPress={focus}
      disabled={locked}
      accessibilityRole="button"
      accessibilityLabel="Digitar o código de 6 dígitos">
      {Array.from({ length: 6 }).map((_, i) => (
        <View key={i} style={[styles.box, value.length === i && !locked && styles.boxActive]}>
          <Text style={styles.digit}>{value[i] ?? ''}</Text>
        </View>
      ))}
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={(v) => onChange(v.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        autoFocus={autoFocus}
        maxLength={6}
        editable={!locked}
        caretHidden
        style={styles.hidden}
        accessibilityLabel="Código de 6 dígitos"
      />
    </Pressable>
  );
}

/** Contagem regressiva para liberar o reenvio do código. */
export function useResendTimer(initialSec = 60) {
  const [wait, setWait] = useState(initialSec);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  const label = `${Math.floor(wait / 60)}:${String(wait % 60).padStart(2, '0')}`;
  return { wait, label, restart: (sec = initialSec) => setWait(sec) };
}

const styles = StyleSheet.create({
  boxes: { flexDirection: 'row', gap: space.sm, justifyContent: 'space-between' },
  box: {
    flex: 1,
    aspectRatio: 0.85,
    maxWidth: 56,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxActive: { borderColor: palette.ink, borderWidth: 2 },
  digit: { fontFamily: fonts.display, fontSize: 24, color: palette.ink, textAlign: 'center', width: '100%' },
  // Fora do caminho do toque (quem recebe é o Pressable); opacidade 0 não atrapalha o foco programático.
  hidden: { position: 'absolute', opacity: 0, width: '100%', height: '100%', pointerEvents: 'none' },
});
