import Ionicons from '@expo/vector-icons/Ionicons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { ticketCategory, ticketSubjects } from '@/components/domain';
import { Banner, Button, Card, Chip, Field, KeyValue, Muted, Screen, Section } from '@/components/ui';
import { useHistory, useLiveSession } from '@/lib/api/charging';
import { fieldErrors, messageFor } from '@/lib/api/errors';
import { createTicket, ticketPresets, uploadAttachment, type TicketPreset } from '@/lib/api/help';
import { qk, queryClient } from '@/lib/api/query';
import type { TicketCategory } from '@/lib/api/types';
import { useWallet } from '@/lib/api/wallet';
import { money } from '@/lib/format';
import { useSessionContext } from '@/lib/session-context';
import { fonts, palette, radius, space } from '@/theme/tokens';

const MAX_ATTACHMENTS = 5;
const MAX_BYTES = 10 * 1024 * 1024;
/** Estações recentes oferecidas em "Qual carregador?". */
const MAX_STATIONS = 6;
/** "Outro carregador": o chamado vai sem estação e fica com a equipe. */
const OTHER_STATION = 'outro';

interface Attachment {
  key: string;
  name: string;
  status: 'uploading' | 'done' | 'error';
  attachmentId?: string;
  error?: string;
}

/**
 * POST /v1/tickets. Tipo e assunto são escolhidos em listas fixas; só o relato é texto livre.
 * A partir do recibo ou da recarga, já vem como contestação com a recarga anexada. Com `assunto`
 * (ex.: `resgate`, da carteira) já vem com tipo e assunto escolhidos (`ticketPresets`).
 * O problema no carregador sem recarga pede "Qual carregador?": as estações das últimas recargas ou
 * "Outro carregador". A estação leva o chamado ao dono dela; sem estação, ele fica com a equipe.
 */
