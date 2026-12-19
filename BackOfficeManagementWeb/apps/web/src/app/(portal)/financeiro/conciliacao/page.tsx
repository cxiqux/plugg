'use client';

/**
 * Financeiro › Conciliação. Divergências entre o extrato do gateway e o extrato interno (RN-M3-04:
 * diferença acima de R$ 1 não fecha sozinha). Quem tem `finance.manage` resolve como "confirmada"
 * (fica explicada) ou "estornada" (o estorno já foi feito na sessão), com nota de 8+ caracteres.
 */
import { dateTime, dayFull, money, reconciliationKindLabel, type ReconciliationItem, type ReconciliationStatus } from '@plugga/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { QueryView } from '@/components/domain';
import { ReasonDialog } from '@/components/reason-dialog';
import { Badge, Button, Card, EmptyState, PageHeader, Table, Tabs, Td, Th, cn } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';

const REF: Record<NonNullable<ReconciliationItem['refType']>, string> = { pix_charge: 'Pix', card_payment: 'Cartão' };

export default function ReconciliationPage() {
  const router = useRouter();
  const params = useSearchParams();
  const can = useCan();
  const day = params.get('dia') ?? undefined;
  const [tab, setTab] = useState<ReconciliationStatus>('open');
  const [resolving, setResolving] = useState<ReconciliationItem | null>(null);
  const [resolution, setResolution] = useState<'confirmed' | 'refunded'>('confirmed');
  const qc = useQueryClient();
  const items = useQuery({ queryKey: ['finance', 'items', tab, day], queryFn: () => api.finance.items({ status: tab, date: day }) });
  const manage = can('finance.manage');

  return (
    <>
      <PageHeader title="Conciliação" description="Divergências entre o extrato do gateway e o extrato interno, apuradas no fechamento de cada dia." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'open', label: 'Em aberto' },
            { value: 'confirmed', label: 'Confirmadas' },
            { value: 'refunded', label: 'Estornadas' },
          ]}
        />
        {day && (
          <Badge tone="info">
            {dayFull(day)}
            <button className="ml-1 underline" onClick={() => router.replace('/financeiro/conciliacao')}>
              limpar
            </button>
          </Badge>
        )}
      </div>
      <Card>
        <QueryView query={items}>
          {({ data }) =>
            data.length === 0 ? (
              <EmptyState
                title={tab === 'open' ? 'Nenhuma divergência em aberto' : tab === 'confirmed' ? 'Nenhuma divergência confirmada' : 'Nenhuma divergência estornada'}
                text={tab === 'open' ? 'Tudo bateu com o extrato do gateway.' : undefined}
              />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>Dia</Th>
                    <Th>Tipo</Th>
                    <Th>Referência</Th>
                    <Th align="right">Interno</Th>
                    <Th align="right">Gateway</Th>
                    <Th align="right">Diferença</Th>
                    <Th>{tab === 'open' ? '' : 'Resolução'}</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((i) => (
                    <tr key={i.id}>
                      <Td className="text-sm whitespace-nowrap">{dayFull(i.day)}</Td>
                      <Td>
                        <Badge tone="warning">{reconciliationKindLabel[i.kind]}</Badge>
                      </Td>
                      <Td className="text-[12px]">
                        {i.refType && <span className="text-muted">{REF[i.refType]} </span>}
                        <span className="font-mono break-all">{i.gatewayPaymentId ?? i.refId ?? '—'}</span>
                      </Td>
                      <Td align="right">{money(i.expectedCents)}</Td>
                      <Td align="right">{money(i.gatewayCents)}</Td>
                      <Td align="right" className={cn(i.diffCents < 0 ? 'text-danger' : i.diffCents > 0 ? 'text-success' : undefined)}>
                        {i.diffCents > 0 ? '+' : ''}
                        {money(i.diffCents)}
                      </Td>
                      <Td>
                        {i.status === 'open' ? (
                          manage && (
                            <Button size="sm" variant="dark" onClick={() => setResolving(i)}>
                              Resolver
                            </Button>
                          )
                        ) : (
                          <p className="max-w-xs text-[13px]">
                            {i.note}
                            <span className="block text-xs text-muted">
                              {i.resolvedBy?.name ?? '—'} · {dateTime(i.resolvedAt)}
                            </span>
                          </p>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )
          }
        </QueryView>
      </Card>
      <ReasonDialog
        open={!!resolving}
        onOpenChange={(v) => {
          if (!v) {
            setResolving(null);
            setResolution('confirmed');
          }
        }}
        title="Resolver divergência"
        description={resolving ? `${reconciliationKindLabel[resolving.kind]} · diferença de ${money(resolving.diffCents)}` : undefined}
        label="O que foi conferido"
        placeholder="Ex.: Pix conferido no extrato do gateway; tarifa lançada a menor pelo banco"
        confirmLabel="Marcar como resolvida"
        onConfirm={async (note) => {
          if (!resolving) return;
          const r = await api.finance.resolveItem(resolving.id, { resolution, note });
          toast.success(r.dayReconciled ? 'Divergência resolvida. O dia ficou conciliado.' : 'Divergência resolvida.');
          await qc.invalidateQueries({ queryKey: ['finance'] });
        }}
      >
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Resolução">
          {(
            [
              ['confirmed', 'Confirmada', 'A diferença está explicada e não precisa de devolução.'],
              ['refunded', 'Estornada', 'O valor foi devolvido ao motorista pelo estorno da sessão.'],
            ] as const
          ).map(([value, label, hint]) => (
            <label key={value} className={cn('flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2 text-sm', resolution === value ? 'border-brand' : 'border-line')}>
              <input type="radio" name="resolution" className="mt-0.5 accent-[var(--brand)]" checked={resolution === value} onChange={() => setResolution(value)} />
              <span>
                <span className="font-medium">{label}</span>
                <span className="block text-xs text-muted">{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </ReasonDialog>
    </>
  );
}
