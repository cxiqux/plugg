'use client';

/**
 * Monitor › Sessões › detalhe. Valores, estornos e comandos vêm de GET /v1/manage/sessions/{id};
 * o log OCPP, da rota própria. Sessão aberta atualiza a cada 5 s e aceita encerrar e destravar;
 * encerrada aceita estorno até a alçada.
 */
import { dateTime, duration, kwh, money, pct, standardLabel, startChannelLabel, stopReasonLabel, type CommandName } from '@plugga/core';
import { useQuery } from '@tanstack/react-query';
import { LockOpen, Power, Undo2 } from 'lucide-react';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { CommandDialog } from '@/components/command-dialog';
import { QueryView, SessionStateBadge } from '@/components/domain';
import { RefundDialog } from '@/components/refund-dialog';
import { CommandsCard, OcppLogCard, ValuesCard } from '@/components/session-panels';
import { Banner, Button, Card, CardBody, CardHeader, KeyValue, PageHeader, Stat } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';

export default function SessionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const q = useQuery({
    queryKey: ['session', id],
    queryFn: () => api.sessions.get(id),
    refetchInterval: (query) => (query.state.data && ['completed', 'failed'].includes(query.state.data.state) ? false : 5_000),
  });
  const [cmd, setCmd] = useState<CommandName | null>(null);
  const [refund, setRefund] = useState(false);

  return (
    <QueryView query={q}>
      {(s) => {
        const open = !['completed', 'failed'].includes(s.state);
        const canCommand = can('commands.send', s.stationId);
        const refundable = s.amountCents - s.refundedCents;
        const who = s.driver?.name ? `${s.driver.name} · ${s.nickname}` : s.nickname;
        const vehicle = [s.vehicle.brand, s.vehicle.model, s.vehicle.year].filter(Boolean).join(' ');
        return (
          <>
            <PageHeader
              back={{ href: '/sessoes', label: 'Sessões' }}
              title={
                <span className="inline-flex flex-wrap items-center gap-2">
                  {s.nickname} <SessionStateBadge state={s.state} />
                </span>
              }
              description={`${s.stationName} · ${s.connectorCode} (${standardLabel[s.connectorStandard]}) · ${startChannelLabel[s.startChannel]} · início ${dateTime(s.startedAt ?? s.createdAt)}${s.stopReason ? ` · ${stopReasonLabel[s.stopReason]}` : ''}`}
              actions={
                <>
                  {open && canCommand && (
                    <>
                      <Button variant="danger-soft" icon={<Power className="size-4" />} onClick={() => setCmd('stop')}>
                        Encerrar sessão
                      </Button>
                      <Button icon={<LockOpen className="size-4" />} onClick={() => setCmd('unlock')}>
                        Destravar
                      </Button>
                    </>
                  )}
                  {!open && can('refunds.create', s.stationId) && refundable > 0 && (
                    <Button variant="dark" icon={<Undo2 className="size-4" />} onClick={() => setRefund(true)}>
                      Estornar
                    </Button>
                  )}
                </>
              }
            />
            {s.state === 'failed' && s.failureReason && (
              <div className="mb-6">
                <Banner tone="danger" title="A recarga não começou">
                  {s.failureReason}
                </Banner>
              </div>
            )}
            <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Stat label="Energia" value={kwh(s.energyWh)} hint={open && s.powerW ? `Agora a ${(s.powerW / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kW` : undefined} />
              <Stat label={open ? 'Valor parcial' : 'Valor'} value={money(s.amountCents)} hint={s.refundedCents ? `${money(s.refundedCents)} estornado` : undefined} />
              <Stat label="Tempo de carga" value={duration(s.chargeDurationSec)} />
              <Stat label="Tempo parado" value={duration(s.idleDurationSec)} hint={s.idleCents ? `${money(s.idleCents)} de ociosidade` : 'Sem ociosidade cobrada'} tone={s.idleCents ? 'warning' : undefined} />
              <Stat
                label="Bateria"
                value={`${pct(s.socStartPct)} → ${pct(s.socEndPct ?? s.socNowPct)}`}
                hint={s.socStartPct === null && s.socNowPct === null && s.socEndPct === null ? 'O carregador não informou a bateria' : undefined}
              />
            </div>
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_380px]">
              <div className="flex min-w-0 flex-col gap-6">
                <CommandsCard commands={s.commands} />
                {can('ocpp_logs.read', s.stationId) && <OcppLogCard s={s} />}
              </div>
              <div className="flex flex-col gap-6">
                <ValuesCard s={s} />
                <Card>
                  <CardHeader title="Dados da recarga" />
                  <CardBody>
                    <KeyValue
                      items={[
                        ...(s.driver ? [{ label: 'Motorista', value: s.driver.name ?? '—' }] : []),
                        ...(s.driver?.document ? [{ label: 'Documento', value: s.driver.document }] : []),
                        { label: 'Veículo', value: [vehicle || '—', s.vehicle.fipeCode && `FIPE ${s.vehicle.fipeCode}`].filter(Boolean).join(' · ') },
                        { label: 'Pagamento', value: s.payMethod === 'wallet' ? 'Carteira (Pix)' : `Cartão ${s.cardBrand ?? ''}`.trim() },
                        { label: 'Tempo total no eletroposto', value: duration(s.dwellSec) },
                        { label: 'Fim da carga', value: dateTime(s.chargingEndedAt) },
                        { label: 'Cabo desconectado', value: dateTime(s.unpluggedAt) },
                        { label: 'Transação OCPP', value: s.ocppTransactionId ?? '—' },
                      ]}
                    />
                  </CardBody>
                </Card>
              </div>
            </div>
            {cmd && (
              <CommandDialog
                open
                command={cmd}
                target={{ chargerId: s.chargerId, chargerOcppId: `conector ${s.connectorCode}`, connectorId: s.connectorId, sessionId: s.sessionId, context: who }}
                onOpenChange={(v) => !v && setCmd(null)}
              />
            )}
            <RefundDialog session={s} open={refund} onOpenChange={setRefund} />
          </>
        );
      }}
    </QueryView>
  );
}
