import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { ticketCategory, ticketStatus } from '@/components/domain';
import { Badge, Button, Card, ErrorState, Heading, KeyValue, LoadingState, Muted, Screen } from '@/components/ui';
import { messageFor } from '@/lib/api/errors';
import { useTicket } from '@/lib/api/help';
import { dateTime } from '@/lib/format';
import { fonts, palette, space } from '@/theme/tokens';

export default function TicketDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ticket = useTicket(id);

  if (ticket.isPending) {
    return (
      <Screen edges={['bottom']}>
        <LoadingState />
      </Screen>
    );
  }
  if (ticket.isError || !ticket.data) {
    return (
      <Screen edges={['bottom']}>
        <ErrorState message={messageFor(ticket.error)} onRetry={() => ticket.refetch()} />
      </Screen>
    );
  }

  const t = ticket.data;
  const st = ticketStatus[t.status];
  const steps = [
    { label: 'Chamado aberto', at: t.createdAt, done: true },
    { label: 'Em análise pelo operador', at: null, done: t.status !== 'open' },
    // Só aparece quando o operador encaminhou ao especialista (N2).
    ...(t.status === 'pending_n2' ? [{ label: 'Com o especialista', at: null, done: true }] : []),
    { label: 'Encerrado', at: t.closedAt, done: t.status === 'closed' },
  ];

  return (
    <Screen edges={['bottom']} onRefresh={() => ticket.refetch()}>
      <View style={{ gap: space.sm }}>
        <Muted>
          Protocolo {t.protocol} · {ticketCategory[t.category]}
        </Muted>
        <Heading style={{ fontSize: 22, lineHeight: 28 }}>{t.subject}</Heading>
        <Badge label={st.label} tone={st.tone} />
      </View>
      <Card>
        {steps.map((s, i) => (
          <View key={s.label} style={styles.step}>
            <View style={[styles.dot, s.done && styles.dotDone]}>{s.done && <Ionicons name="checkmark" size={12} color={palette.surface} />}</View>
            {i < steps.length - 1 && <View style={[styles.rail, s.done && { backgroundColor: palette.ink }]} />}
            <View style={{ flex: 1, paddingBottom: space.lg }}>
              <Text style={[styles.stepText, !s.done && { color: palette.faint }]}>{s.label}</Text>
              {s.at && <Muted>{dateTime(s.at)}</Muted>}
            </View>
          </View>
        ))}
        {t.status !== 'closed' && <KeyValue label="Prazo de resposta" value={dateTime(t.slaDueAt)} />}
      </Card>
      <Card style={{ gap: space.sm }}>
        <Text style={styles.label}>O que você contou</Text>
        <Text style={styles.body}>{t.body}</Text>
        {t.attachments.length > 0 && (
          <Muted>
            {t.attachments.length} anexo{t.attachments.length > 1 ? 's' : ''} enviado{t.attachments.length > 1 ? 's' : ''}
          </Muted>
        )}
      </Card>
      {t.sessionId && <Button label="Ver recibo" variant="outline" icon="receipt-outline" href={`/recibo/${t.sessionId}`} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: 'row', gap: space.md },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: palette.line, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  dotDone: { backgroundColor: palette.ink, borderColor: palette.ink },
  rail: { position: 'absolute', left: 9, top: 20, bottom: 0, width: 2, backgroundColor: palette.line },
  stepText: { fontFamily: fonts.bodyMedium, fontSize: 15, color: palette.ink },
  label: { fontFamily: fonts.bodySemi, fontSize: 13, color: palette.slate },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: palette.ink },
});
