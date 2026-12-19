/**
 * Kit de interface do app de gestão. Mesma base do AppMotorista (Screen, Card, Button, ListRow…),
 * no tema escuro "ops" do protótipo do estúdio: fundo tinta, texto papel e ação em lima.
 */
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

import type { Tone } from '@/lib/labels';
import { fonts, palette, radius, space } from '@/theme/tokens';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export type { Tone };

/* ---------- Estrutura ---------- */

export function Screen({
  children,
  scroll = true,
  edges = ['top'],
  contentStyle,
  onRefresh,
}: {
  children: ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  /** Puxar para atualizar. O spinner é só do gesto e fica até a promessa terminar. */
  onRefresh?: () => Promise<unknown>;
}) {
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
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const inner = <View style={[styles.content, contentStyle]}>{children}</View>;
  return (
    <KeyboardAvoidingView
      style={styles.screen}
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
            refreshControl={onRefresh ? <RefreshControl refreshing={pulling} onRefresh={pull} tintColor={palette.lime} colors={[palette.ink]} progressBackgroundColor={palette.lime} /> : undefined}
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

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Divider() {
  return <View style={styles.divider} />;
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.rowLine, style]}>{children}</View>;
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

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  label,
  onPress,
  href,
  variant = 'primary',
  icon,
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress?: () => void;
  href?: Href;
  variant?: ButtonVariant;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const bg: Record<ButtonVariant, string> = {
    primary: palette.lime,
    secondary: 'transparent',
    ghost: 'transparent',
    danger: palette.dangerBg,
  };
  const fg: Record<ButtonVariant, string> = {
    primary: palette.ink,
    secondary: palette.paper,
    ghost: palette.mist,
    danger: palette.danger,
  };
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy: loading }}
      onPress={off ? undefined : (onPress ?? (href ? () => router.push(href) : undefined))}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg[variant] },
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'danger' && styles.buttonDanger,
        pressed && !off && { opacity: 0.85 },
        disabled && { opacity: 0.4 },
        style,
      ]}>
      {loading ? <ActivityIndicator color={fg[variant]} /> : icon ? <Ionicons name={icon} size={18} color={fg[variant]} /> : null}
      <Text style={[styles.buttonLabel, { color: fg[variant] }]}>{label}</Text>
    </Pressable>
  );
}

export function ListRow({
  icon,
  title,
  subtitle,
  right,
  href,
  onPress,
  chevron = true,
}: {
  icon?: IconName;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  href?: Href;
  onPress?: () => void;
  chevron?: boolean;
}) {
  const press = onPress ?? (href ? () => router.push(href) : undefined);
  return (
    <Pressable
      accessibilityRole={press ? 'button' : undefined}
      onPress={press}
      style={({ pressed }) => [styles.listRow, pressed && press && { backgroundColor: palette.ink3 }]}>
      {icon && (
        <View style={styles.rowIcon}>
          <Ionicons name={icon} size={18} color={palette.paper} />
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.rowSubtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {typeof right === 'string' ? <Text style={styles.rowRight}>{right}</Text> : right}
      {chevron && press ? <Ionicons name="chevron-forward" size={18} color={palette.faint} /> : null}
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
      {icon && <Ionicons name={icon} size={14} color={active ? palette.ink : palette.paper2} />}
      <Text style={[styles.chipLabel, active && { color: palette.ink }]}>{label}</Text>
    </Pressable>
  );
}

/** Caixa de confirmação explícita (RN-M2-02). */
export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={() => onChange(!checked)}
      style={styles.checkRow}>
      <View style={[styles.checkBox, checked && styles.checkBoxOn]}>{checked && <Ionicons name="checkmark" size={16} color={palette.ink} />}</View>
      <Text style={[styles.body, { flex: 1 }]}>{label}</Text>
    </Pressable>
  );
}

/* ---------- Estado ---------- */

