'use client';

/** Ficha do cliente RecarPlug: termos, conta do repasse, extrato e repasses. */
import {
  ApiError,
  bankAccountTypeLabel,
  bps,
  clientLedgerLabel,
  clientPayoutStatusLabel,
  clientPayoutStatusTone,
  date,
  dateTime,
  dayFull,
  fieldErrors,
  formatDoc,
  isValidDoc,
  messageFor,
  money,
  normalizeDoc,
  pixKeyTypeLabel,
  spDate,
  type BankAccountInput,
  type BankAccountType,
  type ClientDetail,
  type ClientLedgerEntry,
  type ClientTerms,
  type PixKeyType,
} from '@plugga/core';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Download, Pencil } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { buildTerms, TermsFields, termsToForm } from './client-form';
import { QueryView } from './domain';
import { ReasonDialog } from './reason-dialog';
import { Badge, Banner, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, KeyValue, Loading, Select, Stat, Table, Td, Th } from './ui';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { downloadText } from '@/lib/hooks';

/** Recarrega as listas e a ficha depois de uma mudança no cliente. */
export function useRefreshClients() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ predicate: (q) => ['clients', 'client'].includes(String(q.queryKey[0])) });
}

/** Campo inválido: o diálogo mostra "Confira os campos destacados" e continua aberto. */
const invalidFields = () => new ApiError(400, 'validation_error', 'Confira os campos destacados.');

const releaseText = (days: number) => (days === 0 ? 'no mesmo dia' : `em ${days} dia${days === 1 ? '' : 's'}`);

/** Uma linha dos termos no histórico. Registro antigo pode trazer só parte deles. */
const termsLine = (t: Partial<ClientTerms>) =>
  [
    t.commissionBps !== undefined && `comissão ${bps(t.commissionBps)}`,
    t.pixSettlementDays !== undefined && `Pix ${releaseText(t.pixSettlementDays)}`,
    t.cardSettlementDays !== undefined && `cartão ${releaseText(t.cardSettlementDays)}`,
    t.advanceEnabled && `antecipação ${bps(t.advanceFeeBps)}`,
    t.payoutTarget === 'parent' && 'repasse pela administradora',
  ]
    .filter(Boolean)
    .join(', ');

// ───────── Termos ─────────