export default function NewTicket() {
  const { sessao, assunto } = useLocalSearchParams<{ sessao?: string; assunto?: string }>();
  const preset = !sessao && assunto && assunto in ticketPresets ? ticketPresets[assunto as TicketPreset] : null;
  const withdrawal = preset === ticketPresets.resgate;
  const categories: TicketCategory[] = sessao ? ['dispute', 'charger_defect', 'account', 'other'] : ['charger_defect', 'account', 'other'];
  const [category, setCategory] = useState<TicketCategory>(sessao ? 'dispute' : (preset?.category ?? 'charger_defect'));
  const [subject, setSubject] = useState<string | null>(preset?.subject ?? null);
  const [station, setStation] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  /** Problema no carregador sem recarga: o motorista diz qual é. */
  const askStation = category === 'charger_defect' && !sessao;

  function pickCategory(c: TicketCategory) {
    if (c === category) return;
    setCategory(c);
    setSubject(null); // os assuntos mudam com o tipo
  }

  async function addFile(file: { uri: string; name: string; type: string; size?: number | null }) {
    if (file.size && file.size > MAX_BYTES) {
      setError('Arquivo acima de 10 MB.');
      return;
    }
    const key = `${file.uri}:${Date.now()}`;
    setAttachments((cur) => [...cur, { key, name: file.name, status: 'uploading' }]);
    try {
      const r = await uploadAttachment({ uri: file.uri, name: file.name, type: file.type });
      setAttachments((cur) => cur.map((a) => (a.key === key ? { ...a, status: 'done', attachmentId: r.attachmentId } : a)));
    } catch (err) {
      const fe = fieldErrors(err);
      setAttachments((cur) => cur.map((a) => (a.key === key ? { ...a, status: 'error', error: fe.file ?? messageFor(err) } : a)));
    }
  }

  async function pickPhoto(fromCamera: boolean) {
    setError(null);
    const permission = fromCamera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError(fromCamera ? 'Permita o uso da câmera para tirar a foto.' : 'Permita o acesso às fotos para anexar.');
      return;
    }
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: 'images',
      quality: 0.7,
      // iOS: entrega JPEG em vez de HEIC (a API aceita só JPEG, PNG e PDF).
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    };
    const result = fromCamera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets[0]) return;
    const a = result.assets[0];
    const type = a.mimeType ?? 'image/jpeg';
    await addFile({ uri: a.uri, name: a.fileName ?? `foto.${type === 'image/png' ? 'png' : 'jpg'}`, type, size: a.fileSize });
  }

  async function pickPdf() {
    setError(null);
    const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
    if (result.canceled || !result.assets[0]) return;
    const d = result.assets[0];
    await addFile({ uri: d.uri, name: d.name, type: d.mimeType ?? 'application/pdf', size: d.size });
  }

  async function send() {
    const e: Record<string, string> = {};
    if (!subject) e.subject = 'Escolha um assunto';
    if (askStation && !station) e.station = 'Escolha o carregador';
    if (body.trim().length < 10) e.body = 'Conte um pouco mais (mínimo de 10 caracteres)';
    setErrors(e);
    setError(null);
    if (Object.keys(e).length || !subject) return;
    if (attachments.some((a) => a.status === 'uploading')) {
      setError('Aguarde o envio dos anexos.');
      return;
    }
    setSending(true);
    try {
      const r = await createTicket({
        category,
        subject,
        body: body.trim(),
        ...(sessao ? { sessionId: sessao } : {}),
        ...(askStation && station && station !== OTHER_STATION ? { stationId: station } : {}),
        attachmentIds: attachments.filter((a) => a.status === 'done' && a.attachmentId).map((a) => a.attachmentId!),
      });
      await queryClient.invalidateQueries({ queryKey: qk.tickets });
      router.replace(`/ajuda/${r.ticketId}`);
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length) setErrors(fe);
      setError(messageFor(err));
    } finally {
      setSending(false);
    }
  }

  const canAttach = attachments.filter((a) => a.status !== 'error').length < MAX_ATTACHMENTS;

  return (
    <Screen edges={['bottom']}>
      {error && <Banner tone="danger" icon="alert-circle" title="Atenção" text={error} />}
      {withdrawal && <WithdrawalNotice />}
      <Section title="Tipo">
        <View style={styles.chips}>
          {categories.map((c) => (
            <Chip key={c} label={ticketCategory[c]} active={category === c} onPress={() => pickCategory(c)} />
          ))}
        </View>
      </Section>

      {sessao && <AttachedSession sessionId={sessao} />}

      {askStation && <StationPicker value={station} onChange={setStation} error={errors.station} />}

      <Section title="Assunto">
        <View style={styles.chips}>
          {ticketSubjects[category].map((s) => (
            <Chip key={s} label={s} active={subject === s} onPress={() => setSubject(s)} />
          ))}
        </View>
        {errors.subject && <Text style={styles.choiceError}>{errors.subject}</Text>}
      </Section>

      <Field
        label="Conte o que aconteceu"
        multiline
        numberOfLines={5}
        style={styles.textarea}
        placeholder={withdrawal ? 'Ex.: quero resgatar todo o meu saldo.' : 'Ex.: fui cobrado pela ociosidade, mas havia fila para sair.'}
        value={body}
        onChangeText={setBody}
        maxLength={5000}
        error={errors.body}
      />

      <Section title="Anexos (opcional)">
        {attachments.map((a) => (
          <View key={a.key} style={styles.attachment}>
            <Ionicons name={a.name.toLowerCase().endsWith('.pdf') ? 'document-text-outline' : 'image-outline'} size={18} color={palette.ink} />
            <View style={{ flex: 1 }}>
              <Text style={styles.attachmentName} numberOfLines={1}>
                {a.name}
              </Text>
              {a.status === 'error' && <Text style={styles.attachmentError}>{a.error}</Text>}
            </View>
            {a.status === 'uploading' ? (
              <ActivityIndicator color={palette.ink} />
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Remover anexo"
                onPress={() => setAttachments((cur) => cur.filter((x) => x.key !== a.key))}>
                <Ionicons name="close-circle" size={20} color={a.status === 'error' ? palette.danger : palette.faint} />
              </Pressable>
            )}
          </View>
        ))}
        {canAttach && (
          <View style={styles.attachButtons}>
            <Button label="Foto" icon="image-outline" variant="outline" onPress={() => pickPhoto(false)} style={{ flex: 1 }} />
            <Button label="Câmera" icon="camera-outline" variant="outline" onPress={() => pickPhoto(true)} style={{ flex: 1 }} />
            <Button label="PDF" icon="document-outline" variant="outline" onPress={pickPdf} style={{ flex: 1 }} />
          </View>
        )}
        <Muted>Até 5 arquivos JPEG, PNG ou PDF, de até 10 MB cada.</Muted>
      </Section>

      <Button label={sending ? 'Enviando…' : 'Enviar chamado'} disabled={sending} onPress={send} />
      <Muted style={{ textAlign: 'center' }}>Você recebe um protocolo e o prazo de resposta do operador.</Muted>
    </Screen>
  );
}

