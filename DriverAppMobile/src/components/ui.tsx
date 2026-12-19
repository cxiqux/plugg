import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { useContext, useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useBrand } from '@/theme/brand-context';
import { fonts, palette, radius, shadow, space } from '@/theme/tokens';

export type IconName = ComponentProps<typeof Ionicons>['name'];

/* ---------- Estrutura ---------- */

export function Screen({
  children,
  scroll = true,
  edges = ['top'],
  dark = false,
  contentStyle,
  onRefresh,
}: {
  children: ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  dark?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  /** Puxar para atualizar (só em telas com rolagem). O spinner fica até a promessa terminar. */
  onRefresh?: () => Promise<unknown>;
}) {
  const bg = dark ? palette.ink : palette.paper;
  /*
   * O spinner é só do gesto de puxar. Recarga em segundo plano (voltar para a tela, cache
   * invalidado por outra tela) não liga o spinner: ligá-lo por código desloca o conteúdo
   * e às vezes deixa o ícone preso, principalmente quando a tela estava escondida na pilha.
   */
  const [pulling, setPulling] = useState(false);
  async function pull() {
    if (!onRefresh) return;
    setPulling(true);
    try {
      await onRefresh();
    } finally {
      setPulling(false);
    }
  }
  // Altura do cabeçalho da navegação acima da tela (0 quando não há header).
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const inner = (
    <View style={[styles.content, contentStyle]}>{children}</View>
  );
  /*
   * Teclado: no iOS a ScrollView ajusta os insets e rola até o campo focado
   * (automaticallyAdjustKeyboardInsets). No Android (edge-to-edge, a janela não encolhe)
   * e em telas sem rolagem, o KeyboardAvoidingView reserva o espaço do teclado.
   * Sem react-native-keyboard-controller porque ele não roda no Expo Go.
   */
  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: bg }]}
      behavior="padding"
      enabled={Platform.OS === 'android' || !scroll}
      keyboardVerticalOffset={headerHeight}>
      <SafeAreaView style={styles.screen} edges={edges}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            automaticallyAdjustKeyboardInsets
            refreshControl={
              onRefresh ? <RefreshControl refreshing={pulling} onRefresh={pull} /> : undefined
            }
            showsVerticalScrollIndicator={false}>
            {inner}
          </ScrollView>
        ) : (
          inner
        )}
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

export function Section({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={styles.section}>
      {(title || action) && (
        <View style={styles.sectionHead}>
          {title ? <Kicker>{title}</Kicker> : <View />}
          {action}
        </View>
      )}
      {children}
    </View>
  );
}

export function Card({ children, style, dark }: { children: ReactNode; style?: StyleProp<ViewStyle>; dark?: boolean }) {
  return <View style={[styles.card, dark && styles.cardDark, style]}>{children}</View>;
}

export function Divider() {
  return <View style={styles.divider} />;
}

export function Gap({ size = space.lg }: { size?: number }) {
  return <View style={{ height: size }} />;
}

/* ---------- Texto ---------- */

type TxtProps = { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number };

