'use client';

/**
 * Cadastro de carregador (POST /v1/manage/chargers): ChargeBoxId e os conectores, cada um com
 * o código público que o motorista digita no app. A API gera a senha OCPP e devolve uma única vez.
 * O conector entra na tarifa vigente da estação (ou da rede) para a corrente dele.
 */
import {
  fieldErrors,
  isApiError,
  kw,
  messageFor,
  standardLabel,
  type ChargerCredential,
  type ChargerCreated,
  type ConnectorStandard,
  type CurrentType,
} from '@plugga/core';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Plus, Trash } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Dialog } from './dialog';
import { Banner, Button, Field, Input, Select } from './ui';
import { OCPP_URL, api } from '@/lib/api';
import { useCan } from '@/lib/auth';

export function CopyButton({ text, label = 'Copiar' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size="sm"
      variant="secondary"
      icon={done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      onClick={async () => {
        await navigator.clipboard.writeText(text).catch(() => undefined);
        setDone(true);
        window.setTimeout(() => setDone(false), 1_500);
      }}
    >
      {done ? 'Copiado' : label}
    </Button>
  );
}

/** Endereço, usuário e senha OCPP para configurar no carregador. A senha não volta a aparecer. */
export function CredentialView({ credential }: { credential: ChargerCredential }) {
  const rows: [string, string][] = [
    ['Endereço do servidor OCPP', `${OCPP_URL.replace(/\/+$/, '')}/${credential.username}`],
    ['ChargeBoxId (usuário)', credential.username],
    ['Senha (AuthorizationKey / Basic Auth)', credential.password],
  ];
  return (
    <div className="flex flex-col gap-3">
      <Banner tone="warning" title="Guarde a senha agora">
        O servidor guarda só o hash, então a senha não aparece de novo. Anote ou configure no carregador antes de fechar.
      </Banner>
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-line p-4 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs text-muted">{label}</p>
              <p className="font-mono text-[13px] break-all">{value}</p>
            </div>
            <CopyButton text={value} />
          </div>
        ))}
      </div>
    </div>
  );
}

interface ConnectorForm {
  ocppConnectorId: string;
  standard: ConnectorStandard;
  current: CurrentType;
  /** Potência em kW, como digitada. */
  power: string;
  publicCode: string;
  /** Código digitado pela pessoa (deixa de acompanhar o ChargeBoxId). */
  codeEdited: boolean;
}

const OCPP_ID = /^[A-Za-z0-9._:-]{1,48}$/;
const PUBLIC_CODE = /^[A-Z0-9]{3,12}$/;
const STANDARDS = Object.keys(standardLabel) as ConnectorStandard[];

/** Sugestão de código público: o ChargeBoxId só com letras e dígitos, mais o número do conector. */
function suggestCode(ocppId: string, n: string): string {
  const base = ocppId.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const num = n.replace(/\D/g, '') || '1';
  const code = `${base.slice(-(12 - num.length))}${num}`;
  return code.length >= 3 ? code : '';
}

const blankConnector = (n: number, ocppId: string): ConnectorForm => ({
  ocppConnectorId: String(n),
  standard: 'CCS2',
  current: 'dc',
  power: '60',
  publicCode: suggestCode(ocppId, String(n)),
  codeEdited: false,
});

/** Validação local, com as mesmas regras da API e mensagens em português. */
function validate(ocppId: string, list: ConnectorForm[]): Record<string, string> {
  const e: Record<string, string> = {};
  if (!OCPP_ID.test(ocppId)) e.ocppId = 'Use de 1 a 48 caracteres: letras, números e . _ : -';
  const seenNum = new Set<number>();
  const seenCode = new Set<string>();
  list.forEach((c, i) => {
    const n = Number(c.ocppConnectorId);
    if (!Number.isInteger(n) || n < 1 || n > 99) e[`connectors.${i}.ocppConnectorId`] = 'De 1 a 99';
    else if (seenNum.has(n)) e[`connectors.${i}.ocppConnectorId`] = 'Número repetido';
    seenNum.add(n);
    const w = Math.round(Number(c.power.replace(',', '.')) * 1000);
    if (!Number.isFinite(w) || w < 1_000 || w > 1_000_000) e[`connectors.${i}.powerW`] = 'De 1 a 1.000 kW';
    if (!PUBLIC_CODE.test(c.publicCode)) e[`connectors.${i}.publicCode`] = '3 a 12 letras maiúsculas ou dígitos';
    else if (seenCode.has(c.publicCode)) e[`connectors.${i}.publicCode`] = 'Código repetido';
    seenCode.add(c.publicCode);
  });
  return e;
}

