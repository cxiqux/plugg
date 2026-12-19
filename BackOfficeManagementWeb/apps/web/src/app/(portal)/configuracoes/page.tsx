'use client';

/**
 * Marca › Operador. Políticas da rede (GET/PUT /v1/manage/settings/policies): o app do motorista e
 * os alertas usam esses valores. O PUT é parcial: só os campos alterados vão, e a mudança fica na
 * auditoria com o antes e o depois. Contato do suporte fica em Marca.
 */
import { bps, centsToInput, fieldErrors, inputToCents, messageFor, type Policies } from '@plugga/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { QueryView, UnavailableTag } from '@/components/domain';
import { Button, Card, CardBody, CardHeader, Field, Input, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';

type Key = keyof Policies;
type Unit = 'money' | 'minutes' | 'days' | 'percent';

/** Campos, unidade na tela e limites da API (em centavos, segundos, dias ou pontos-base). */
const FIELDS: { key: Key; label: string; unit: Unit; min: number; max: number; hint: string }[] = [
  { key: 'minStartCents', label: 'Saldo mínimo para iniciar', unit: 'money', min: 0, max: 100_000, hint: 'Recarga paga pela carteira Pix só começa com esse saldo.' },
  { key: 'lowBalancePushCents', label: 'Aviso de saldo acabando', unit: 'money', min: 0, max: 100_000, hint: 'O app avisa quando o saldo fica abaixo disso.' },
  { key: 'cardPreauthCents', label: 'Pré-autorização do cartão', unit: 'money', min: 1_000, max: 500_000, hint: 'Valor reservado no cartão ao iniciar; ajustado ao valor final.' },
  { key: 'pixDailyStepUpCents', label: 'Pix por dia sem nova verificação', unit: 'money', min: 0, max: 10_000_000, hint: 'Acima disso no dia, o app pede o código de verificação de novo.' },
  { key: 'longIdleAlertSec', label: 'Alerta de veículo parado', unit: 'minutes', min: 300, max: 86_400, hint: 'Tempo parado depois da carga até abrir o alerta de ocupação longa.' },
  { key: 'longOccupancyAlertSec', label: 'Alerta de ocupação total', unit: 'minutes', min: 1_800, max: 172_800, hint: 'Tempo total no conector até abrir o alerta.' },
  { key: 'refundWindowDays', label: 'Janela de estorno', unit: 'days', min: 1, max: 365, hint: 'Depois disso a sessão não aceita estorno.' },
  { key: 'ocppLogRetentionDays', label: 'Guarda do log OCPP', unit: 'days', min: 90, max: 3_650, hint: 'Por quanto tempo as mensagens dos carregadores ficam guardadas.' },
  { key: 'gatewayFeePixBps', label: 'Taxa do Pix', unit: 'percent', min: 0, max: 10_000, hint: 'Descontada do dono em recarga paga com a carteira.' },
  { key: 'gatewayFeeCardBps', label: 'Taxa do cartão', unit: 'percent', min: 0, max: 10_000, hint: 'Descontada do dono em recarga paga com cartão.' },
];

const GROUPS: { title: string; description: string; keys: Key[] }[] = [
  { title: 'Carteira e pagamento', description: 'O app do motorista usa estes valores. Mudança vale para as próximas recargas.', keys: ['minStartCents', 'lowBalancePushCents', 'cardPreauthCents', 'pixDailyStepUpCents'] },
  { title: 'Divisão com o dono da estação', description: 'Custo estimado do meio de pagamento, descontado junto com a comissão de cada cliente.', keys: ['gatewayFeePixBps', 'gatewayFeeCardBps'] },
  { title: 'Alertas da operação', description: 'Quando a ocupação de um conector vira alerta.', keys: ['longIdleAlertSec', 'longOccupancyAlertSec'] },
  { title: 'Estorno e auditoria', description: 'Prazos de estorno e de guarda do log.', keys: ['refundWindowDays', 'ocppLogRetentionDays'] },
];

const toText = (unit: Unit, v: number | null) => (v === null ? '' : unit === 'money' || unit === 'percent' ? centsToInput(v) : unit === 'minutes' ? String(Math.round(v / 60)) : String(v));

function fromText(unit: Unit, text: string): number | null {
  if (!text.trim()) return null;
  // Pontos-base são centésimos de %: "0,99" vira 99, como em centavos.
  if (unit === 'money' || unit === 'percent') return inputToCents(text);
  const n = Number(text.replace(/\D/g, ''));
  if (!Number.isInteger(n)) return null;
  return unit === 'minutes' ? n * 60 : n;
}

function rangeText(f: (typeof FIELDS)[number]): string {
  if (f.unit === 'money') return `De ${centsToInput(f.min)} a ${centsToInput(f.max)} reais`;
  if (f.unit === 'percent') return `De ${bps(f.min)} a ${bps(f.max)}`;
  if (f.unit === 'minutes') return `De ${f.min / 60} a ${f.max / 60} minutos`;
  return `De ${f.min} a ${f.max} dias`;
}

export default function OperatorPage() {
  const q = useQuery({ queryKey: ['policies'], queryFn: api.policies.get });
  return (
    <>
      <PageHeader title="Operador" description="Regras da rede que o app do motorista e os alertas usam. Toda mudança fica na auditoria com o valor anterior." />
      <QueryView query={q}>{(p) => <PoliciesForm key={JSON.stringify(p)} p={p} />}</QueryView>
    </>
  );
}

function PoliciesForm({ p }: { p: Policies }) {
  const qc = useQueryClient();
  const [v, setV] = useState<Record<Key, string>>(() => Object.fromEntries(FIELDS.map((f) => [f.key, toText(f.unit, p[f.key])])) as Record<Key, string>);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const patch: Partial<Policies> = {};
    const local: Record<string, string> = {};
    for (const f of FIELDS) {
      const n = fromText(f.unit, v[f.key]);
      if (v[f.key].trim() === toText(f.unit, p[f.key])) continue;
      if (n === null || n < f.min || n > f.max) {
        local[f.key] = rangeText(f);
        continue;
      }
      patch[f.key] = n;
    }
    setErrors(local);
    if (Object.keys(local).length) return;
    if (!Object.keys(patch).length) {
      toast.info('Nada mudou.');
      return;
    }
    setBusy(true);
    try {
      await api.policies.update(patch);
      toast.success('Regras salvas. Valem para as próximas recargas e alertas.');
      await qc.invalidateQueries({ queryKey: ['policies'] });
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex max-w-3xl flex-col gap-6" noValidate>
      {GROUPS.map((g) => (
        <Card key={g.title}>
          <CardHeader title={g.title} description={g.description} />
          <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {g.keys.map((k) => {
              const f = FIELDS.find((x) => x.key === k)!;
              return (
                <Field key={k} label={f.label} htmlFor={k} hint={f.hint} error={errors[k]}>
                  <Input
                    id={k}
                    inputMode={f.unit === 'money' || f.unit === 'percent' ? 'decimal' : 'numeric'}
                    prefix={f.unit === 'money' ? 'R$' : undefined}
                    suffix={f.unit === 'minutes' ? 'min' : f.unit === 'days' ? 'dias' : f.unit === 'percent' ? '%' : undefined}
                    value={v[k]}
                    placeholder="Padrão da plataforma"
                    onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value }))}
                    aria-invalid={!!errors[k]}
                  />
                </Field>
              );
            })}
          </CardBody>
        </Card>
      ))}
      <Card>
        <CardHeader title="CO₂ evitado" description="Fator usado no recibo e no histórico do motorista." actions={<UnavailableTag />} />
      </Card>
      <div className="flex justify-end">
        <Button type="submit" variant="dark" loading={busy}>
          Salvar
        </Button>
      </div>
    </form>
  );
}