export function Title({ children, style }: TxtProps) {
  return <Text style={[styles.title, style]}>{children}</Text>;
}
export function Heading({ children, style, numberOfLines }: TxtProps) {
  return (
    <Text style={[styles.heading, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
}
export function Kicker({ children, style }: TxtProps) {
  return <Text style={[styles.kicker, style]}>{children}</Text>;
}
export function Body({ children, style, numberOfLines }: TxtProps) {
  return (
    <Text style={[styles.body, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
}
export function Muted({ children, style, numberOfLines }: TxtProps) {
  return (
    <Text style={[styles.muted, style]} numberOfLines={numberOfLines}>
      {children}
    </Text>
  );
}
export function Big({ children, style }: TxtProps) {
  return <Text style={[styles.big, style]}>{children}</Text>;
}

/* ---------- Ações ---------- */

type ButtonVariant = 'primary' | 'dark' | 'outline' | 'ghost' | 'ghostLight' | 'danger';

export function Button({
  label,
  onPress,
  href,
  variant = 'primary',
  icon,
  disabled,
  style,
}: {
  label: string;
  onPress?: () => void;
  href?: Href;
  variant?: ButtonVariant;
  icon?: IconName;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const brand = useBrand();
  const bg: Record<ButtonVariant, string> = {
    primary: brand.primaryColor,
    dark: palette.ink,
    outline: 'transparent',
    ghost: 'transparent',
    ghostLight: 'transparent',
    danger: palette.dangerBg,
  };
  const fg: Record<ButtonVariant, string> = {
    primary: palette.ink,
    dark: palette.surface,
    outline: palette.ink,
    ghost: palette.slate,
    ghostLight: '#E4E4DC',
    danger: palette.danger,
  };
  const button = (
    <Pressable
      accessibilityRole="button"
      onPress={disabled ? undefined : (onPress ?? (href ? () => router.push(href) : undefined))}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg[variant] },
        variant === 'outline' && styles.buttonOutline,
        variant === 'ghostLight' && styles.buttonGhostLight,
        pressed && !disabled && { opacity: 0.85 },
        disabled && { opacity: 0.4 },
        style,
      ]}>
      {icon && <Ionicons name={icon} size={18} color={fg[variant]} />}
      <Text style={[styles.buttonLabel, { color: fg[variant] }]}>{label}</Text>
    </Pressable>
  );
  return button;
}

export function IconButton({
  icon,
  onPress,
  href,
  label,
  dark,
}: {
  icon: IconName;
  onPress?: () => void;
  href?: Href;
  label: string;
  dark?: boolean;
}) {
  const btn = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress ?? (href ? () => router.push(href) : undefined)}
      style={[styles.iconButton, dark && { backgroundColor: palette.ink }]}>
      <Ionicons name={icon} size={20} color={dark ? palette.surface : palette.ink} />
    </Pressable>
  );
  return btn;
}

export function ListRow({
  icon,
  title,
  subtitle,
  right,
  href,
  onPress,
  tone,
  chevron = true,
}: {
  icon?: IconName;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  href?: Href;
  onPress?: () => void;
  tone?: 'danger';
  chevron?: boolean;
}) {
  const color = tone === 'danger' ? palette.danger : palette.ink;
  const press = onPress ?? (href ? () => router.push(href) : undefined);
  return (
    <Pressable
      accessibilityRole={press ? 'button' : undefined}
      onPress={press}
      style={({ pressed }) => [styles.row, pressed && (href || onPress) && { backgroundColor: palette.paper }]}>
      {icon && (
        <View style={[styles.rowIcon, tone === 'danger' && { backgroundColor: palette.dangerBg }]}>
          <Ionicons name={icon} size={18} color={color} />
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.rowTitle, { color }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.rowSubtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {typeof right === 'string' ? <Text style={styles.rowRight}>{right}</Text> : right}
      {chevron && (href || onPress) ? <Ionicons name="chevron-forward" size={18} color={palette.faint} /> : null}
    </Pressable>
  );
}

export function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress?: () => void; icon?: IconName }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}>
      {icon && <Ionicons name={icon} size={14} color={active ? palette.surface : palette.slate} />}
      <Text style={[styles.chipLabel, active && { color: palette.surface }]}>{label}</Text>
    </Pressable>
  );
}

/* ---------- Estado ---------- */

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const toneColors: Record<Tone, { fg: string; bg: string }> = {
  success: { fg: palette.success, bg: palette.successBg },
  warning: { fg: palette.warning, bg: palette.warningBg },
  danger: { fg: palette.danger, bg: palette.dangerBg },
  info: { fg: palette.info, bg: palette.infoBg },
  neutral: { fg: palette.slate, bg: '#EDEDE7' },
};

export function Badge({ label, tone = 'neutral', style }: { label: string; tone?: Tone; style?: StyleProp<ViewStyle> }) {
  const c = toneColors[tone];
  return (
    <View style={[styles.badge, { backgroundColor: c.bg }, style]}>
      <View style={[styles.badgeDot, { backgroundColor: c.fg }]} />
      <Text style={[styles.badgeLabel, { color: c.fg }]}>{label}</Text>
    </View>
  );
}