export function ChargerDialog({ stationId, open, onOpenChange }: { stationId: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const can = useCan();
  const [ocppId, setOcppId] = useState('');
  const [connectors, setConnectors] = useState<ConnectorForm[]>(() => [blankConnector(1, '')]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [noTariff, setNoTariff] = useState(false);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<ChargerCreated | null>(null);

  function close(v: boolean) {
    if (!v) {
      setOcppId('');
      setConnectors([blankConnector(1, '')]);
      setErrors({});
      setError(null);
      setNoTariff(false);
      setCreated(null);
    }
    onOpenChange(v);
  }

  function changeOcppId(value: string) {
    setOcppId(value);
    // Códigos ainda não editados acompanham o ChargeBoxId.
    setConnectors((list) => list.map((c) => (c.codeEdited ? c : { ...c, publicCode: suggestCode(value, c.ocppConnectorId) })));
  }

  const setConn = (i: number, patch: Partial<ConnectorForm>) =>
    setConnectors((list) =>
      list.map((c, j) => {
        if (j !== i) return c;
        const next = { ...c, ...patch };
        return next.codeEdited ? next : { ...next, publicCode: suggestCode(ocppId, next.ocppConnectorId) };
      }),
    );

  async function submit() {
    const id = ocppId.trim();
    const local = validate(id, connectors);
    setErrors(local);
    setError(null);
    setNoTariff(false);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      const res = await api.chargers.create({
        stationId,
        ocppId: id,
        connectors: connectors.map((c) => ({
          ocppConnectorId: Number(c.ocppConnectorId),
          standard: c.standard,
          current: c.current,
          powerW: Math.round(Number(c.power.replace(',', '.')) * 1000),
          publicCode: c.publicCode,
        })),
      });
      setCreated(res);
      await qc.invalidateQueries({ predicate: (q) => ['station', 'stations', 'map', 'monitor', 'live'].includes(String(q.queryKey[0])) });
    } catch (e) {
      setErrors(fieldErrors(e));
      setError(messageFor(e));
      setNoTariff(isApiError(e, 'no_active_tariff'));
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <Dialog
        open={open}
        onOpenChange={close}
        title="Carregador cadastrado"
        description="Configure o carregador com estes dados. A senha não aparece de novo."
        size="lg"
        footer={
          <Button variant="dark" onClick={() => close(false)}>
            Já configurei, fechar
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          <CredentialView credential={created.credential} />
          <p className="text-sm text-muted">
            O carregador aparece offline até conectar ao servidor OCPP. Fabricante, modelo e firmware chegam no primeiro BootNotification.
          </p>
          <div>
            <p className="mb-2 text-sm font-medium">Conectores e códigos</p>
            <ul className="divide-y divide-line rounded-xl border border-line text-sm">
              {created.connectors.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                  <span>
                    Conector {c.ocppConnectorId} · {standardLabel[c.standard]} · {c.current.toUpperCase()} · {kw(c.powerW)}
                  </span>
                  <span className="font-mono font-semibold tracking-widest">{c.publicCode}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={close}
      title="Novo carregador"
      description="Identidade OCPP 1.6J e os conectores (bicos) do equipamento. A senha OCPP é gerada pela plataforma."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => close(false)}>
            Cancelar
          </Button>
          <Button variant="dark" loading={busy} onClick={submit} disabled={!ocppId.trim() || connectors.length === 0}>
            Cadastrar carregador
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="ChargeBoxId (OCPP)" required hint="O mesmo configurado no carregador. Único no servidor. Ex.: CP-004" error={errors.ocppId} htmlFor="ocppId">
          <Input id="ocppId" value={ocppId} onChange={(e) => changeOcppId(e.target.value)} autoFocus maxLength={48} aria-invalid={!!errors.ocppId} />
        </Field>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-medium">Conectores</p>
            <Button
              size="sm"
              icon={<Plus className="size-3.5" />}
              onClick={() => setConnectors((l) => [...l, blankConnector(l.length + 1, ocppId)])}
              disabled={connectors.length >= 8}
            >
              Conector
            </Button>
          </div>
          <div className="flex flex-col gap-2">
            {connectors.map((c, i) => (
              <div key={i} className="grid grid-cols-2 items-start gap-2 rounded-xl border border-line p-3 sm:grid-cols-[64px_1fr_84px_100px_120px_auto]">
                <Field label="Nº OCPP" htmlFor={`cn-${i}`} error={errors[`connectors.${i}.ocppConnectorId`]}>
                  <Input id={`cn-${i}`} inputMode="numeric" value={c.ocppConnectorId} onChange={(e) => setConn(i, { ocppConnectorId: e.target.value.replace(/\D/g, '').slice(0, 2) })} />
                </Field>
                <Field label="Padrão" htmlFor={`cs-${i}`}>
                  <Select
                    id={`cs-${i}`}
                    value={c.standard}
                    onChange={(e) => {
                      const standard = e.target.value as ConnectorStandard;
                      setConn(i, { standard, current: standard === 'TYPE2' ? 'ac' : 'dc', power: standard === 'TYPE2' ? '22' : c.power });
                    }}
                  >
                    {STANDARDS.map((s) => (
                      <option key={s} value={s}>
                        {standardLabel[s]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Corrente" htmlFor={`cc-${i}`}>
                  <Select id={`cc-${i}`} value={c.current} onChange={(e) => setConn(i, { current: e.target.value as CurrentType })}>
                    <option value="ac">AC</option>
                    <option value="dc">DC</option>
                  </Select>
                </Field>
                <Field label="Potência" htmlFor={`cp-${i}`} error={errors[`connectors.${i}.powerW`]}>
                  <Input id={`cp-${i}`} inputMode="decimal" suffix="kW" value={c.power} onChange={(e) => setConn(i, { power: e.target.value })} />
                </Field>
                <Field label="Código público" htmlFor={`cq-${i}`} error={errors[`connectors.${i}.publicCode`]}>
                  <Input
                    id={`cq-${i}`}
                    value={c.publicCode}
                    className="font-mono tracking-wider"
                    maxLength={12}
                    onChange={(e) => setConn(i, { publicCode: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''), codeEdited: true })}
                  />
                </Field>
                <Button
                  variant="ghost"
                  className="mt-6"
                  aria-label={`Remover conector ${i + 1}`}
                  onClick={() => setConnectors((l) => l.filter((_, j) => j !== i))}
                  disabled={connectors.length === 1}
                  icon={<Trash className="size-4" />}
                />
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">
            O código público vai impresso no QR e é o que o motorista digita no app quando a câmera não lê o QR.
          </p>
        </div>
        {error && (
          <div className="flex flex-col gap-1 text-sm text-danger" role="alert">
            <p>{error}</p>
            {noTariff && can('tariffs.draft') && (
              <Link href="/tarifas/nova" className="font-medium underline">
                Publicar uma tarifa
              </Link>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
