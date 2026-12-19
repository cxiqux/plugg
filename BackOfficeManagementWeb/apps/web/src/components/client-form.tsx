'use client';

/**
 * Cadastro e edição de cliente RecarPlug (POST e PATCH /v1/manage/clients). Os termos comerciais só
 * entram aqui na criação; depois mudam pela ficha do cliente, com motivo e histórico.
 */
import {
  bps,
  centsToInput,
  clientStatusLabel,
  fieldErrors,
  formatDoc,
  inputToCents,
  isValidDoc,
  maskPhone,
  messageFor,
  normalizeDoc,
  type ClientDetail,
  type ClientInput,
  type ClientPatch,
  type ClientStatus,
  type ClientTermsInput,
  type PayoutTarget,
} from '@plugga/core';
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { AddressFields, addressToForm, buildAddress, emptyAddress, useCities, type AddressValue } from './address-fields';
import { useClientOptions } from './domain';
import { Button, Card, CardBody, CardHeader, Checkbox, Field, Input, Select } from './ui';
import { api } from '@/lib/api';
import { focusFirstInvalid } from '@/lib/hooks';

// ───────── Termos comerciais ─────────

export interface TermsForm {
  commission: string;
  pixDays: string;
  cardDays: string;
  advanceEnabled: boolean;
  advanceFee: string;
  minPayout: string;
  payoutTarget: PayoutTarget;
}

const percentInput = (v: number) => centsToInput(v).replace(/,00$/, '');

export const termsToForm = (t: ClientTermsInput): TermsForm => ({
  commission: percentInput(t.commissionBps),
  pixDays: String(t.pixSettlementDays),
  cardDays: String(t.cardSettlementDays),
  advanceEnabled: t.advanceEnabled,
  advanceFee: percentInput(t.advanceFeeBps),
  minPayout: centsToInput(t.minPayoutCents),
  payoutTarget: t.payoutTarget,
});

/** Padrões da rede: Pix no mesmo dia e cartão em 30 dias. */
const DEFAULT_TERMS: ClientTermsInput = {
  commissionBps: 700,
  pixSettlementDays: 0,
  cardSettlementDays: 30,
  advanceEnabled: false,
  advanceFeeBps: 0,
  minPayoutCents: 5_000,
  payoutTarget: 'self',
};

export function buildTerms(f: TermsForm): { terms: ClientTermsInput; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  // Pontos-base são centésimos de %: "6,5" vira 650, como em centavos.
  const percent = (key: string, text: string) => {
    const n = inputToCents(text);
    if (n === null || n < 0 || n > 10_000) errors[key] = `De ${bps(0)} a ${bps(10_000)}`;
    return n ?? 0;
  };
  const days = (key: string, text: string) => {
    const n = text.trim() === '' ? NaN : Number(text);
    if (!Number.isInteger(n) || n < 0 || n > 365) errors[key] = 'De 0 a 365 dias';
    return n;
  };
  const min = inputToCents(f.minPayout);
  if (min === null || min < 0) errors.minPayoutCents = 'Informe um valor em reais';
  const advanceFeeBps = f.advanceEnabled ? percent('advanceFeeBps', f.advanceFee) : 0;
  return {
    terms: {
      commissionBps: percent('commissionBps', f.commission),
      pixSettlementDays: days('pixSettlementDays', f.pixDays),
      cardSettlementDays: days('cardSettlementDays', f.cardDays),
      advanceEnabled: f.advanceEnabled,
      advanceFeeBps,
      minPayoutCents: min ?? 0,
      payoutTarget: f.payoutTarget,
    },
    errors,
  };
}

