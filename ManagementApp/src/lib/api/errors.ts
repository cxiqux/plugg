/**
 * Erro da API (application/problem+json com `code`) e mensagem em português para a equipe.
 * Mesmos textos de `Gestao/packages/core/src/errors.ts`, só com os códigos que o app encontra.
 */
import { dateTime, money } from '@/lib/format';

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
    case 'session_expired':
      return 'Sua sessão expirou. Entre novamente.';
    case 'unauthorized':
      return 'Sua sessão expirou. Entre novamente.';
    case 'forbidden':
      return err.message && err.message !== 'Acesso negado' ? err.message : 'Seu perfil não tem permissão para isso.';
    case 'out_of_scope':
      return 'Esta estação está fora do seu escopo.';

    case 'refund_above_limit': {
      const limit = cents(x.limitCents);
      return limit
        ? `Estorno acima da sua alçada de ${limit}. Peça a um dono para estornar.`
        : 'Estorno acima da sua alçada. Peça a um dono para estornar.';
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

    case 'alert_resolved':
      return 'Este alerta já foi resolvido.';
    case 'membership_closed':
      return 'Este pedido já foi decidido ou cancelado pelo morador.';
    case 'no_active_session':
      return 'Não há sessão em andamento neste carregador.';
    case 'session_not_active':
      return 'A sessão não está mais em andamento.';
    case 'command_pending':
      return 'O comando anterior ainda espera a resposta do carregador.';

    case 'idempotency_conflict':
      return 'Este pedido já foi enviado com outros dados. Feche e tente de novo.';
    case 'idempotency_in_progress':
      return 'O pedido anterior ainda está sendo processado. Aguarde um instante.';
    case 'rate_limited':
      return 'Muitas tentativas seguidas. Aguarde um pouco e tente de novo.';
    case 'not_found':
      return 'Registro não encontrado. Ele pode ter sido removido ou estar fora do seu acesso.';
    case 'validation_error': {
      const first = Array.isArray(x.errors) ? (x.errors as { message: string }[])[0] : undefined;
      return first?.message ?? 'Confira os campos destacados.';
    }
    default:
      return err.status >= 500 || err.status === 0 ? 'O servidor está indisponível. Tente em instantes.' : err.message;
  }
}
