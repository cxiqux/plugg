/**
 * Erro da API (application/problem+json com `code`) e mensagem em português para a equipe do operador.
 * Códigos: docs/integracao-management-api.md. Sem mensagem própria, vale o `detail` da API.
 */
import { dateTime, money } from './format';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const isApiError = (e: unknown, code?: string): e is ApiError =>
  e instanceof ApiError && (code === undefined || e.code === code);

const cents = (v: unknown) => (v !== undefined && v !== null && Number.isFinite(Number(v)) ? money(Number(v)) : null);

/** Mensagem para mostrar na tela. */
export function messageFor(err: unknown): string {
  if (!isApiError(err)) return 'Algo deu errado. Tente de novo.';
  const x = err.extra;
  switch (err.code) {
    case 'network':
      return 'Sem conexão com o servidor. Confira a internet e tente de novo.';
    case 'timeout':
      return 'O servidor demorou para responder. Tente de novo.';

    // Acesso
    case 'invalid_credentials':
      return 'E-mail, senha ou código do autenticador incorretos.';
    case 'totp_required':
      return 'Informe o código de 6 dígitos do autenticador.';
    case 'account_locked': {
      const until = typeof x.lockedUntil === 'string' ? dateTime(x.lockedUntil) : null;
      return until
        ? `Acesso bloqueado depois de 5 tentativas erradas. Tente de novo depois de ${until}.`
        : 'Acesso bloqueado depois de 5 tentativas erradas. Tente de novo em 15 minutos.';
    }
    case 'network_selection_required':
      return 'Este e-mail existe em mais de uma rede. Escolha a rede para entrar.';
    case 'enrollment_expired':
      return 'O cadastro do autenticador expirou. Entre de novo para recomeçar.';
    case 'invite_invalid':
      return 'Convite inválido, expirado ou já usado. Peça um convite novo a quem administra a rede.';
    case 'reset_invalid':
      return 'Link de redefinição inválido, expirado ou já usado. Peça um link novo em "Esqueci minha senha".';
    case 'app_only':
      return 'Seu acesso é pelo app RecarPlug Gestão, no celular. Entre lá com o mesmo e-mail e senha.';
    case 'client_account':
      return 'Esta conta é de um cliente. Entre pelo portal Gestão com o mesmo e-mail e senha.';
    case 'team_account':
      return 'Esta conta é da equipe RecarPlug. Entre pelo portal interno com o mesmo e-mail e senha.';
    case 'session_expired':
      return 'Sua sessão expirou. Entre novamente.';
    case 'unauthorized':
      return err.message && err.message !== 'Não autenticado' ? `${err.message}. Entre novamente.` : 'Sua sessão expirou. Entre novamente.';
    case 'forbidden':
      return err.message && err.message !== 'Acesso negado' ? err.message : 'Seu perfil não tem permissão para isso.';
    case 'out_of_scope':
      return 'Esta estação está fora do seu escopo.';

    // Estorno
    case 'refund_above_limit': {
      const limit = cents(x.limitCents);
      return limit
        ? `Estorno acima da sua alçada de ${limit}. Peça a um dono ou admin para estornar.`
        : 'Estorno acima da sua alçada. Peça a um dono ou admin para estornar.';
    }
    case 'refund_above_session': {
      const max = cents(x.maxCents);
      return max ? `O valor passa do que ainda dá para estornar nesta sessão (${max}).` : 'O valor passa do que ainda dá para estornar nesta sessão.';
    }
    case 'session_not_finished':
      return 'Só dá para estornar sessão encerrada.';
    case 'refund_window_expired':
      return 'Passou o prazo de estorno desta sessão (política do operador).';
    case 'refund_duplicate':
      return 'Este estorno já foi feito.';
    case 'card_not_captured':
      return 'O pagamento com cartão ainda não foi capturado; não há o que estornar.';

    // Rede e tarifa
    case 'no_active_tariff':
      return 'Não há tarifa vigente para esta estação e este tipo de corrente. Publique uma tarifa antes de cadastrar o carregador.';
    case 'duplicate_ocpp_id':
      return 'Já existe um carregador com esse ChargeBoxId.';
    case 'duplicate_connector':
      return 'Este carregador já tem um conector com esse número OCPP.';
    case 'duplicate_public_code':
      return 'Este código público já está em uso em outro conector.';
    case 'duplicate_qr_code':
      // O QR é montado a partir do código público: repetir o código repete o QR.
      return 'Este código público já está em uso em outro conector.';
    case 'duplicate_domain':
      return err.message || 'Domínio já em uso por outra rede.';
    case 'connector_in_use':
      return 'Conector com recargas no histórico não pode ser removido. Use o comando "Indisponibilizar".';
    case 'tariff_not_draft':
      return 'Esta tarifa não está mais em rascunho.';
    case 'tariff_not_pending':
      return 'Esta tarifa já está em vigor ou não existe mais.';
    case 'tariff_valid_from_past':
      return 'A vigência já passou. Crie outra tarifa com vigência futura.';

    // Operação
    case 'alert_resolved':
      return 'Este alerta já foi resolvido.';
    case 'no_active_session':
      return 'Não há sessão em andamento neste carregador.';
    case 'session_not_active':
      return 'A sessão não está mais em andamento.';
    case 'command_pending':
      return 'O comando anterior ainda espera a resposta do carregador.';
    case 'command_succeeded':
      return 'O carregador já aceitou este comando.';

    // Atendimento e cadastro
    case 'same_status':
      return 'O chamado já está neste status.';
    case 'already_blocked':
      return 'O motorista já está bloqueado.';
    case 'not_blocked':
      return 'O motorista não está bloqueado.';
    case 'driver_deleted':
      return 'A conta deste motorista foi excluída.';
    case 'duplicate_email':
      return 'Já existe um usuário com esse e-mail nesta rede.';
    case 'invite_pending':
      return 'A pessoa ainda não aceitou o convite.';
    case 'item_not_open':
      return 'Esta divergência já foi tratada.';
    case 'day_not_over':
      return 'Só dá para fechar dias que já terminaram.';

    // Clientes RecarPlug e moradores
    case 'duplicate_doc':
      return 'Este CPF ou CNPJ já está cadastrado em outro cliente.';
    case 'default_client':
      return 'O cliente padrão da rede não pode ser suspenso nem encerrado.';
    case 'bank_account_changed':
      return 'A conta já foi conferida ou trocada por outra pessoa. Recarregue a página.';
    case 'membership_closed':
      return 'Este pedido já foi decidido ou cancelado pelo morador.';

    // Genéricos
    case 'idempotency_conflict':
      return 'Este pedido já foi enviado com outros dados. Recarregue a tela e tente de novo.';
    case 'idempotency_in_progress':
      return 'O pedido anterior ainda está sendo processado. Aguarde um instante.';
    case 'rate_limited':
      return 'Muitas tentativas seguidas. Aguarde um pouco e tente de novo.';
    case 'not_found':
      return 'Registro não encontrado. Ele pode ter sido removido ou estar fora do seu acesso.';
    case 'validation_error': {
      const first = fieldErrorList(err)[0];
      return first ? ptFieldMessage(first.message) : 'Confira os campos destacados.';
    }
    case 'payload_too_large':
      return 'O envio passou do tamanho permitido.';
    default:
      return err.status >= 500 || err.status === 0 ? 'O servidor está indisponível. Tente em instantes.' : err.message;
  }
}