export function Banner({
  tone = 'info',
  icon = 'information-circle',
  title,
  text,
  action,
}: {
  tone?: Tone;
  icon?: IconName;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  const c = toneColors[tone];
  return (
    <View style={[styles.banner, { backgroundColor: c.bg }]}>
      <Ionicons name={icon} size={20} color={c.fg} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.bannerTitle, { color: c.fg }]}>{title}</Text>
        {text ? <Text style={[styles.bannerText, { color: c.fg }]}>{text}</Text> : null}
        {action}
      </View>
    </View>
  );
}

/** Carregando o conteúdo da tela. */
export function LoadingState({ label = 'Carregando…' }: { label?: string }) {
  return (
    <View style={styles.state}>
      <ActivityIndicator color={palette.ink} />
      <Text style={styles.muted}>{label}</Text>
    </View>
  );
}

/** Falha ao carregar, com "Tentar de novo". */
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.state}>
      <Banner tone="danger" icon="cloud-offline" title="Não foi possível carregar" text={message} />
      {onRetry ? <Button label="Tentar de novo" variant="outline" icon="refresh" onPress={onRetry} /> : null}
    </View>
  );
}

/** Lista vazia. */
export function EmptyState({ icon = 'file-tray-outline', title, text, action }: { icon?: IconName; title: string; text?: string; action?: ReactNode }) {
  return (
    <View style={[styles.state, { paddingVertical: space.xl }]}>
      <Ionicons name={icon} size={28} color={palette.faint} />
      <Text style={styles.heading}>{title}</Text>
      {text ? <Text style={[styles.muted, { textAlign: 'center' }]}>{text}</Text> : null}
      {action}
    </View>
  );
}

export function Meter({ value, color, track }: { value: number; color?: string; track?: string }) {
  const brand = useBrand();
  return (
    <View style={[styles.meter, track ? { backgroundColor: track } : null]}>
      <View style={[styles.meterFill, { width: `${Math.max(0, Math.min(100, value))}%`, backgroundColor: color ?? brand.primaryColor }]} />
    </View>
  );
}

export function Stat({ label, value, dark }: { label: string; value: string; dark?: boolean }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={[styles.statLabel, dark && { color: '#A3A39C' }]}>{label}</Text>
      <Text style={[styles.statValue, dark && { color: palette.surface }]}>{value}</Text>
    </View>
  );
}

export function KeyValue({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.kv}>
      <Text style={[styles.kvLabel, strong && styles.kvStrong]}>{label}</Text>
      <Text style={[styles.kvValue, strong && styles.kvStrong]}>{value}</Text>
    </View>
  );
}

/* ---------- Formulário ---------- */

export function Field({
  label,
  hint,
  error,
  optional,
  ...input
}: { label: string; hint?: string; error?: string | null; optional?: boolean } & TextInputProps) {
  const brand = useBrand();
  return (
    <View style={{ gap: 6 }}>
      {optional ? (
        <View style={styles.fieldLabelRow}>
          <Text style={styles.fieldLabel}>{label}</Text>
          <View style={[styles.optionalTag, { backgroundColor: brand.primaryColor }]}>
            <Text style={styles.optionalText}>Opcional</Text>
          </View>
        </View>
      ) : (
        <Text style={styles.fieldLabel}>{label}</Text>
      )}
      <TextInput
        placeholderTextColor={palette.faint}
        style={[styles.input, error ? { borderColor: palette.danger } : null]}
        accessibilityHint={error ?? undefined}
        {...input}
      />
      {error ? (
        <Text style={[styles.fieldHint, { color: palette.danger }]}>{error}</Text>
      ) : hint ? (
        <Text style={styles.fieldHint}>{hint}</Text>
      ) : null}
    </View>
  );
}