/** "Qual carregador?": estações das últimas recargas, sem repetir, e "Outro carregador". */
function StationPicker({ value, onChange, error }: { value: string | null; onChange: (v: string) => void; error?: string }) {
  const history = useHistory();
  const stations: { id: string; name: string }[] = [];
  for (const h of history.data ?? []) {
    if (stations.length >= MAX_STATIONS) break;
    if (!stations.some((s) => s.id === h.stationId)) stations.push({ id: h.stationId, name: h.stationName });
  }
  return (
    <Section title="Qual carregador?">
      {history.isPending ? (
        <ActivityIndicator color={palette.ink} />
      ) : (
        <View style={styles.chips}>
          {stations.map((s) => (
            <Chip key={s.id} label={s.name} active={value === s.id} onPress={() => onChange(s.id)} />
          ))}
          <Chip label="Outro carregador" active={value === OTHER_STATION} onPress={() => onChange(OTHER_STATION)} />
        </View>
      )}
      {error && <Text style={styles.choiceError}>{error}</Text>}
      <Muted>
        {value === OTHER_STATION
          ? 'Diga no relato onde fica o carregador. O atendimento RecarPlug recebe o chamado.'
          : 'As estações das suas últimas recargas. O chamado vai para quem cuida da estação.'}
      </Muted>
    </Section>
  );
}

/** Como funciona o resgate pedido por chamado, com o saldo disponível agora. */
function WithdrawalNotice() {
  const wallet = useWallet();
  const available = wallet.data ? ` Saldo disponível agora: ${money(wallet.data.availableCents)}.` : '';
  return (
    <Banner
      tone="neutral"
      icon="arrow-up-circle"
      title="Resgate de saldo"
      text={`Diga quanto quer resgatar. A administração analisa o pedido e devolve o valor para a conta de origem do Pix. Crédito de cupom não é resgatável.${available}`}
    />
  );
}

/** Recarga anexada à contestação. */
function AttachedSession({ sessionId }: { sessionId: string }) {
  const ctx = useSessionContext(sessionId);
  const live = useLiveSession(sessionId);
  return (
    <Section title="Recarga anexada">
      <Card>
        <KeyValue label={ctx.data?.stationName ?? 'Recarga'} value={live.data ? money(live.data.amountCents) : '—'} />
        <Muted>O recibo vai junto com o chamado.</Muted>
      </Card>
    </Section>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  textarea: {
    minHeight: 120,
    paddingTop: space.md,
    textAlignVertical: 'top',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    paddingHorizontal: space.lg,
    fontFamily: fonts.body,
    fontSize: 16,
    color: palette.ink,
  },
  attachment: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.line,
  },
  attachmentName: { fontFamily: fonts.bodyMedium, fontSize: 14, color: palette.ink },
  attachmentError: { fontFamily: fonts.body, fontSize: 12, color: palette.danger },
  choiceError: { fontFamily: fonts.body, fontSize: 13, color: palette.danger },
  attachButtons: { flexDirection: 'row', gap: space.sm },
});
