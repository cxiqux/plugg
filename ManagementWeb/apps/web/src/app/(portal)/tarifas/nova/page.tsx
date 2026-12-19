'use client';

import {
  activeTariffFor,
  centsToInput,
  dateTime,
  daysText,
  duration,
  effectivePrices,
  fieldErrors,
  inputToCents,
  isoToLocalInput,
  localInputToIso,
  messageFor,
  money,
  periodsError,
  price,
  tariffCurrentLabel,
  weekdayOfIso,
  weekdayShort,
  type CurrentType,
  type TariffInput,
  type TariffPeriod,
  type TariffPrices,
} from '@plugga/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useStations } from '@/components/domain';
import { Banner, Button, Card, CardBody, CardHeader, Field, Input, KeyValue, PageHeader, Select, cn } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { focusFirstInvalid, useNow } from '@/lib/hooks';

interface PeriodForm {
  days: number[];
  from: string;
  to: string;
  kwh: string;
  minute: string;
  session: string;
}

const ISO_DAYS = [1, 2, 3, 4, 5, 6, 7];
/** Segunda, 23/11/2026, 00:00 em São Paulo: base da simulação por dia da semana. */
const SIM_MONDAY = new Date('2026-11-23T00:00:00-03:00').getTime();

/** Próxima segunda às 00:00 de São Paulo, como sugestão de vigência. */
function nextMondayLocal(): string {
  const d = new Date(Date.now() - 3 * 3_600_000);
  const add = (8 - d.getUTCDay()) % 7 || 7;
  d.setUTCDate(d.getUTCDate() + add);
  return `${d.toISOString().slice(0, 10)}T00:00`;
}

const minutesToSec = (t: string) => Math.round(Number(t.trim().replace(',', '.')) * 60);
const numberOf = (t: string) => Number(t.trim().replace(',', '.')) || 0;

/** Centavos de um campo de preço: vazio vira 0 quando `optional`. */
function cents(text: string, optional: boolean): number | null {
  if (!text.trim()) return optional ? 0 : null;
  return inputToCents(text);
}

/** O Next guarda a página escondida (Cache Components) com o que foi digitado; a chave nova zera o formulário depois de enviar. */
export default function NewTariffPage() {
  const [round, setRound] = useState(0);
  return <NewTariffForm key={round} onCreated={() => setRound((r) => r + 1)} />;
}