const toneColors: Record<Tone, { fg: string; bg: string }> = {
  success: { fg: palette.success, bg: palette.successBg },
  warning: { fg: palette.warning, bg: palette.warningBg },
  danger: { fg: palette.danger, bg: palette.dangerBg },
  info: { fg: palette.info, bg: palette.infoBg },
  neutral: { fg: palette.paper2, bg: palette.ink3 },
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

/** Pílula do protótipo: ok = lima, wait = papel, bad = ardósia, idle = contorno, alert = falha. */
export type PillKind = 'ok' | 'wait' | 'bad' | 'idle' | 'alert';

const pillStyle: Record<PillKind, { bg: string; fg: string; border?: string }> = {
  ok: { bg: palette.lime, fg: palette.ink },
  wait: { bg: palette.paper, fg: palette.ink },
  bad: { bg: palette.slate, fg: palette.paper },
  idle: { bg: 'transparent', fg: palette.mist, border: palette.line },
  alert: { bg: palette.dangerBg, fg: palette.danger, border: palette.danger },
};

export function Pill({ label, kind }: { label: string; kind: PillKind }) {
  const p = pillStyle[kind];
  return (
    <View style={[styles.pill, { backgroundColor: p.bg }, p.border ? { borderWidth: 1, borderColor: p.border } : null]}>
      <Text style={[styles.pillLabel, { color: p.fg }]}>{label}</Text>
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
        {text ? <Text style={styles.bannerText}>{text}</Text> : null}
        {action}
      </View>
    </View>
  );
}

/** Nota com a borda lima do protótipo. */
export function Callout({ children }: { children: ReactNode }) {
  return (
    <View style={styles.callout}>
      <Text style={styles.calloutText}>{children}</Text>
    </View>
  );
}

export function LoadingState({ label = 'Carregando…' }: { label?: string }) {
  return (
    <View style={styles.state}>
      <ActivityIndicator color={palette.lime} />
      <Text style={styles.muted}>{label}</Text>
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.state}>
      <Banner tone="danger" icon="cloud-offline" title="Não foi possível carregar" text={message} />
      {onRetry ? <Button label="Tentar de novo" variant="secondary" icon="refresh" onPress={onRetry} /> : null}
    </View>
  );
}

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

/** Número de destaque com rótulo (cartões do topo). */
export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {hint ? <Text style={styles.statHint}>{hint}</Text> : null}
    </View>
  );
}

export function KeyValue({ label, value, strong, hint }: { label: string; value: string; strong?: boolean; hint?: string }) {
  return (
    <View style={styles.kv}>
      <Text style={[styles.kvLabel, strong && styles.kvStrong]}>{label}</Text>
      <View style={{ flex: 1, alignItems: 'flex-end' }}>
        <Text style={[styles.kvValue, strong && styles.kvStrong]}>{value}</Text>
        {hint ? <Text style={styles.kvHint}>{hint}</Text> : null}
      </View>
    </View>
  );
}

/* ---------- Formulário ---------- */