export function Toggle({ value, onChange, disabled }: { value: boolean; onChange?: (v: boolean) => void; disabled?: boolean }) {
  const brand = useBrand();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      onPress={disabled ? undefined : () => onChange?.(!value)}
      style={[styles.toggle, { backgroundColor: value ? palette.ink : palette.line }, disabled && { opacity: 0.5 }]}>
      <View
        style={[
          styles.toggleKnob,
          { backgroundColor: value ? brand.primaryColor : palette.surface, alignSelf: value ? 'flex-end' : 'flex-start' },
        ]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flexGrow: 1, paddingBottom: space.xxxl },
  content: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    gap: space.lg,
  },
  section: { gap: space.sm },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  card: {
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: palette.line,
    padding: space.lg,
    gap: space.md,
    ...shadow,
  },
  cardDark: { backgroundColor: palette.ink, borderColor: palette.ink },
  divider: { height: 1, backgroundColor: palette.line },
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, color: palette.ink, letterSpacing: -0.5 },
  heading: { fontFamily: fonts.displaySemi, fontSize: 17, lineHeight: 22, color: palette.ink },
  kicker: {
    fontFamily: fonts.bodySemi,
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: palette.muted,
  },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: palette.ink },
  muted: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: palette.muted },
  big: { fontFamily: fonts.display, fontSize: 40, lineHeight: 46, color: palette.ink, letterSpacing: -1 },
  button: {
    minHeight: 52,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  buttonGhostLight: { borderWidth: 1, borderColor: '#3A3A36' },
  buttonOutline: { borderWidth: 1, borderColor: palette.line, backgroundColor: palette.surface },
  buttonLabel: { fontFamily: fonts.displaySemi, fontSize: 15 },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.line,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.xs,
    borderRadius: radius.sm,
    minHeight: 52,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: palette.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: { fontFamily: fonts.bodyMedium, fontSize: 15, color: palette.ink },
  rowSubtitle: { fontFamily: fonts.body, fontSize: 13, color: palette.muted },
  rowRight: { fontFamily: fonts.bodySemi, fontSize: 15, color: palette.ink },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.line,
  },
  chipActive: { backgroundColor: palette.ink, borderColor: palette.ink },
  chipLabel: { fontFamily: fonts.bodyMedium, fontSize: 13, color: palette.slate },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  badgeDot: { width: 6, height: 6, borderRadius: 3 },
  badgeLabel: { fontFamily: fonts.bodySemi, fontSize: 12 },
  banner: { flexDirection: 'row', gap: space.md, padding: space.lg, borderRadius: radius.md, alignItems: 'flex-start' },
  bannerTitle: { fontFamily: fonts.bodySemi, fontSize: 14 },
  bannerText: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18 },
  meter: { height: 10, borderRadius: radius.pill, backgroundColor: palette.line, overflow: 'hidden' },
  meterFill: { height: '100%', borderRadius: radius.pill },
  statLabel: { fontFamily: fonts.body, fontSize: 12, color: palette.muted },
  statValue: { fontFamily: fonts.displaySemi, fontSize: 17, color: palette.ink },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  // Rótulo com até metade da linha; o valor ocupa o resto e quebra linha (ex.: nome longo do veículo).
  kvLabel: { fontFamily: fonts.body, fontSize: 14, color: palette.muted, maxWidth: '50%' },
  kvValue: { fontFamily: fonts.bodyMedium, fontSize: 14, color: palette.ink, textAlign: 'right', flex: 1 },
  kvStrong: { fontFamily: fonts.bodySemi, fontSize: 16, color: palette.ink },
  fieldLabel: { fontFamily: fonts.bodyMedium, fontSize: 13, color: palette.slate },
  fieldLabelRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  optionalTag: { borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
  optionalText: { fontFamily: fonts.bodySemi, fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase', color: palette.ink },
  fieldHint: { fontFamily: fonts.body, fontSize: 12, color: palette.muted },
  input: {
    minHeight: 50,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    paddingHorizontal: space.lg,
    fontFamily: fonts.body,
    fontSize: 16,
    color: palette.ink,
  },
  state: { alignItems: 'center', gap: space.md, paddingVertical: space.lg },
  toggle: { width: 48, height: 28, borderRadius: 14, padding: 3, justifyContent: 'center' },
  toggleKnob: { width: 22, height: 22, borderRadius: 11 },
});