function fieldErrorList(err: ApiError): { field: string; message: string }[] {
  return Array.isArray(err.extra.errors) ? (err.extra.errors as { field: string; message: string }[]) : [];
}

/** Erros de validação por campo ({ field, message }) do 400 validation_error, com o campo em notação de ponto. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!isApiError(err, 'validation_error')) return {};
  const out: Record<string, string> = {};
  for (const i of fieldErrorList(err)) out[i.field] ??= ptFieldMessage(i.message);
  return out;
}

const FIELD_MESSAGES: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^Too small: expected string to have >=(\d+) characters?$/, (m) => (Number(m[1]) <= 1 ? 'Campo obrigatório' : `Use pelo menos ${m[1]} caracteres`)],
  [/^Too big: expected string to have <=(\d+) characters?$/, (m) => `Use no máximo ${m[1]} caracteres`],
  [/^Too (?:big|small): expected string to have exactly (\d+) characters?$/, (m) => `Use exatamente ${m[1]} caracteres`],
  [/^Too small: expected number to be >=?(-?[\d.]+)$/, (m) => `O mínimo é ${m[1]}`],
  [/^Too big: expected number to be <=?(-?[\d.]+)$/, (m) => `O máximo é ${m[1]}`],
  [/^Too small: expected array to have >=(\d+) items?$/, (m) => `Inclua pelo menos ${m[1]}`],
  [/^Too big: expected array to have <=(\d+) items?$/, (m) => `No máximo ${m[1]}`],
  [/^Invalid input: expected \w+, received undefined$/, () => 'Campo obrigatório'],
  [/^Invalid input: expected int\b/, () => 'Use um número inteiro'],
  [/^Invalid input: expected number\b/, () => 'Informe um número'],
  [/^Invalid input: expected date\b/, () => 'Data inválida'],
  [/^Invalid option\b/, () => 'Opção inválida'],
  [/^Invalid URL$/, () => 'Endereço (URL) inválido'],
  [/^Invalid UUID$/, () => 'Identificador inválido'],
  [/^Invalid string: must match pattern\b/, () => 'Formato inválido'],
];

/** A API valida com zod e devolve as mensagens padrão em inglês; as comuns viram português. */
export function ptFieldMessage(message: string): string {
  for (const [re, pt] of FIELD_MESSAGES) {
    const m = re.exec(message);
    if (m) return pt(m);
  }
  return message;
}
