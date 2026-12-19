import { money } from '@/lib/format';

import { isApiError } from './client';

const waitText = (sec: unknown) => {
  const s = Number(sec);
  if (!Number.isFinite(s) || s <= 0) return 'alguns instantes';
  return s < 60 ? `${Math.ceil(s)} s` : `${Math.ceil(s / 60)} min`;
};

const cents = (v: unknown) => (v !== undefined && v !== null && Number.isFinite(Number(v)) ? money(Number(v)) : null);

const connectorNames: Record<string, string> = {
  CCS2: 'carga rápida · CCS2',
  TYPE2: 'carga lenta · Tipo 2',
  CHADEMO: 'carga rápida · CHAdeMO',
  GBT: 'carga rápida · GB/T',
};

/**
 * Mensagem em pt-BR para mostrar ao motorista.
 * `context: 'otp'` trata 404 como código inexistente (desafio expirado ou de outra conta).
 */
export function messageFor(err: unknown, context?: 'otp'): string {
  if (!isApiError(err)) return 'Algo deu errado. Tente de novo.';
  const x = err.extra;
  switch (err.code) {
    case 'network':
      return 'Sem conexão com o servidor. Confira sua internet e tente de novo.';
    case 'invalid_credentials':
      return 'E-mail, celular ou senha incorretos.';
    case 'account_blocked':
      return 'Sua conta está bloqueada. Fale com o suporte do operador.';
    case 'rate_limited':
      return `Muitas tentativas. Tente de novo em ${waitText(x.retryAfterSec)}.`;
    case 'otp_invalid': {
      const left = Number(x.remainingAttempts);
      return Number.isFinite(left)
        ? `Código incorreto. ${left === 1 ? 'Resta 1 tentativa' : `Restam ${left} tentativas`}.`
        : 'Código incorreto.';
    }
    case 'otp_expired':
      return 'Código expirado. Peça um novo.';
    case 'factor_locked':
      return 'Código bloqueado após cinco erros. Peça um novo código.';
    case 'not_found':
      return context === 'otp' ? 'Código não encontrado. Peça um novo código.' : err.message;
    case 'duplicate_document': {
      const names: Record<string, string> = { cpf: 'Este CPF', email: 'Este e-mail', phone: 'Este celular' };
      return `${names[String(x.field)] ?? 'Este dado'} já está cadastrado. Entre com sua conta ou use outro.`;
    }
    case 'invalid_refresh':
      return 'Sua sessão expirou. Entre novamente.';
    case 'validation_error':
      return 'Confira os dados informados.';
    case 'step_up_required':
      return 'Confirme o código enviado para continuar.';
    case 'reauth_required':
      return 'Senha incorreta.';
    case 'profile_incomplete':
      return 'Complete CPF, celular e o aceite dos termos para continuar.';
    // Carteira
    case 'wallet_closed':
      return x.closedReason ? `Carteira fechada: ${String(x.closedReason)}.` : 'Sua carteira ainda não está liberada.';
    case 'insufficient_balance': {
      const required = cents(x.requiredCents);
      const available = cents(x.availableCents);
      if (required && available) return `Saldo insuficiente: o mínimo para iniciar é ${required} e você tem ${available}.`;
      return 'Saldo insuficiente.';
    }
    case 'coupon_invalid':
      return 'Cupom inválido ou fora da validade.';
    case 'coupon_exhausted':
      return 'Este cupom já atingiu o limite de usos.';
    case 'coupon_already_redeemed':
      return 'Você já usou este cupom.';
    case 'card_declined':
      return 'O cartão foi recusado.';
    case 'cards_limit':
      return 'Você já tem o máximo de 5 cartões.';
    case 'upstream_error':
      return context === 'otp'
        ? 'Não foi possível conferir o código agora. Tente de novo em instantes.'
        : 'O serviço de pagamento não respondeu. Tente de novo em instantes.';
    case 'phone_required':
      return 'Cadastre um celular para entrar neste aparelho. Entre pela sua conta social e complete o perfil.';
    case 'idempotency_in_progress':
      return 'Sua solicitação ainda está sendo processada. Aguarde um instante.';
    // Recarga
    case 'connector_unavailable':
      return 'Este conector não está livre agora.';
    case 'incompatible_connector': {
      const c = connectorNames[String(x.connectorStandard)] ?? String(x.connectorStandard ?? '');
      return c ? `Seu veículo não aceita este conector (${c}).` : 'Seu veículo não aceita este conector.';
    }
    case 'vehicle_required':
      return 'Cadastre um veículo antes de recarregar.';
    case 'soc_already_set':
      return 'O % inicial da bateria já foi informado.';
    case 'session_finished':
      return 'Esta recarga já terminou.';
    case 'private_station':
      return 'Esta estação é exclusiva para moradores. Use o QR do carregador para recarregar.';
    case 'billing_not_supported':
      return 'Este carregador ainda não aceita recarga pelo app.';
    case 'membership_not_required':
      return 'Este endereço não precisa de aprovação de morador.';
    // Conta
    case 'fipe_not_found':
      return 'Esse veículo não está no catálogo FIPE.';
    case 'fipe_quota_exceeded':
      return 'A consulta à Tabela FIPE atingiu o limite de hoje. Tente de novo mais tarde.';
    case 'payload_too_large':
      return 'Arquivo acima do limite de 10 MB.';
    default:
      // active_session_exists, forbidden, *_limit, not_available…: o texto da API já é para o motorista.
      return err.status >= 500 ? 'O servidor está indisponível. Tente em instantes.' : err.message;
  }
}

/** Erros de validação da API por campo ({ field, message }). */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!isApiError(err, 'validation_error') || !Array.isArray(err.extra.errors)) return {};
  const out: Record<string, string> = {};
  for (const i of err.extra.errors as { field: string; message: string }[]) out[i.field] ??= i.message;
  return out;
}