export function Field({ label, hint, error, style, ...input }: { label: string; hint?: string; error?: string | null } & TextInputProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        placeholderTextColor={palette.faint}
        selectionColor={palette.lime}
        // O `style` de quem usa (altura do campo de várias linhas) soma ao do kit, não substitui.
        style={[styles.input, webNoOutline, style, focused && { borderColor: palette.lime }, error ? { borderColor: palette.danger } : null]}
        accessibilityLabel={label}
        accessibilityHint={error ?? undefined}
        {...input}
        onFocus={(e) => {
          setFocused(true);
          input.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          input.onBlur?.(e);
        }}
      />
      {error ? <Text style={[styles.fieldHint, { color: palette.danger }]}>{error}</Text> : hint ? <Text style={styles.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

/** No navegador o campo focado ganha a borda lima, sem o contorno azul padrão. */
const webNoOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.ink },
  scroll: { flexGrow: 1, paddingBottom: space.xxxl },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: space.xl, paddingTop: space.lg, gap: space.lg },
  section: { gap: space.sm },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  card: {
    backgroundColor: palette.ink2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.line,
    padding: space.lg,
    gap: space.md,
  },
  divider: { height: 1, backgroundColor: palette.line },
  rowLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  title: { fontFamily: fonts.display, fontSize: 26, lineHeight: 32, color: palette.paper, letterSpacing: -0.4 },
  heading: { fontFamily: fonts.displaySemi, fontSize: 17, lineHeight: 22, color: palette.paper },
  kicker: { fontFamily: fonts.bodyMedium, fontSize: 11, letterSpacing: 1.5, textTransform: 'uppercase', color: palette.mist },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: palette.paper },
  muted: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: palette.mist },
  big: { fontFamily: fonts.display, fontSize: 40, lineHeight: 46, color: palette.paper, letterSpacing: -1 },
  button: {
    minHeight: 52,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  buttonSecondary: { borderWidth: 1, borderColor: palette.line },
  buttonDanger: { borderWidth: 1, borderColor: 'rgba(255, 122, 107, 0.4)' },
  buttonLabel: { fontFamily: fonts.display, fontSize: 15 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.ink2,
    minHeight: 60,
  },
  rowIcon: { width: 36, height: 36, borderRadius: radius.sm, backgroundColor: palette.ink3, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: fonts.bodyMedium, fontSize: 15, color: palette.paper },
  rowSubtitle: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: palette.mist },
  rowRight: { fontFamily: fonts.bodyBold, fontSize: 15, color: palette.paper },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.md,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: palette.ink2,
    borderWidth: 1,
    borderColor: palette.line,
  },
  chipActive: { backgroundColor: palette.lime, borderColor: palette.lime },
  chipLabel: { fontFamily: fonts.bodyMedium, fontSize: 13, color: palette.paper2 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.xs },
  checkBox: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, borderColor: palette.mist, alignItems: 'center', justifyContent: 'center' },
  checkBoxOn: { backgroundColor: palette.lime, borderColor: palette.lime },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  badgeDot: { width: 6, height: 6, borderRadius: 3 },
  badgeLabel: { fontFamily: fonts.bodyMedium, fontSize: 12 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.sm, alignSelf: 'center' },
  pillLabel: { fontFamily: fonts.bodyBold, fontSize: 12 },
  banner: { flexDirection: 'row', gap: space.md, padding: space.lg, borderRadius: radius.md, alignItems: 'flex-start' },
  bannerTitle: { fontFamily: fonts.bodyBold, fontSize: 14 },
  bannerText: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: palette.paper2 },
  callout: { borderLeftWidth: 2, borderLeftColor: palette.lime, paddingLeft: space.md, paddingVertical: 2 },
  calloutText: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: palette.mist },
  state: { alignItems: 'center', gap: space.md, paddingVertical: space.lg },
  stat: { flex: 1, gap: 4, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: palette.line, backgroundColor: palette.ink2 },
  statLabel: { fontFamily: fonts.body, fontSize: 12, color: palette.mist },
  statValue: { fontFamily: fonts.display, fontSize: 17, color: palette.paper },
  statHint: { fontFamily: fonts.body, fontSize: 11, color: palette.faint },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: space.md },
  kvLabel: { fontFamily: fonts.body, fontSize: 14, color: palette.mist, maxWidth: '50%' },
  kvValue: { fontFamily: fonts.bodyMedium, fontSize: 14, color: palette.paper, textAlign: 'right' },
  kvHint: { fontFamily: fonts.body, fontSize: 12, color: palette.faint, textAlign: 'right' },
  kvStrong: { fontFamily: fonts.bodyBold, fontSize: 16, color: palette.paper },
  fieldLabel: { fontFamily: fonts.bodyMedium, fontSize: 13, color: palette.mist },
  fieldHint: { fontFamily: fonts.body, fontSize: 12, color: palette.faint },
  input: {
    minHeight: 50,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.ink2,
    paddingHorizontal: space.lg,
    fontFamily: fonts.body,
    fontSize: 16,
    color: palette.paper,
  },
});