export function TermsCard({ c }: { c: ClientDetail }) {
  const can = useCan();
  const [editing, setEditing] = useState(false);
  const t = c.terms;
  return (
    <Card>
      <CardHeader
        title="Termos comerciais"
        description="Mudança vale para as próximas recargas."
        actions={
          can('clients.manage') && (
            <Button size="sm" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(true)}>
              Alterar
            </Button>
          )
        }
      />
      <CardBody className="flex flex-col gap-4">
        <KeyValue
          items={[
            { label: 'Comissão da RecarPlug', value: bps(t.commissionBps), strong: true },
            { label: 'Recarga no Pix libera', value: releaseText(t.pixSettlementDays) },
            { label: 'Recarga no cartão libera', value: releaseText(t.cardSettlementDays) },
            { label: 'Antecipação do cartão', value: t.advanceEnabled ? `taxa de ${bps(t.advanceFeeBps)}` : 'não' },
            { label: 'Repasse mínimo', value: money(t.minPayoutCents) },
            { label: 'Quem recebe', value: t.payoutTarget === 'parent' ? (c.parent?.name ?? 'Administradora') : 'O próprio cliente' },
          ]}
        />
        {c.termsHistory.length > 0 && (
          <div>
            <h3 className="mb-2 text-[13px] font-medium text-slate">Histórico</h3>
            <ul className="flex flex-col gap-3 text-sm">
              {c.termsHistory.map((h) => (
                <li key={h.id}>
                  <p className="first-letter:uppercase">{termsLine(h.terms)}</p>
                  <p className="text-xs text-muted">
                    {dateTime(h.at)} · {h.actor?.name ?? 'sistema'}
                    {h.note ? ` · ${h.note}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardBody>
      {editing && <TermsDialog c={c} onClose={() => setEditing(false)} />}
    </Card>
  );
}

function TermsDialog({ c, onClose }: { c: ClientDetail; onClose: () => void }) {
  const refresh = useRefreshClients();
  const [f, setF] = useState(() => termsToForm(c.terms));
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <ReasonDialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={`Termos de ${c.displayName}`}
      description="As recargas já feitas continuam com a comissão da época."
      placeholder="Ex.: renegociação do contrato em dezembro"
      confirmLabel="Salvar termos"
      onConfirm={async (reason) => {
        const { terms, errors: local } = buildTerms(f);
        setErrors(local);
        if (Object.keys(local).length) throw invalidFields();
        try {
          await api.clients.setTerms(c.id, terms, reason);
        } catch (e) {
          setErrors(fieldErrors(e));
          throw e;
        }
        toast.success('Termos atualizados.');
        await refresh();
      }}
    >
      <TermsFields value={f} onChange={(patch) => setF((x) => ({ ...x, ...patch }))} errors={errors} hasParent={!!c.parent} />
    </ReasonDialog>
  );
}

// ───────── Conta do repasse ─────────

export function BankCard({ c }: { c: ClientDetail }) {
  const can = useCan();
  const refresh = useRefreshClients();
  const [dialog, setDialog] = useState<'edit' | 'verify' | null>(null);
  const b = c.bankAccount;
  const manage = can('clients.manage');
  return (
    <Card>
      <CardHeader
        title="Conta do repasse"
        description={c.payoutTarget === 'parent' ? `O repasse vai para ${c.parent?.name ?? 'a administradora'}, na conta dela.` : undefined}
        actions={
          manage && (
            <Button size="sm" icon={<Pencil className="size-3.5" />} onClick={() => setDialog('edit')}>
              {b ? 'Trocar' : 'Cadastrar'}
            </Button>
          )
        }
      />
      {b ? (
        <CardBody className="flex flex-col gap-4">
          {b.verifiedAt === null && (
            <Banner
              tone="warning"
              title="Conta ainda não conferida"
              action={
                manage && (
                  <Button size="sm" icon={<BadgeCheck className="size-3.5" />} onClick={() => setDialog('verify')}>
                    Marcar como conferida
                  </Button>
                )
              }
            >
              O repasse espera a conferência.
            </Banner>
          )}
          <KeyValue
            items={[
              { label: 'Titular', value: b.holderName },
              { label: 'CPF ou CNPJ', value: b.holderDoc ?? '—' },
              ...(b.pixKey ? [{ label: `Chave Pix${b.pixKeyType ? ` (${pixKeyTypeLabel[b.pixKeyType]})` : ''}`, value: b.pixKey }] : []),
              ...(b.account
                ? [
                    { label: 'Banco', value: [b.bankCode, b.bankName].filter(Boolean).join(' · ') || '—' },
                    { label: 'Agência', value: b.branch ?? '—' },
                    { label: b.accountType ? bankAccountTypeLabel[b.accountType] : 'Conta', value: b.account },
                  ]
                : []),
              { label: 'Conferida em', value: dateTime(b.verifiedAt) },
            ]}
          />
        </CardBody>
      ) : c.payoutTarget === 'parent' ? (
        <EmptyState title="Não precisa de conta própria" text="Cadastre uma só se o cliente passar a receber direto." />
      ) : (
        <EmptyState title="Nenhuma conta cadastrada" text="Sem conta conferida, o saldo do cliente fica guardado até o repasse." />
      )}
      {dialog === 'edit' && <BankDialog c={c} onClose={() => setDialog(null)} />}
      {b && (
        <ReasonDialog
          open={dialog === 'verify'}
          onOpenChange={(v) => !v && setDialog(null)}
          title="Conferir conta do repasse"
          description={`${b.holderName} · ${b.pixKey ?? b.account ?? ''}`}
          placeholder="Ex.: comprovante bancário recebido por e-mail"
          confirmLabel="Marcar como conferida"
          confirmText="Conferi titular e conta com um comprovante."
          onConfirm={async (reason) => {
            await api.clients.verifyBankAccount(c.id, b.id, reason);
            toast.success('Conta conferida. O próximo repasse já usa esta conta.');
            await refresh();
          }}
        />
      )}
    </Card>
  );
}

function BankDialog({ c, onClose }: { c: ClientDetail; onClose: () => void }) {
  const refresh = useRefreshClients();
  const [by, setBy] = useState<'pix' | 'bank'>('pix');
  const [f, setF] = useState({
    holderName: c.legalName,
    holderDoc: formatDoc(c.doc),
    pixKeyType: (c.docType ?? 'cnpj') as PixKeyType,
    pixKey: formatDoc(c.doc),
    bankCode: '',
    bankName: '',
    branch: '',
    accountNumber: '',
    accountDigit: '',
    accountType: 'checking' as BankAccountType,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));
  const text = (k: 'holderName' | 'pixKey' | 'bankCode' | 'bankName' | 'branch' | 'accountNumber' | 'accountDigit', label: string, extra: { inputMode?: 'numeric'; maxLength?: number; placeholder?: string } = {}) => (
    <Field label={label} htmlFor={k} error={errors[k]}>
      <Input id={k} value={f[k]} onChange={(e) => set({ [k]: e.target.value })} aria-invalid={!!errors[k]} autoComplete="off" {...extra} />
    </Field>
  );
  return (
    <ReasonDialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={c.bankAccount ? 'Trocar conta do repasse' : 'Cadastrar conta do repasse'}
      description="A conta nova só recebe depois de conferida."
      placeholder="Ex.: conta enviada pelo síndico por e-mail"
      confirmLabel="Salvar conta"
      onConfirm={async (reason) => {
        const local: Record<string, string> = {};
        if (f.holderName.trim().length < 2) local.holderName = 'Informe o titular';
        if (!isValidDoc(f.holderDoc)) local.holderDoc = 'CPF ou CNPJ inválido';
        if (by === 'pix' && !f.pixKey.trim()) local.pixKey = 'Informe a chave';
        if (by === 'bank') {
          if (!/^\d{3}$/.test(f.bankCode)) local.bankCode = '3 dígitos, ex.: 341';
          if (!/^\d{1,10}$/.test(f.branch)) local.branch = 'Só números';
          if (!/^\d{1,20}$/.test(f.accountNumber)) local.accountNumber = 'Só números, sem o dígito';
        }
        setErrors(local);
        if (Object.keys(local).length) throw invalidFields();
        const input: BankAccountInput = {
          holderName: f.holderName.trim(),
          holderDoc: normalizeDoc(f.holderDoc),
          reason,
          ...(by === 'pix'
            ? { pixKeyType: f.pixKeyType, pixKey: f.pixKey.trim() }
            : {
                bankCode: f.bankCode,
                bankName: f.bankName.trim() || undefined,
                branch: f.branch,
                accountNumber: f.accountNumber,
                accountDigit: f.accountDigit.trim() || undefined,
                accountType: f.accountType,
              }),
        };
        try {
          await api.clients.setBankAccount(c.id, input);
        } catch (e) {
          setErrors(fieldErrors(e));
          throw e;
        }
        toast.success('Conta salva. Confira os dados para liberar o repasse.');
        await refresh();
      }}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {text('holderName', 'Titular', { maxLength: 160 })}
        <Field label="CPF ou CNPJ do titular" htmlFor="holderDoc" error={errors.holderDoc}>
          <Input id="holderDoc" value={f.holderDoc} onChange={(e) => set({ holderDoc: formatDoc(e.target.value) })} maxLength={18} aria-invalid={!!errors.holderDoc} autoComplete="off" />
        </Field>
        <Field label="Receber por" htmlFor="by" className="sm:col-span-2">
          <Select id="by" value={by} onChange={(e) => setBy(e.target.value as 'pix' | 'bank')}>
            <option value="pix">Chave Pix</option>
            <option value="bank">Banco, agência e conta</option>
          </Select>
        </Field>
        {by === 'pix' ? (
          <>
            <Field label="Tipo da chave" htmlFor="pixKeyType">
              <Select id="pixKeyType" value={f.pixKeyType} onChange={(e) => set({ pixKeyType: e.target.value as PixKeyType, pixKey: '' })}>
                {(Object.keys(pixKeyTypeLabel) as PixKeyType[]).map((k) => (
                  <option key={k} value={k}>
                    {pixKeyTypeLabel[k]}
                  </option>
                ))}
              </Select>
            </Field>
            {text('pixKey', 'Chave Pix', { maxLength: 77 })}
          </>
        ) : (
          <>
            {text('bankCode', 'Código do banco', { inputMode: 'numeric', maxLength: 3, placeholder: '341' })}
            {text('bankName', 'Nome do banco', { maxLength: 80 })}
            {text('branch', 'Agência', { inputMode: 'numeric', maxLength: 10 })}
            <Field label="Tipo da conta" htmlFor="accountType">
              <Select id="accountType" value={f.accountType} onChange={(e) => set({ accountType: e.target.value as BankAccountType })}>
                {(Object.keys(bankAccountTypeLabel) as BankAccountType[]).map((k) => (
                  <option key={k} value={k}>
                    {bankAccountTypeLabel[k]}
                  </option>
                ))}
              </Select>
            </Field>
            {text('accountNumber', 'Conta', { inputMode: 'numeric', maxLength: 20 })}
            {text('accountDigit', 'Dígito', { maxLength: 2 })}
          </>
        )}
      </div>
    </ReasonDialog>
  );
}

// ───────── Extrato ─────────

const payLabel = { wallet: 'Pix', card: 'Cartão' } as const;

/** Texto para o CSV: aspas escapadas, e nada que a planilha leia como fórmula. */
const csvText = (v: string) => `"${(/^[=+\-@\t]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;

function statementCsv(rows: ClientLedgerEntry[]): string {
  const head = ['Data', 'Lançamento', 'Estação', 'Pagamento', 'Valor (R$)', 'Taxa (%)', 'Disponível em', 'Descrição'];
  const lines = rows.map((e) =>
    [
      dateTime(e.at),
      csvText(clientLedgerLabel[e.kind]),
      csvText(e.station ?? ''),
      e.payMethod ? payLabel[e.payMethod] : '',
      (e.amountCents / 100).toFixed(2).replace('.', ','),
      e.rateBps === null ? '' : (e.rateBps / 100).toFixed(2).replace('.', ','),
      date(e.availableAt),
      csvText(e.description ?? ''),
    ].join(';'),
  );
  return `﻿${[head.join(';'), ...lines].join('\r\n')}\r\n`;
}

export function StatementPanel({ c }: { c: ClientDetail }) {
  const can = useCan();
  const today = spDate();
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const [exporting, setExporting] = useState(false);
  const q = useInfiniteQuery({
    queryKey: ['client', c.id, 'statement', from, to],
    queryFn: ({ pageParam }) => api.clients.statement(c.id, { from, to, cursor: pageParam, limit: 50 }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.cursor,
  });
  const first = q.data?.pages[0];
  const rows = q.data?.pages.flatMap((p) => p.data) ?? [];

  async function exportCsv() {
    setExporting(true);
    try {
      const all: ClientLedgerEntry[] = [];
      let cursor: string | null = null;
      do {
        const page = await api.clients.statement(c.id, { from, to, cursor, limit: 100 });
        all.push(...page.data);
        cursor = page.meta.cursor;
      } while (cursor);
      downloadText(`extrato_${from}_${to}.csv`, statementCsv(all));
    } catch (e) {
      toast.error(messageFor(e));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="De" type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} className="w-44" />
        <span className="text-sm text-muted">até</span>
        <Input aria-label="Até" type="date" value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} className="w-44" />
        <Button className="sm:ml-auto" icon={<Download className="size-4" />} loading={exporting} disabled={rows.length === 0} onClick={() => void exportCsv()}>
          Baixar CSV
        </Button>
      </div>
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={messageFor(q.error)} onRetry={() => void q.refetch()} />
      ) : (
        first && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label="Recargas (bruto)" value={money(first.summary.grossCents)} />
              <Stat
                label={`Comissão da RecarPlug (${bps(first.summary.commissionBps ?? first.currentCommissionBps, 1)})`}
                value={money(first.summary.commissionCents)}
                hint={first.summary.commissionBps === null ? 'Sem recarga no período' : undefined}
              />
              <Stat label="Taxas e estornos" value={money(first.summary.gatewayFeeCents + first.summary.advanceFeeCents + first.summary.refundCents)} hint={first.summary.refundCents ? `Estornos: ${money(first.summary.refundCents)}` : undefined} />
              <Stat label={`Parte de ${c.displayName}`} value={money(first.summary.netCents)} hint={first.summary.payoutCents ? `Já repassado no período: ${money(-first.summary.payoutCents)}` : undefined} />
            </div>
            <Card>
              <CardHeader
                title="Lançamentos"
                description={`Disponível para repasse agora: ${money(first.balance.availableCents)}. A liberar: ${money(first.balance.pendingCents)}${first.balance.nextReleaseAt ? `, a partir de ${date(first.balance.nextReleaseAt)}` : ''}.`}
              />
              {rows.length === 0 ? (
                <EmptyState title="Nenhum lançamento no período" />
              ) : (
                <>
                  <Table>
                    <thead>
                      <tr>
                        <Th>Data</Th>
                        <Th>Lançamento</Th>
                        <Th>Estação</Th>
                        <Th>Libera em</Th>
                        <Th align="right">Valor</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((e) => (
                        <tr key={e.id}>
                          <Td className="text-sm whitespace-nowrap text-muted">{dateTime(e.at)}</Td>
                          <Td>
                            {e.kind === 'session_gross' && e.sessionId && can('sessions.read') ? (
                              <Link href={`/sessoes/${e.sessionId}`} className="hover:underline">
                                {clientLedgerLabel[e.kind]}
                              </Link>
                            ) : (
                              clientLedgerLabel[e.kind]
                            )}
                            {e.rateBps !== null && ['commission', 'gateway_fee', 'advance_fee'].includes(e.kind) && <span className="text-muted"> · {bps(e.rateBps)}</span>}
                            {e.kind === 'session_gross' && e.payMethod && <span className="text-muted"> · {payLabel[e.payMethod]}</span>}
                            {e.kind === 'refund_adjustment' && e.description && <p className="text-xs text-muted">{e.description.replace(/^Estorno ao motorista: /, '')}</p>}
                          </Td>
                          <Td className="text-sm">{e.station ?? '—'}</Td>
                          <Td className="text-sm whitespace-nowrap text-muted">{date(e.availableAt)}</Td>
                          <Td align="right" className={e.kind === 'session_gross' ? 'font-medium' : undefined}>
                            {money(e.amountCents)}
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                  {q.hasNextPage && (
                    <div className="flex justify-center border-t border-line p-3">
                      <Button size="sm" loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
                        Carregar mais
                      </Button>
                    </div>
                  )}
                </>
              )}
            </Card>
          </>
        )
      )}
    </div>
  );
}

// ───────── Repasses ─────────

export function PayoutsPanel({ c }: { c: ClientDetail }) {
  const q = useQuery({ queryKey: ['client', c.id, 'payouts'], queryFn: () => api.clients.payouts(c.id) });
  return (
    <Card>
      <CardHeader title="Repasses" description="Transferência diária do saldo disponível, a partir do repasse mínimo, para a conta conferida." />
      <QueryView query={q}>
        {({ data }) =>
          data.length === 0 ? (
            <EmptyState title="Nenhum repasse ainda" />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Dia</Th>
                  <Th>Quem recebeu</Th>
                  <Th>Situação</Th>
                  <Th align="right">Valor</Th>
                </tr>
              </thead>
              <tbody>
                {data.map((p) => (
                  <tr key={p.id}>
                    <Td className="whitespace-nowrap">{dayFull(p.date)}</Td>
                    <Td>{p.receiver?.name ?? c.displayName}</Td>
                    <Td>
                      <Badge tone={clientPayoutStatusTone[p.status]}>{clientPayoutStatusLabel[p.status]}</Badge>
                      {p.failureReason && <p className="mt-1 text-xs text-danger">{p.failureReason}</p>}
                    </Td>
                    <Td align="right">{money(p.amountCents)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )
        }
      </QueryView>
    </Card>
  );
}
