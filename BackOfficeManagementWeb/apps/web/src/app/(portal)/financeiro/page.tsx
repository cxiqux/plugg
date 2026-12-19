'use client';

/**
 * Financeiro › Repasses. O dia vem de /finance/daily: bruto − estornos − taxa da plataforma − custo
 * do gateway = líquido. O dia aberto mostra só bruto, taxa e estornos (gateway e líquido saem no
 * fechamento, às 06:00 do dia seguinte). O histórico vem de /finance/payouts, só dias fechados.
 */
import { addDays, dateTime, dayFull, dayLabel, int, money, spDate, type DailyFinance } from '@plugga/core';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { QueryView, UnavailableTag } from '@/components/domain';
import { Badge, Banner, Card, CardBody, CardHeader, EmptyState, Input, PageHeader, Table, Td, Th, cn } from '@/components/ui';
import { api } from '@/lib/api';

export default function FinancePage() {
  const today = spDate();
  const [date, setDate] = useState(addDays(today, -1));
  const from = addDays(today, -29);
  const daily = useQuery({ queryKey: ['finance', 'daily', date], queryFn: () => api.finance.daily(date) });
  const history = useQuery({ queryKey: ['finance', 'payouts', from, today], queryFn: () => api.finance.payouts({ from, to: today }) });

  return (
    <>
      <PageHeader
        title="Repasses"
        description="Quanto a rede recebe por dia, depois dos estornos, da taxa da plataforma e do custo do gateway. O dia fecha às 06:00 do dia seguinte, com a conciliação."
        actions={<Input aria-label="Dia" type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} className="w-44" />}
      />
      <div className="grid grid-cols-1 gap-6 2xl:grid-cols-[400px_1fr]">
        <QueryView query={daily}>{(d) => <DayCard d={d} />}</QueryView>
        <Card>
          <CardHeader title="Últimos 30 dias fechados" description="Clique num dia para ver o detalhe." />
          <QueryView query={history}>
            {({ data, totals }) =>
              data.length === 0 ? (
                <EmptyState title="Nenhum dia fechado no período" text="O fechamento roda às 06:00 do dia seguinte, depois que o extrato do gateway chega." />
              ) : (
                <Table>
                  <thead>
                    <tr>
                      <Th>Dia</Th>
                      <Th align="right">Sessões</Th>
                      <Th align="right">Bruto</Th>
                      <Th align="right">Estornos</Th>
                      <Th align="right">Plataforma</Th>
                      <Th align="right">Gateway</Th>
                      <Th align="right">Líquido</Th>
                      <Th>Conciliação</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...data].reverse().map((d) => (
                      <tr key={d.day} onClick={() => setDate(d.day)} className={cn('cursor-pointer hover:bg-ink/[0.03]', d.day === date && 'bg-brand/10')}>
                        <Td className="text-sm whitespace-nowrap">{dayLabel(d.day)}</Td>
                        <Td align="right">{int(d.sessions)}</Td>
                        <Td align="right">{money(d.gross)}</Td>
                        <Td align="right">{d.refunds ? `−${money(d.refunds)}` : '—'}</Td>
                        <Td align="right">−{money(d.fee5)}</Td>
                        <Td align="right">−{money(d.gateway)}</Td>
                        <Td align="right" className="font-semibold">
                          {money(d.net)}
                        </Td>
                        <Td>{d.reconciled ? <Badge tone="success">Conciliado</Badge> : <Badge tone="warning">Não conciliado</Badge>}</Td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="font-semibold">
                      <Td>{data.length} dia{data.length === 1 ? '' : 's'}</Td>
                      <Td />
                      <Td align="right">{money(totals.gross)}</Td>
                      <Td align="right">−{money(totals.refunds)}</Td>
                      <Td align="right">−{money(totals.fee5)}</Td>
                      <Td align="right">−{money(totals.gateway)}</Td>
                      <Td align="right">{money(totals.net)}</Td>
                      <Td />
                    </tr>
                  </tfoot>
                </Table>
              )
            }
          </QueryView>
        </Card>
      </div>
    </>
  );
}

function DayCard({ d }: { d: DailyFinance }) {
  const pct = (d.feeBps / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const rows: { label: string; value: number | null; sign: '' | '−'; hint?: string }[] = [
    { label: 'Recargas cobradas (bruto)', value: d.gross, sign: '', hint: d.sessions !== undefined ? `${int(d.sessions)} sessões no dia` : undefined },
    { label: 'Estornos do dia', value: d.refunds, sign: '−' },
    { label: `Taxa da plataforma (${pct}%)`, value: d.fee5, sign: '−' },
    { label: 'Custo do gateway', value: d.gateway, sign: '−', hint: d.gateway === null ? 'Sai no fechamento do dia' : undefined },
  ];
  return (
    <Card className="self-start">
      <CardHeader
        title={dayFull(d.day)}
        description="Repasse do dia"
        actions={
          !d.closed ? (
            <Badge>Em aberto</Badge>
          ) : d.reconciled ? (
            <Badge tone="success">Conciliado</Badge>
          ) : d.openDivergences > 0 ? (
            <Badge tone="warning">Com divergência</Badge>
          ) : (
            <Badge tone="neutral">Não conciliado</Badge>
          )
        }
      />
      <CardBody className="flex flex-col gap-4">
        <dl className="flex flex-col">
          {rows.map((r) => (
            <div key={r.label} className="flex items-start justify-between gap-3 border-b border-line py-2.5 text-sm">
              <dt>
                <span className="text-slate">{r.label}</span>
                {r.hint && <span className="block text-xs text-muted">{r.hint}</span>}
              </dt>
              <dd className="tnum whitespace-nowrap">{r.value === null ? '—' : `${r.sign && r.value ? r.sign : ''}${money(r.value)}`}</dd>
            </div>
          ))}
          <div className="flex items-start justify-between gap-3 border-b border-line py-2.5 text-sm">
            <dt className="text-slate">Devoluções por MED</dt>
            <dd>
              <UnavailableTag />
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 pt-3">
            <dt className="font-medium">Líquido para o operador</dt>
            <dd className="tnum font-display text-2xl font-bold">{d.net === null ? '—' : money(d.net)}</dd>
          </div>
        </dl>
        {d.note && <p className="text-[13px] text-muted">{d.note}</p>}
        {d.openDivergences > 0 ? (
          <Banner
            tone="warning"
            title={`${d.openDivergences} divergência${d.openDivergences === 1 ? '' : 's'} em aberto`}
            action={
              <Link href={`/financeiro/conciliacao?dia=${d.day}`} className="inline-flex items-center gap-1 text-[13px] font-medium hover:underline">
                Resolver <ArrowUpRight className="size-3.5" />
              </Link>
            }
          >
            Diferença acima de R$ 1 não fecha sozinha. O dia fica conciliado quando todas forem resolvidas.
          </Banner>
        ) : (
          d.closed && d.computedAt && <p className="text-[13px] text-muted">Fechado {dateTime(d.computedAt)}.</p>
        )}
      </CardBody>
    </Card>
  );
}