function NewTariffForm({ onCreated }: { onCreated: () => void }) {
  const can = useCan();
  // Dono e admin publicam direto; a proposta do financeiro espera um deles.
  const publishes = can('tariffs.approve');
  const router = useRouter();
  const qc = useQueryClient();
  const stations = useStations();
  const tariffs = useQuery({ queryKey: ['tariffs'], queryFn: () => api.tariffs.list(), enabled: can('tariffs.draft') });
  const now = useNow(60_000);

  const [name, setName] = useState('');
  /** O cliente só define preço das estações dele; a tarifa da rede é da RecarPlug. */
  const [target, setTarget] = useState<string>('');
  const [current, setCurrent] = useState<'both' | CurrentType>('both');
  const [kwh, setKwh] = useState('2,09');
  const [minute, setMinute] = useState('');
  const [session, setSession] = useState('');
  const [idle, setIdle] = useState('1,00');
  const [grace, setGrace] = useState('10');
  const [cap, setCap] = useState('30,00');
  const [periods, setPeriods] = useState<PeriodForm[]>([]);
  const [validFrom, setValidFrom] = useState(nextMondayLocal);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Simulação
  const [simKwh, setSimKwh] = useState('30');
  const [simMin, setSimMin] = useState('40');
  const [simIdle, setSimIdle] = useState('15');
  const [simStart, setSimStart] = useState('18:30');
  const [simDay, setSimDay] = useState(3);

  if (!can('tariffs.draft')) return <Banner tone="warning">Só dono, admin e financeiro propõem tarifa.</Banner>;

  const prices: TariffPrices = {
    kwhCents: cents(kwh, false) ?? 0,
    minuteCents: cents(minute, true) ?? 0,
    sessionCents: cents(session, true) ?? 0,
    idleCents: cents(idle, true) ?? 0,
    idleGraceSec: minutesToSec(grace) || 0,
    idleCapCents: cents(cap, true) ?? 0,
  };
  const periodsInput: TariffPeriod[] = periods.map((p) => ({
    days: [...p.days].sort((a, b) => a - b),
    from: p.from,
    to: p.to,
    kwhCents: cents(p.kwh, false) ?? 0,
    ...(p.minute.trim() ? { minuteCents: cents(p.minute, true) ?? 0 } : {}),
    ...(p.session.trim() ? { sessionCents: cents(p.session, true) ?? 0 } : {}),
  }));
  const onlyStation = stations.data?.length === 1 ? stations.data[0]!.id : '';
  const chosen = target || onlyStation;
  const stationId = chosen === '' ? null : chosen;
  const currentValue: CurrentType | null = current === 'both' ? null : current;

  /** Regras da API, com mensagens em português. */
  function validate(at: number): Record<string, string> {
    const e: Record<string, string> = {};
    const n = name.trim();
    if (n.length < 2 || n.length > 80) e.name = 'De 2 a 80 caracteres';
    if (!chosen) e.stationId = 'Escolha a estação';
    const checkPrice = (k: string, text: string, max: number, optional: boolean) => {
      const c = cents(text, optional);
      if (c === null || c < 0 || c > max) e[k] = optional ? `De R$ 0,00 a ${centsToInput(max)}` : `Informe de R$ 0,00 a ${centsToInput(max)}`;
    };
    checkPrice('prices.kwhCents', kwh, 100_000, false);
    checkPrice('prices.minuteCents', minute, 100_000, true);
    checkPrice('prices.sessionCents', session, 1_000_000, true);
    checkPrice('prices.idleCents', idle, 100_000, true);
    checkPrice('prices.idleCapCents', cap, 10_000_000, true);
    const g = minutesToSec(grace);
    if (!Number.isFinite(g) || g < 0 || g > 86_400) e['prices.idleGraceSec'] = 'De 0 a 1.440 min';
    periods.forEach((p, i) => {
      const c = cents(p.kwh, false);
      if (c === null || c < 0 || c > 100_000) e[`periods.${i}.kwhCents`] = 'Informe o preço';
      if (p.minute.trim() && (cents(p.minute, true) ?? -1) < 0) e[`periods.${i}.minuteCents`] = 'Preço inválido';
      if (p.session.trim() && (cents(p.session, true) ?? -1) < 0) e[`periods.${i}.sessionCents`] = 'Preço inválido';
    });
    const pe = periodsError(periodsInput);
    if (pe) e[`periods.${pe.index}`] = pe.message;
    if (!validFrom || new Date(localInputToIso(validFrom)).getTime() <= at) e.validFrom = 'Escolha uma data e hora no futuro';
    return e;
  }

  // Prévia: uma sessão que começa no dia e hora escolhidos (São Paulo).
  const [hh, mm] = simStart.split(':').map(Number);
  const simAt = new Date(SIM_MONDAY + (simDay - 1) * 86_400_000 + ((hh ?? 0) * 60 + (mm ?? 0)) * 60_000);
  const eff = effectivePrices(prices, periodsInput, simAt);
  const idleSec = numberOf(simIdle) * 60;
  const sim = price(eff, { energyWh: numberOf(simKwh) * 1000, chargeSec: numberOf(simMin) * 60, idleSec });
  const currentNow = (currentValue ? [currentValue] : (['ac', 'dc'] as CurrentType[])).map((c) => ({ c, t: activeTariffFor(tariffs.data?.data ?? [], stationId, c) }));

  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const form = ev.currentTarget;
    setError(null);
    // Relógio do useNow (a API confere de novo e recusa vigência no passado).
    const local = validate(now);
    setErrors(local);
    if (Object.keys(local).length) {
      setError('Confira os campos destacados.');
      focusFirstInvalid(form);
      return;
    }
    setBusy(true);
    const input: TariffInput = { name: name.trim(), stationId, current: currentValue, prices, periods: periodsInput, validFrom: localInputToIso(validFrom) };
    try {
      const draft = await api.tariffs.create(input);
      if (publishes) {
        try {
          await api.tariffs.approve(draft.id);
          toast.success(`Tarifa publicada. Entra em vigor em ${dateTime(draft.validFrom)} para sessões novas.`);
        } catch (x) {
          // O rascunho já existe: criar de novo duplicaria.
          toast.error(`A tarifa foi salva, mas não publicada. Aprove em "Aguardando aprovação". ${messageFor(x)}`);
        }
      } else {
        toast.success('Tarifa enviada. O dono ou um administrador precisa aprovar antes da vigência.');
      }
      await qc.invalidateQueries({ queryKey: ['tariffs'] });
      onCreated();
      router.push('/tarifas');
    } catch (x) {
      setErrors(fieldErrors(x));
      setError(messageFor(x));
      focusFirstInvalid(form);
    } finally {
      setBusy(false);
    }
  }

  const err = (k: string) => errors[k];
  const setPeriod = (i: number, patch: Partial<PeriodForm>) => setPeriods((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <>
      <PageHeader title="Nova tarifa" back={{ href: '/tarifas', label: 'Tarifas' }} />
      <form onSubmit={submit} className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_360px]" noValidate>
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader title="Identificação, alvo e vigência" />
            <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Nome" required className="sm:col-span-2" htmlFor="name" error={err('name')} hint="Aparece no histórico e na trilha. Ex.: Rede DC dezembro">
                <Input id="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-invalid={!!err('name')} />
              </Field>
              <Field label="Vale para" htmlFor="target" error={err('stationId')}>
                <Select id="target" value={chosen} onChange={(e) => setTarget(e.target.value)} aria-invalid={!!err('stationId')}>
                  <option value="">Escolha a estação</option>
                  {(stations.data ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Corrente" htmlFor="current" error={err('current')} hint="A tarifa da corrente vence a que vale para as duas.">
                <Select id="current" value={current} onChange={(e) => setCurrent(e.target.value as 'both' | CurrentType)}>
                  <option value="both">AC e DC</option>
                  <option value="ac">Só AC</option>
                  <option value="dc">Só DC</option>
                </Select>
              </Field>
              <Field
                label="Vigência a partir de"
                required
                className="sm:col-span-2"
                hint="Horário de São Paulo. Sessão aberta nessa hora continua no preço antigo."
                error={err('validFrom')}
                htmlFor="validFrom"
              >
                <Input
                  id="validFrom"
                  type="datetime-local"
                  value={validFrom}
                  min={isoToLocalInput(new Date(now + 5 * 60_000).toISOString())}
                  onChange={(e) => setValidFrom(e.target.value)}
                  aria-invalid={!!err('validFrom')}
                  className="sm:max-w-64"
                />
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Preço" description="Energia por kWh fora das janelas. Minuto e taxa por sessão são opcionais." />
            <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field label="Energia" required htmlFor="kwh" error={err('prices.kwhCents')}>
                <Input id="kwh" prefix="R$" suffix="/kWh" inputMode="decimal" value={kwh} onChange={(e) => setKwh(e.target.value)} aria-invalid={!!err('prices.kwhCents')} />
              </Field>
              <Field label="Tempo de carga" htmlFor="minute" hint="Opcional" error={err('prices.minuteCents')}>
                <Input id="minute" prefix="R$" suffix="/min" inputMode="decimal" value={minute} onChange={(e) => setMinute(e.target.value)} aria-invalid={!!err('prices.minuteCents')} />
              </Field>
              <Field label="Taxa por sessão" htmlFor="session" hint="Opcional" error={err('prices.sessionCents')}>
                <Input id="session" prefix="R$" inputMode="decimal" value={session} onChange={(e) => setSession(e.target.value)} aria-invalid={!!err('prices.sessionCents')} />
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Ociosidade" description="Carro plugado depois do fim da carga. Conector com falha não gera ociosidade." />
            <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field label="Preço" htmlFor="idle" hint="0 = sem cobrança" error={err('prices.idleCents')}>
                <Input id="idle" prefix="R$" suffix="/min" inputMode="decimal" value={idle} onChange={(e) => setIdle(e.target.value)} aria-invalid={!!err('prices.idleCents')} />
              </Field>
              <Field label="Tolerância" htmlFor="grace" error={err('prices.idleGraceSec')}>
                <Input id="grace" suffix="min" inputMode="numeric" value={grace} onChange={(e) => setGrace(e.target.value)} aria-invalid={!!err('prices.idleGraceSec')} />
              </Field>
              <Field label="Teto" htmlFor="cap" hint="0 = sem teto" error={err('prices.idleCapCents')}>
                <Input id="cap" prefix="R$" inputMode="decimal" value={cap} onChange={(e) => setCap(e.target.value)} aria-invalid={!!err('prices.idleCapCents')} />
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Janelas de horário"
              description="Preço próprio por dia e hora (até 28). A janela vale pelo início da sessão, para a sessão inteira, e pode cruzar a meia-noite."
              actions={
                <Button
                  size="sm"
                  icon={<Plus className="size-3.5" />}
                  disabled={periods.length >= 28}
                  onClick={() =>
                    setPeriods((l) => [...l, { days: [1, 2, 3, 4, 5], from: '18:00', to: '21:00', kwh: centsToInput((inputToCents(kwh) ?? 0) + 50), minute: '', session: '' }])
                  }
                >
                  Janela
                </Button>
              }
            />
            <CardBody className="flex flex-col gap-3">
              {periods.length === 0 && <p className="text-sm text-muted">Sem janela: o mesmo preço o dia todo.</p>}
              {err('periods') && <p className="text-xs text-danger">{err('periods')}</p>}
              {periods.map((w, i) => (
                <div key={i} className="flex flex-col gap-3 rounded-xl border border-line p-3">
                  <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-[128px_128px_1fr_1fr_1fr_auto]">
                    <Field label="De" htmlFor={`wf-${i}`} error={err(`periods.${i}.from`)}>
                      <Input id={`wf-${i}`} type="time" value={w.from} onChange={(e) => setPeriod(i, { from: e.target.value })} aria-invalid={!!err(`periods.${i}.from`) || !!err(`periods.${i}`)} />
                    </Field>
                    <Field label="Até" htmlFor={`wt-${i}`} error={err(`periods.${i}.to`)}>
                      <Input id={`wt-${i}`} type="time" value={w.to} onChange={(e) => setPeriod(i, { to: e.target.value })} aria-invalid={!!err(`periods.${i}.to`)} />
                    </Field>
                    <Field label="Energia" htmlFor={`wk-${i}`} error={err(`periods.${i}.kwhCents`)}>
                      <Input id={`wk-${i}`} prefix="R$" suffix="/kWh" inputMode="decimal" value={w.kwh} onChange={(e) => setPeriod(i, { kwh: e.target.value })} aria-invalid={!!err(`periods.${i}.kwhCents`)} />
                    </Field>
                    <Field label="Minuto" htmlFor={`wm-${i}`} hint="Opcional" error={err(`periods.${i}.minuteCents`)}>
                      <Input id={`wm-${i}`} prefix="R$" inputMode="decimal" value={w.minute} onChange={(e) => setPeriod(i, { minute: e.target.value })} />
                    </Field>
                    <Field label="Por sessão" htmlFor={`ws-${i}`} hint="Opcional" error={err(`periods.${i}.sessionCents`)}>
                      <Input id={`ws-${i}`} prefix="R$" inputMode="decimal" value={w.session} onChange={(e) => setPeriod(i, { session: e.target.value })} />
                    </Field>
                    <Button variant="ghost" className="mt-6" aria-label={`Remover janela ${i + 1}`} icon={<Trash className="size-4" />} onClick={() => setPeriods((l) => l.filter((_, j) => j !== i))} />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`Dias da janela ${i + 1}`}>
                    {ISO_DAYS.map((d) => {
                      const on = w.days.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setPeriod(i, { days: on ? w.days.filter((y) => y !== d) : [...w.days, d] })}
                          className={cn('rounded-lg border px-2.5 py-1 text-xs font-medium', on ? 'border-brand bg-brand text-brand-ink' : 'border-line-strong text-slate hover:border-ink')}
                        >
                          {weekdayShort[weekdayOfIso(d)]}
                        </button>
                      );
                    })}
                    {w.days.length > 0 && <span className="ml-1 text-xs text-muted">{daysText(w.days)}</span>}
                  </div>
                  {(err(`periods.${i}`) || err(`periods.${i}.days`)) && <p className="text-xs text-danger">{err(`periods.${i}`) ?? err(`periods.${i}.days`)}</p>}
                </div>
              ))}
            </CardBody>
          </Card>

          {error && (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          )}
          <div className="flex justify-end">
            <Button type="submit" variant="dark" loading={busy}>
              {publishes ? 'Publicar tarifa' : 'Enviar para aprovação'}
            </Button>
          </div>
        </div>

        <aside className="flex flex-col gap-6 xl:sticky xl:top-6 xl:self-start">
          <Card>
            <CardHeader title="Simular uma recarga" description="Quanto o motorista pagaria com este preço." />
            <CardBody className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Energia" htmlFor="sim-kwh">
                  <Input id="sim-kwh" suffix="kWh" inputMode="decimal" value={simKwh} onChange={(e) => setSimKwh(e.target.value)} />
                </Field>
                <Field label="Carga" htmlFor="sim-min">
                  <Input id="sim-min" suffix="min" inputMode="numeric" value={simMin} onChange={(e) => setSimMin(e.target.value)} />
                </Field>
                <Field label="Parado depois" htmlFor="sim-idle">
                  <Input id="sim-idle" suffix="min" inputMode="numeric" value={simIdle} onChange={(e) => setSimIdle(e.target.value)} />
                </Field>
                <Field label="Início" htmlFor="sim-start" className="col-span-2">
                  <div className="grid grid-cols-[96px_1fr] gap-2">
                    <Select aria-label="Dia" value={simDay} onChange={(e) => setSimDay(Number(e.target.value))}>
                      {ISO_DAYS.map((d) => (
                        <option key={d} value={d}>
                          {weekdayShort[weekdayOfIso(d)]}
                        </option>
                      ))}
                    </Select>
                    <Input id="sim-start" type="time" value={simStart} onChange={(e) => setSimStart(e.target.value)} />
                  </div>
                </Field>
              </div>
              <KeyValue
                items={[
                  { label: `Energia${eff.period ? ` (janela ${eff.period.from}–${eff.period.to})` : ''} · ${money(eff.kwhCents)}/kWh`, value: money(sim.energyCents) },
                  { label: 'Tempo e taxa por sessão', value: money(sim.timeCents) },
                  { label: `Ociosidade (${duration(Math.max(0, idleSec - prices.idleGraceSec))} cobrados)`, value: money(sim.idleCents) },
                  { label: 'Total', value: money(sim.amountCents), strong: true },
                ]}
              />
              {currentNow.some((x) => x.t) && (
                <p className="text-xs text-muted">
                  Hoje esse alvo cobra{' '}
                  {currentNow
                    .filter((x) => x.t)
                    .map((x) => `${currentNow.length > 1 ? `${tariffCurrentLabel(x.c)} ` : ''}${money(x.t?.prices.kwhCents)}/kWh`)
                    .join(' e ')}
                  .
                </p>
              )}
            </CardBody>
          </Card>
        </aside>
      </form>
    </>
  );
}