export function TermsFields({ value: f, onChange, errors, hasParent }: { value: TermsForm; onChange: (patch: Partial<TermsForm>) => void; errors: Record<string, string>; hasParent: boolean }) {
  const err = (k: string) => errors[k] ?? errors[`terms.${k}`];
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="Comissão da RecarPlug" required htmlFor="commission" error={err('commissionBps')} hint="Sobre o valor de cada recarga. Comum: 5%, 7% ou 9%.">
        <Input id="commission" inputMode="decimal" suffix="%" value={f.commission} onChange={(e) => onChange({ commission: e.target.value })} aria-invalid={!!err('commissionBps')} />
      </Field>
      <Field label="Repasse mínimo" required htmlFor="minPayout" error={err('minPayoutCents')} hint="Abaixo disso, o saldo acumula para o próximo dia.">
        <Input id="minPayout" inputMode="decimal" prefix="R$" value={f.minPayout} onChange={(e) => onChange({ minPayout: e.target.value })} aria-invalid={!!err('minPayoutCents')} />
      </Field>
      <Field label="Recarga no Pix libera em" required htmlFor="pixDays" error={err('pixSettlementDays')} hint="0 = no mesmo dia.">
        <Input id="pixDays" inputMode="numeric" suffix="dias" value={f.pixDays} onChange={(e) => onChange({ pixDays: e.target.value })} aria-invalid={!!err('pixSettlementDays')} />
      </Field>
      <Field label="Recarga no cartão libera em" required htmlFor="cardDays" error={err('cardSettlementDays')}>
        <Input id="cardDays" inputMode="numeric" suffix="dias" value={f.cardDays} onChange={(e) => onChange({ cardDays: e.target.value })} aria-invalid={!!err('cardSettlementDays')} />
      </Field>
      <div className="flex items-center">
        <Checkbox label="Antecipar o cartão" hint="O dono recebe no dia seguinte e paga a taxa." checked={f.advanceEnabled} onChange={(advanceEnabled) => onChange({ advanceEnabled })} />
      </div>
      <Field label="Taxa da antecipação" htmlFor="advanceFee" error={err('advanceFeeBps')}>
        <Input id="advanceFee" inputMode="decimal" suffix="%" value={f.advanceFee} disabled={!f.advanceEnabled} onChange={(e) => onChange({ advanceFee: e.target.value })} aria-invalid={!!err('advanceFeeBps')} />
      </Field>
      {(hasParent || f.payoutTarget === 'parent') && (
        <Field label="Quem recebe o repasse" htmlFor="payoutTarget" error={err('payoutTarget')} className="sm:col-span-2">
          <Select id="payoutTarget" value={f.payoutTarget} onChange={(e) => onChange({ payoutTarget: e.target.value as PayoutTarget })} aria-invalid={!!err('payoutTarget')}>
            <option value="self">O próprio cliente, na conta dele</option>
            <option value="parent">A administradora, junto com os outros condomínios</option>
          </Select>
        </Field>
      )}
    </div>
  );
}

// ───────── Cadastro ─────────

interface FormValue extends AddressValue {
  typeCode: string;
  displayName: string;
  legalName: string;
  doc: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  parentClientId: string;
  status: ClientStatus;
}

const valueOf = (c: ClientDetail | null): FormValue => ({
  typeCode: c?.type.code ?? '',
  displayName: c?.displayName ?? '',
  legalName: c?.legalName ?? '',
  doc: formatDoc(c?.doc),
  ...(c ? addressToForm(c.addressParts) : emptyAddress()),
  contactName: c?.contact.name ?? '',
  contactEmail: c?.contact.email ?? '',
  contactPhone: c?.contact.phone ?? '',
  parentClientId: c?.parent?.id ?? '',
  status: c?.status ?? 'active',
});

type Submit = { client: null; onSubmit: (input: ClientInput) => Promise<unknown> } | { client: ClientDetail; onSubmit: (patch: ClientPatch) => Promise<unknown> };

