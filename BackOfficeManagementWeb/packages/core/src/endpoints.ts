/**
 * Uma função tipada por rota da ManagementAPI usada pelo portal.
 * Login, /me e a visão ao vivo da estação ficam em /v1/operator; o resto em /v1/manage.
 * Formatos e erros: docs/integracao-management-api.md.
 */
import { newIdempotencyKey, type ApiClient } from './client';
import type {
  Alert,
  AlertSeverity,
  AlertStatus,
  AuditEntry,
  AuthSession,
  BankAccountInput,
  Branding,
  BrandingInput,
  ChargerCreated,
  ChargerInput,
  ChargerWithConnectors,
  Client,
  ClientBankAccount,
  ClientDetail,
  ClientInput,
  ClientPatch,
  ClientPayout,
  ClientStatement,
  ClientStatus,
  ClientTerms,
  ClientTermsInput,
  ClientType,
  Command,
  CommandAccepted,
  CommandInput,
  DailyFinance,
  Dashboard,
  DriverDetail,
  DriverDocument,
  DriverStatus,
  DriverSummary,
  DriverWallet,
  Enrollment,
  ExportAuditEntry,
  ExportReport,
  IsoDate,
  IsoDateTime,
  LoginResponse,
  Me,
  Membership,
  MembershipAction,
  MembershipPage,
  MembershipStatus,
  Monitor,
  NetworkOverview,
  OcppLogEntry,
  OperatorUser,
  Page,
  Payouts,
  Policies,
  ReconciliationItem,
  ReconciliationStatus,
  RefundInput,
  RefundResult,
  Session,
  SessionDetail,
  SessionState,
  Station,
  StationDetail,
  StationInput,
  StationLive,
  StationMapItem,
  Tariff,
  TariffInput,
  TariffStatus,
  TicketCategory,
  TicketDetail,
  TicketPatch,
  TicketRoute,
  TicketStatus,
  Ticket,
  UserInvite,
  UserInvited,
  UserPatch,
  Uuid,
} from './types';

const OP = '/v1/operator';
const M = '/v1/manage';

export type ManagementApi = ReturnType<typeof createManagementApi>;

