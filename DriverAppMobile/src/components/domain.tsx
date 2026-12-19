import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type {
  ConnectorStandard,
  ConnectorStatus,
  LedgerKind,
  PlaceKind,
  SessionState,
  TicketCategory,
  TicketStatus,
} from '@/lib/api/types';
import { fonts, palette, radius } from '@/theme/tokens';

import { Badge, type IconName, type Tone } from './ui';

/** Selo da estação privada (condomínio): só morador aprovado vê no mapa; pelo QR, qualquer um recarrega. */
export function CondoBadge({ access }: { access?: 'public' | 'private' }) {
  return access === 'private' ? <Badge label="Condomínio" tone="info" /> : null;
}

export const connectorStatus: Record<ConnectorStatus, { label: string; tone: Tone }> = {
  available: { label: 'Livre', tone: 'success' },
  // OCPP 1.6: o motorista plugou antes de iniciar; continua livre para começar.
  preparing: { label: 'Livre', tone: 'success' },
  charging: { label: 'Carregando', tone: 'info' },
  suspended_ev: { label: 'Em uso', tone: 'warning' },
  suspended_evse: { label: 'Em uso', tone: 'warning' },
  finishing: { label: 'Finalizando', tone: 'warning' },
  reserved: { label: 'Reservado', tone: 'neutral' },
  unavailable: { label: 'Indisponível', tone: 'neutral' },
  faulted: { label: 'Com falha', tone: 'danger' },
};

/** Nome técnico do padrão do conector: fica em segundo plano, para quem conhece. */
export const connectorLabel: Record<ConnectorStandard, string> = {
  CCS2: 'CCS2',
  TYPE2: 'Tipo 2',
  CHADEMO: 'CHAdeMO',
  GBT: 'GB/T',
};

/** O que o motorista entende do conector: a velocidade da carga. */
export const connectorSpeed: Record<ConnectorStandard, string> = {
  CCS2: 'Carga rápida',
  TYPE2: 'Carga lenta',
  CHADEMO: 'Carga rápida',
  GBT: 'Carga rápida',
};

/** "Carga rápida (CCS2)". */
export const connectorName = (s: ConnectorStandard) => `${connectorSpeed[s]} (${connectorLabel[s]})`;

/** O que o veículo aceita, conforme a resposta do cadastro ("Seu carro aceita carga rápida?"). */
export const vehicleCharge: Record<ConnectorStandard, string> = {
  CCS2: 'Aceita carga rápida',
  TYPE2: 'Só carga lenta',
  // Não são mais oferecidos no cadastro, mas podem existir em veículos antigos.
  CHADEMO: 'Aceita carga rápida',
  GBT: 'Aceita carga rápida',
};

export function ConnectorBadge({ status }: { status: ConnectorStatus }) {
  const s = connectorStatus[status];
  return <Badge label={s.label} tone={s.tone} />;
}

export const sessionState: Record<SessionState, { label: string; tone: Tone }> = {
  authorizing: { label: 'Autorizando', tone: 'info' },
  charging: { label: 'Carregando', tone: 'info' },
  stopping: { label: 'Encerrando', tone: 'warning' },
  completed: { label: 'Concluída', tone: 'success' },
  failed: { label: 'Falha', tone: 'danger' },
};

export const ticketStatus: Record<TicketStatus, { label: string; tone: Tone }> = {
  open: { label: 'Aberto', tone: 'info' },
  pending_operator: { label: 'Em análise', tone: 'warning' },
  pending_n2: { label: 'Com especialista', tone: 'warning' },
  closed: { label: 'Encerrado', tone: 'success' },
};

export const ticketCategory: Record<TicketCategory, string> = {
  dispute: 'Contestar recarga',
  charger_defect: 'Problema no carregador',
  account: 'Conta e pagamento',
  other: 'Outro assunto',
};

/**
 * Assuntos que o motorista escolhe em cada tipo de chamado (não há texto livre no assunto).
 * O texto escolhido vai como `subject` em POST /v1/tickets e aparece assim para o operador.
 */
export const ticketSubjects: Record<TicketCategory, string[]> = {
  dispute: [
    'Valor cobrado errado',
    'Cobrança de ociosidade',
    'Energia (kWh) não confere',
    'Cobrança em duplicidade',
    'Cobrado sem a recarga acontecer',
  ],
  charger_defect: [
    'Carregador não inicia a recarga',
    'Recarga parou sozinha',
    'Conector travado no carro',
    'QR code não funciona',
    'Carregador danificado',
  ],
  account: [
    'Resgate de saldo',
    'Pix pago e não creditado',
    'Problema com cartão',
    'Cupom não funcionou',
    'Alterar dados da conta',
    'Excluir minha conta',
  ],
  other: ['Dúvida', 'Sugestão', 'Elogio', 'Reclamação', 'Outro'],
};

export const placeKind: Record<PlaceKind, { label: string; icon: IconName }> = {
  home: { label: 'Casa', icon: 'home' },
  work: { label: 'Trabalho', icon: 'briefcase' },
  gym: { label: 'Academia', icon: 'barbell' },
  other: { label: 'Outro', icon: 'location' },
};

export const ledgerIcon: Record<LedgerKind, IconName> = {
  pix_in: 'arrow-down',
  session_debit: 'flash',
  refund: 'return-down-back',
  promo: 'pricetag',
  idle: 'time',
  withdrawal: 'arrow-up',
  med_block: 'lock-closed',
  med_release: 'lock-open',
  med_return: 'arrow-undo',
};

export function PixMark({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill={palette.pix}
        d="M12 2.5 21.5 12 12 21.5 2.5 12Zm0 4.2L6.7 12l5.3 5.3 5.3-5.3Z"
      />
    </Svg>
  );
}

export function CardBrand({ brand }: { brand: string }) {
  const b = brand.toLowerCase();
  if (b === 'mastercard' || b === 'master') {
    return (
      <View style={styles.brandBox}>
        <View style={[styles.mcDot, { backgroundColor: '#EB001B', left: 6 }]} />
        <View style={[styles.mcDot, { backgroundColor: '#F79E1B', right: 6, opacity: 0.9 }]} />
      </View>
    );
  }
  if (b === 'visa') {
    return (
      <View style={styles.brandBox}>
        <Text style={styles.visa}>VISA</Text>
      </View>
    );
  }
  // Elo, Amex, Hipercard…: nome da bandeira em texto.
  return (
    <View style={styles.brandBox}>
      <Text style={styles.brandText} numberOfLines={1}>
        {brand.slice(0, 6).toUpperCase()}
      </Text>
    </View>
  );
}

export function PlugIcon({ current }: { current: 'ac' | 'dc' }) {
  return (
    <View style={[styles.plug, current === 'dc' && { backgroundColor: palette.ink }]}>
      <Ionicons name="flash" size={16} color={current === 'dc' ? '#C6F432' : palette.ink} />
      <Text style={[styles.plugLabel, current === 'dc' && { color: palette.surface }]}>{current.toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  brandBox: {
    width: 44,
    height: 30,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  visa: { fontFamily: fonts.display, fontSize: 11, color: '#1A1F71', letterSpacing: 1 },
  brandText: { fontFamily: fonts.bodySemi, fontSize: 9, color: palette.ink, letterSpacing: 0.5 },
  mcDot: { position: 'absolute', width: 16, height: 16, borderRadius: 8 },
  plug: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: palette.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plugLabel: { fontFamily: fonts.bodySemi, fontSize: 10, color: palette.ink },
});
