import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { ticketStatus } from '@/components/domain';
import { Badge, Button, Card, Divider, EmptyState, ErrorState, ListRow, LoadingState, Muted, Screen, Section } from '@/components/ui';
import { messageFor } from '@/lib/api/errors';
import { useFaq, useTickets } from '@/lib/api/help';
import { date } from '@/lib/format';
import { fonts, palette, space } from '@/theme/tokens';

/** FAQ (FaqEntry · M3), chamados com protocolo e WhatsApp do operador. */
export default function Help() {
  const [open, setOpen] = useState<string | null>(null);
  const faq = useFaq();
  const tickets = useTickets();
  const whatsappUrl = faq.data?.meta.whatsappUrl ?? null;
  const items = tickets.data ?? [];

  return (
    <Screen
      edges={['bottom']}
      onRefresh={() => Promise.all([faq.refetch(), tickets.refetch()])}>
      <View style={styles.actions}>
        <Button label="Novo chamado" icon="add" variant="dark" href="/ajuda/novo" style={{ flex: 1 }} />
        {whatsappUrl && (
          <Button label="WhatsApp" icon="logo-whatsapp" variant="outline" style={{ flex: 1 }} onPress={() => Linking.openURL(whatsappUrl)} />
        )}
      </View>

      <Section title="Seus chamados">
        <Card style={{ paddingVertical: space.sm, gap: 0 }}>
          {tickets.isPending ? (
            <LoadingState />
          ) : tickets.isError ? (
            <ErrorState message={messageFor(tickets.error)} onRetry={() => tickets.refetch()} />
          ) : items.length === 0 ? (
            <Muted style={{ paddingVertical: space.md }}>Você ainda não abriu chamados.</Muted>
          ) : (
            items.map((t) => {
              const st = ticketStatus[t.status];
              return (
                <ListRow
                  key={t.id}
                  title={t.subject}
                  subtitle={`Protocolo ${t.protocol} · ${date(t.createdAt)}`}
                  right={<Badge label={st.label} tone={st.tone} />}
                  href={`/ajuda/${t.id}`}
                />
              );
            })
          )}
          {tickets.hasNextPage && (
            <Button
              label={tickets.isFetchingNextPage ? 'Carregando…' : 'Ver mais'}
              variant="ghost"
              disabled={tickets.isFetchingNextPage}
              onPress={() => tickets.fetchNextPage()}
            />
          )}
        </Card>
      </Section>

      <Section title="Perguntas frequentes">
        <Card style={{ gap: 0 }}>
          {faq.isPending ? (
            <LoadingState />
          ) : faq.isError ? (
            <ErrorState message={messageFor(faq.error)} onRetry={() => faq.refetch()} />
          ) : faq.data.data.length === 0 ? (
            <EmptyState icon="help-circle-outline" title="Sem perguntas por aqui" text="Abra um chamado que o operador responde." />
          ) : (
            faq.data.data.map((f, i) => (
              <View key={f.id}>
                {i > 0 && <Divider />}
                <Pressable onPress={() => setOpen(open === f.id ? null : f.id)} style={styles.q} accessibilityRole="button">
                  <Text style={styles.qText}>{f.question}</Text>
                  <Ionicons name={open === f.id ? 'remove' : 'add'} size={20} color={palette.slate} />
                </Pressable>
                {open === f.id && <Muted style={{ paddingBottom: space.md }}>{f.answer}</Muted>}
              </View>
            ))
          )}
        </Card>
      </Section>
      <Muted style={{ textAlign: 'center' }}>Atendimento do operador · o prazo de resposta aparece em cada chamado</Muted>
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.sm },
  q: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  qText: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 15, color: palette.ink },
});