export function createManagementApi(client: ApiClient) {
  const r = client.request;

  return {
    auth: {
      /** `network` escolhe a rede quando o e-mail existe em mais de uma (409 network_selection_required). */
      login: (input: { email: string; password: string; totp?: string; network?: string }) =>
        r<LoginResponse>(`${OP}/auth/login`, { method: 'POST', auth: false, body: input }),
      /** Conclui o cadastro do autenticador e já devolve a sessão. */
      confirmTotp: (input: { enrollmentToken: string; totp: string }) =>
        r<AuthSession>(`${OP}/auth/totp/confirm`, { method: 'POST', auth: false, body: input }),
      /** Convite: define a senha (≥ 10) e devolve o cadastro do autenticador. */
      acceptInvite: (input: { token: string; password: string }) =>
        r<Enrollment>(`${OP}/auth/invites/accept`, { method: 'POST', auth: false, body: input }),
      /** Esqueci minha senha: sempre 202 (não revela se o e-mail existe). O link chega por e-mail. */
      forgotPassword: (input: { email: string; network?: string }) =>
        r<{ ok: true }>(`${OP}/auth/password/forgot`, { method: 'POST', auth: false, body: input }),
      /** Nova senha (≥ 10) com o token do link do e-mail. Derruba as sessões; o 2FA continua. */
      resetPassword: (input: { token: string; password: string }) =>
        r<void>(`${OP}/auth/password/reset`, { method: 'POST', auth: false, body: input }),
      /** Revoga a família do refresh. Recebe o access token porque a sessão local já foi limpa. */
      logout: (accessToken: string) => r<void>(`${OP}/auth/logout`, { method: 'POST', token: accessToken }),
      refresh: client.refresh,
    },

    me: () => r<Me>(`${OP}/me`),

    stations: {
      list: () => r<Page<Station>>(`${M}/stations`),
      map: () => r<Page<StationMapItem>>(`${M}/map`),
      get: (id: Uuid) => r<StationDetail>(`${M}/stations/${id}`),
      create: (input: StationInput) => r<Station>(`${M}/stations`, { method: 'POST', body: input }),
      update: (id: Uuid, input: Partial<StationInput>) => r<Station>(`${M}/stations/${id}`, { method: 'PATCH', body: input }),
      /** Visão ao vivo do app de gestão (conectores com sessão e totais do dia). */
      live: (id: Uuid) => r<StationLive>(`${OP}/stations/${id}/live`),
    },

    chargers: {
      get: (id: Uuid) => r<ChargerWithConnectors>(`${M}/chargers/${id}`),
      create: (input: ChargerInput) => r<ChargerCreated>(`${M}/chargers`, { method: 'POST', body: input }),
      /** 202: acompanhe com `commands.get` até `ocppResult` sair de null. */
      command: (chargerId: Uuid, input: CommandInput) =>
        r<CommandAccepted>(`${M}/chargers/${chargerId}/commands`, { method: 'POST', body: input }),
      commands: (chargerId: Uuid, q: { cursor?: string | null; limit?: number } = {}) =>
        r<Page<Command>>(`${M}/chargers/${chargerId}/commands`, { query: q }),
    },

    commands: {
      get: (id: Uuid) => r<Command>(`${M}/commands/${id}`),
    },

    connectors: {
      /** QR com a marca da rede. A rota exige Bearer: a tela mostra o SVG por blob URL. */
      async qrSvg(id: Uuid): Promise<Blob> {
        const res = await r<Response>(`${M}/connectors/${id}/qr.svg`, { raw: true, headers: { Accept: 'image/svg+xml' } });
        return res.blob();
      },
    },

    tariffs: {
      list: (q: { status?: TariffStatus; stationId?: Uuid } = {}) => r<Page<Tariff>>(`${M}/tariffs`, { query: q }),
      get: (id: Uuid) => r<Tariff>(`${M}/tariffs/${id}`),
      create: (input: TariffInput) => r<Tariff>(`${M}/tariffs`, { method: 'POST', body: input }),
      approve: (id: Uuid) => r<Tariff>(`${M}/tariffs/${id}/approve`, { method: 'POST' }),
      reject: (id: Uuid, reason: string) => r<Tariff>(`${M}/tariffs/${id}/reject`, { method: 'POST', body: { reason } }),
    },

    /** Hoje e agora na rede do escopo (mesma rota da tela inicial do app de gestão). */
    overview: () => r<NetworkOverview>(`${OP}/overview`),

    /** Período em dias de São Paulo (até 93); padrão hoje. */
    dashboard: (q: { from?: IsoDate; to?: IsoDate; stationId?: Uuid } = {}) => r<Dashboard>(`${M}/dashboard`, { query: q }),

    monitor: (q: { stationId?: Uuid } = {}) => r<Monitor>(`${M}/monitor`, { query: q }),

    alerts: {
      list: (q: { status?: AlertStatus | 'active'; severity?: AlertSeverity; stationId?: Uuid; limit?: number } = {}) =>
        r<Page<Alert>>(`${M}/alerts`, { query: q }),
      assume: (id: Uuid) => r<Alert>(`${M}/alerts/${id}/assume`, { method: 'POST' }),
      resolve: (id: Uuid, note: string) => r<Alert>(`${M}/alerts/${id}/resolve`, { method: 'POST', body: { note } }),
    },

    sessions: {
      /** `from` e `to` são instantes (use spDayStart/spDayEnd para dias de São Paulo). */
      list: (
        q: {
          stationId?: Uuid;
          connectorId?: Uuid;
          driverId?: Uuid;
          state?: SessionState | 'active';
          from?: IsoDateTime;
          to?: IsoDateTime;
          cursor?: string | null;
          limit?: number;
        } = {},
      ) => r<Page<Session>>(`${M}/sessions`, { query: q }),
      get: (id: Uuid) => r<SessionDetail>(`${M}/sessions/${id}`),
      /** Uma chave por intenção de estorno: repetir o envio com a mesma chave não estorna duas vezes. */
      refund: (id: Uuid, input: RefundInput, idempotencyKey: string = newIdempotencyKey()) =>
        r<RefundResult>(`${M}/sessions/${id}/refunds`, {
          method: 'POST',
          body: input,
          headers: { 'Idempotency-Key': idempotencyKey },
        }),
    },

    /** Log OCPP de um carregador (padrão: últimas 24 h; até 500 mensagens). */
    ocppLogs: (q: { chargerId: Uuid; from?: IsoDateTime; to?: IsoDateTime; action?: string; limit?: number }) =>
      r<Page<OcppLogEntry>>(`${M}/ocpp-logs`, { query: q }),

    drivers: {
      list: (q: { q?: string; status?: DriverStatus; cursor?: string | null; limit?: number } = {}) =>
        r<Page<DriverSummary>>(`${M}/drivers`, { query: q }),
      get: (id: Uuid) => r<DriverDetail>(`${M}/drivers/${id}`),
      wallet: (id: Uuid, q: { cursor?: string | null; limit?: number } = {}) =>
        r<DriverWallet>(`${M}/drivers/${id}/wallet`, { query: q }),
      /** Documento completo: só dono e admin, sempre com motivo e auditado. */
      document: (id: Uuid, reason: string) => r<DriverDocument>(`${M}/drivers/${id}/document`, { query: { reason } }),
      block: (id: Uuid, reason: string) =>
        r<{ id: Uuid; status: DriverStatus }>(`${M}/drivers/${id}/block`, { method: 'POST', body: { reason } }),
      unblock: (id: Uuid, reason: string) =>
        r<{ id: Uuid; status: DriverStatus }>(`${M}/drivers/${id}/unblock`, { method: 'POST', body: { reason } }),
    },

    /** Clientes RecarPlug, os donos das estações: cadastro, termos, conta do repasse e extrato. */
    clients: {
      types: () => r<Page<ClientType>>(`${M}/client-types`),
      list: (q: { type?: string; status?: ClientStatus; parentId?: Uuid; q?: string; cursor?: string | null; limit?: number } = {}) =>
        r<Page<Client>>(`${M}/clients`, { query: q }),
      get: (id: Uuid) => r<ClientDetail>(`${M}/clients/${id}`),
      create: (input: ClientInput) => r<Client>(`${M}/clients`, { method: 'POST', body: input }),
      update: (id: Uuid, patch: ClientPatch) => r<Client>(`${M}/clients/${id}`, { method: 'PATCH', body: patch }),
      /** Vale das próximas recargas em diante. */
      setTerms: (id: Uuid, terms: ClientTermsInput, reason: string) =>
        r<ClientTerms>(`${M}/clients/${id}/terms`, { method: 'PUT', body: { ...terms, reason } }),
      /** Troca a conta do repasse; a nova só recebe depois de conferida. */
      setBankAccount: (id: Uuid, input: BankAccountInput) => r<ClientBankAccount>(`${M}/clients/${id}/bank-account`, { method: 'PUT', body: input }),
      verifyBankAccount: (id: Uuid, accountId: Uuid, reason: string) =>
        r<ClientBankAccount>(`${M}/clients/${id}/bank-account/verify`, { method: 'POST', body: { accountId, reason } }),
      statement: (id: Uuid, q: { from: IsoDate; to: IsoDate; cursor?: string | null; limit?: number }) =>
        r<ClientStatement>(`${M}/clients/${id}/statement`, { query: q }),
      payouts: (id: Uuid) => r<Page<ClientPayout>>(`${M}/clients/${id}/payouts`),
    },

    /** Moradores de condomínio: pedidos feitos no app do motorista. `closed` = recusado, removido ou cancelado. */
    memberships: {
      list: (q: { status?: MembershipStatus | 'closed'; clientId?: Uuid; cursor?: string | null; limit?: number } = {}) =>
        r<MembershipPage>(`${M}/memberships`, { query: q }),
      /** Recusar e remover pedem motivo (≥ 8); o motorista lê no aviso do app. */
      decide: (id: Uuid, action: MembershipAction, reason?: string) =>
        r<Membership>(`${M}/memberships/${id}/${action}`, { method: 'POST', body: reason ? { reason } : {} }),
    },

    tickets: {
      list: (
        q: {
          status?: TicketStatus | 'active';
          category?: TicketCategory;
          slaBreached?: boolean;
          routedTo?: TicketRoute;
          clientId?: Uuid;
          cursor?: string | null;
          limit?: number;
        } = {},
      ) => r<Page<Ticket>>(`${M}/tickets`, { query: q }),
      get: (id: Uuid) => r<TicketDetail>(`${M}/tickets/${id}`),
      update: (id: Uuid, patch: TicketPatch) =>
        r<{ id: Uuid; status: TicketStatus }>(`${M}/tickets/${id}`, { method: 'PATCH', body: patch }),
      addNote: (id: Uuid, note: string) =>
        r<{ id: Uuid; kind: 'note'; note: string }>(`${M}/tickets/${id}/notes`, { method: 'POST', body: { note } }),
    },

    finance: {
      daily: (date?: IsoDate) => r<DailyFinance>(`${M}/finance/daily`, { query: { date } }),
      payouts: (q: { from: IsoDate; to: IsoDate }) => r<Payouts>(`${M}/finance/payouts`, { query: q }),
      items: (q: { status?: ReconciliationStatus; date?: IsoDate } = {}) =>
        r<Page<ReconciliationItem>>(`${M}/finance/reconciliation-items`, { query: q }),
      resolveItem: (id: Uuid, input: { resolution: 'confirmed' | 'refunded'; note: string }) =>
        r<{ id: Uuid; status: ReconciliationStatus; dayReconciled: boolean }>(`${M}/finance/reconciliation-items/${id}/resolve`, {
          method: 'POST',
          body: input,
        }),
    },

    /** CSV (`;` e BOM, até 93 dias). A API grava a exportação na auditoria antes de enviar. */
    async exportCsv(q: { report: ExportReport; from: IsoDate; to: IsoDate }) {
      const res = await r<Response>(`${M}/exports`, { query: q, raw: true, headers: { Accept: 'text/csv' } });
      const disposition = res.headers.get('content-disposition') ?? '';
      const filename = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? `${q.report}_${q.from}_${q.to}.csv`;
      return { filename, blob: await res.blob() };
    },

    /** Exportações feitas (quem, qual relatório, período e linhas). Só quem gerencia usuários. */
    exportsAudit: (q: { cursor?: string | null; limit?: number } = {}) => r<Page<ExportAuditEntry>>(`${M}/exports/audit`, { query: q }),

    policies: {
      get: () => r<Policies>(`${M}/settings/policies`),
      update: (patch: Partial<Policies>) => r<Policies>(`${M}/settings/policies`, { method: 'PUT', body: patch }),
    },

    branding: {
      get: () => r<Branding>(`${M}/branding`),
      /** `texts` e `domains` substituem os atuais; a resposta não traz `domains` se eles não foram enviados. */
      update: (input: BrandingInput) => r<Partial<Branding>>(`${M}/branding`, { method: 'PUT', body: input }),
    },

    users: {
      list: () => r<Page<OperatorUser>>(`${M}/users`),
      invite: (input: UserInvite) => r<UserInvited>(`${M}/users`, { method: 'POST', body: input }),
      update: (id: Uuid, patch: UserPatch) => r<OperatorUser>(`${M}/users/${id}`, { method: 'PATCH', body: patch }),
      /** Perdeu o celular do autenticador: zera o TOTP e derruba as sessões; o próximo login refaz o cadastro. */
      resetMfa: (id: Uuid, reason: string) =>
        r<{ id: Uuid; mfaEnabled: false }>(`${M}/users/${id}/reset-mfa`, { method: 'POST', body: { reason } }),
    },

    /** Trilha do operador. `action` é exata (ex.: `tariff.approve`). Chega com alguns segundos de atraso. */
    audit: (q: { action?: string; actorId?: Uuid; targetId?: Uuid; cursor?: string | null; limit?: number } = {}) =>
      r<Page<AuditEntry>>(`${M}/audit`, { query: q }),
  };
}