export function ClientForm({ submitLabel, ...props }: Submit & { submitLabel: string }) {
  const { client } = props;
  const [v, setV] = useState(() => valueOf(client));
  const [terms, setTerms] = useState(() => termsToForm(client?.terms ?? DEFAULT_TERMS));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const types = useQuery({ queryKey: ['client-types'], queryFn: api.clients.types, staleTime: Infinity, select: (p) => p.data });
  const clients = useClientOptions();
  const cities = useCities(v.state);

  const type = types.data?.find((t) => t.code === v.typeCode);
  const groups = clients.data?.filter((c) => c.type.isGroup && c.id !== client?.id && (c.status === 'active' || c.id === v.parentClientId)) ?? [];
  const set = <K extends keyof FormValue>(k: K, val: FormValue[K]) => setV((x) => ({ ...x, [k]: val }));
  const err = (k: string) => errors[k];

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const local: Record<string, string> = {};
    if (!v.typeCode) local.typeCode = 'Escolha o tipo';
    if (v.displayName.trim().length < 2) local.displayName = 'Informe o nome';
    if (v.legalName.trim().length < 2) local.legalName = 'Informe a razão social ou o nome completo';
    if (v.contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.contactEmail.trim())) local['contact.email'] = 'E-mail inválido';

    // Cadastro antigo pode não ter documento nem endereço: na edição, o que não mudou não vai.
    const doc = normalizeDoc(v.doc);
    const sendDoc = !client || doc !== (client.doc ?? '');
    if (sendDoc && !isValidDoc(doc)) local.doc = 'CPF ou CNPJ inválido';
    const { address, errors: addressErrors } = buildAddress(v, { cities: cities.data, complete: true });
    const sendAddress = !client || !!client.addressParts?.street || [v.street, v.number, v.district, v.zip].some((t) => t.trim() !== '');
    if (sendAddress) Object.assign(local, addressErrors);

    const parentClientId = type?.isGroup ? null : v.parentClientId || null;
    const base = {
      typeCode: v.typeCode,
      displayName: v.displayName.trim(),
      legalName: v.legalName.trim(),
      contact: { name: v.contactName.trim() || undefined, email: v.contactEmail.trim() || undefined, phone: v.contactPhone.trim() || undefined },
      parentClientId,
    };
    const fullAddress = { ...address, district: address.district ?? '' };
    const built = buildTerms({ ...terms, payoutTarget: parentClientId ? terms.payoutTarget : 'self' });
    if (!client) Object.assign(local, built.errors);

    setErrors(local);
    setError(null);
    if (Object.keys(local).length) {
      setError('Confira os campos destacados.');
      focusFirstInvalid(form);
      return;
    }
    setBusy(true);
    try {
      if (props.client) {
        await props.onSubmit({ ...base, status: v.status, ...(sendDoc ? { doc } : {}), ...(sendAddress ? { address: fullAddress } : {}) });
      } else {
        await props.onSubmit({ ...base, doc, address: fullAddress, terms: built.terms });
      }
    } catch (x) {
      setErrors(fieldErrors(x));
      setError(messageFor(x));
      focusFirstInvalid(form);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex max-w-4xl flex-col gap-6" noValidate>
      <Card>
        <CardHeader title="Identificação" description="O nome de exibição aparece no app do motorista e no extrato." />
        <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label="Tipo de cliente"
            required
            htmlFor="typeCode"
            error={err('typeCode')}
            hint={type?.requiresResidentApproval ? 'As estações nascem privadas: o morador pede acesso no app e a gestão aprova.' : type?.isGroup ? 'Agrupa condomínios e pode receber o repasse deles.' : undefined}
          >
            <Select id="typeCode" value={v.typeCode} onChange={(e) => set('typeCode', e.target.value)} aria-invalid={!!err('typeCode')}>
              <option value="">{types.isPending ? 'Carregando…' : 'Escolha'}</option>
              {(types.data ?? []).map((t) => (
                <option key={t.code} value={t.code}>
                  {t.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="CPF ou CNPJ" required={!client || !!client.doc} htmlFor="doc" error={err('doc')}>
            <Input id="doc" value={v.doc} onChange={(e) => set('doc', formatDoc(e.target.value))} maxLength={18} autoComplete="off" aria-invalid={!!err('doc')} />
          </Field>
          <Field label="Nome de exibição" required htmlFor="displayName" error={err('displayName')}>
            <Input id="displayName" value={v.displayName} onChange={(e) => set('displayName', e.target.value)} placeholder="Condomínio Jardim das Acácias" maxLength={120} aria-invalid={!!err('displayName')} />
          </Field>
          <Field label="Razão social ou nome completo" required htmlFor="legalName" error={err('legalName')}>
            <Input id="legalName" value={v.legalName} onChange={(e) => set('legalName', e.target.value)} maxLength={160} aria-invalid={!!err('legalName')} />
          </Field>
          {!type?.isGroup && groups.length > 0 && (
            <Field label="Administradora" htmlFor="parentClientId" error={err('parentClientId')} hint="Vê as estações, os moradores e o extrato deste cliente.">
              <Select id="parentClientId" value={v.parentClientId} onChange={(e) => set('parentClientId', e.target.value)} aria-invalid={!!err('parentClientId')}>
                <option value="">Nenhuma</option>
                {groups.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.displayName}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {client && !client.isDefault && (
            <Field label="Situação" htmlFor="status" error={err('status')} hint={v.status === 'active' ? undefined : 'Sem repasse, e o morador deixa de ver as estações privadas. O saldo continua guardado.'}>
              <Select id="status" value={v.status} onChange={(e) => set('status', e.target.value as ClientStatus)}>
                {(['active', 'suspended', 'closed'] as const).map((s) => (
                  <option key={s} value={s}>
                    {clientStatusLabel[s]}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Endereço" description={type?.requiresResidentApproval ? 'O app encontra o condomínio do morador pelo CEP e pelo número.' : undefined} />
        <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-6">
          <AddressFields value={v} onChange={(patch) => setV((x) => ({ ...x, ...patch }))} err={err} complete required={!client || !!client.addressParts?.street} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Contato" description="Síndico, responsável ou gerente da conta." />
        <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Nome" htmlFor="contactName" error={err('contact.name')}>
            <Input id="contactName" value={v.contactName} onChange={(e) => set('contactName', e.target.value)} maxLength={120} />
          </Field>
          <Field label="E-mail" htmlFor="contactEmail" error={err('contact.email')}>
            <Input id="contactEmail" type="email" value={v.contactEmail} onChange={(e) => set('contactEmail', e.target.value)} maxLength={200} aria-invalid={!!err('contact.email')} />
          </Field>
          <Field label="Telefone" htmlFor="contactPhone" error={err('contact.phone')}>
            <Input id="contactPhone" inputMode="tel" value={v.contactPhone} onChange={(e) => set('contactPhone', maskPhone(e.target.value))} placeholder="(11) 99999-9999" />
          </Field>
        </CardBody>
      </Card>

      {!client && (
        <Card>
          <CardHeader title="Termos comerciais" description="Valem para as recargas deste cliente. Depois, mudam na ficha, com motivo e histórico." />
          <CardBody>
            <TermsFields value={terms} onChange={(patch) => setTerms((x) => ({ ...x, ...patch }))} errors={errors} hasParent={!type?.isGroup && !!v.parentClientId} />
          </CardBody>
        </Card>
      )}

      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <Button type="submit" variant="dark" loading={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
