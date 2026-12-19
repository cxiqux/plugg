'use client';

/**
 * Monitor › Alertas (RN-M2-06). A API ordena por severidade e idade. Crítico fica aberto até
 * alguém resolver, mesmo com a condição normalizada; alto e info fecham sozinhos quando ela some.
 * Assumir e resolver pedem `alerts.manage` (dono, admin, gerente e técnico).
 */
import { dateTime, messageFor, relative, type Alert, type AlertSeverity } from '@plugga/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Hand } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { QueryView, SeverityBadge, useStations } from '@/components/domain';
import { ReasonDialog } from '@/components/reason-dialog';
import { Badge, Button, Card, EmptyState, PageHeader, Select, Tabs } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useNow } from '@/lib/hooks';

/** Consultas que mudam quando um alerta é assumido ou resolvido. */
const AFFECTED = ['alerts', 'overview', 'monitor', 'dashboard', 'live'];

export default function AlertsPage() {
  const [tab, setTab] = useState<'active' | 'resolved'>('active');
  const [severity, setSeverity] = useState<AlertSeverity | ''>('');
  const [stationId, setStationId] = useState('');
  const stations = useStations();
  const alerts = useQuery({
    queryKey: ['alerts', tab, severity, stationId],
    queryFn: () => api.alerts.list({ status: tab, severity: severity || undefined, stationId: stationId || undefined }),
    refetchInterval: 10_000,
  });

  return (
    <>
      <PageHeader title="Alertas" description="Carregador offline, conector em falha e veículo parado depois da tolerância. Crítico só fecha quando alguém resolve." />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: 'active', label: 'Em aberto' },
            { value: 'resolved', label: 'Resolvidos' },
          ]}
        />
        <div className="flex gap-2">
          <Select aria-label="Severidade" value={severity} onChange={(e) => setSeverity(e.target.value as AlertSeverity | '')} className="w-36">
            <option value="">Severidade</option>
            <option value="critical">Crítico</option>
            <option value="high">Alto</option>
            <option value="info">Info</option>
          </Select>
          <Select aria-label="Estação" value={stationId} onChange={(e) => setStationId(e.target.value)} className="w-52">
            <option value="">Todas as estações</option>
            {(stations.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <QueryView query={alerts}>
        {({ data }) =>
          data.length === 0 ? (
            <Card>
              <EmptyState
                title={tab === 'active' ? 'Nenhum alerta em aberto' : 'Nenhum alerta resolvido'}
                text={tab === 'active' ? 'Offline, falha e ocupação longa aparecem aqui assim que acontecem.' : undefined}
              />
            </Card>
          ) : (
            <Card>
              <ul className="divide-y divide-line">
                {data.map((a) => (
                  <AlertRow key={a.id} alert={a} />
                ))}
              </ul>
              {tab === 'resolved' && data.length >= 100 && <p className="border-t border-line px-5 py-3 text-xs text-muted">Mostrando os 100 mais recentes.</p>}
            </Card>
          )
        }
      </QueryView>
    </>
  );
}

function AlertRow({ alert: a }: { alert: Alert }) {
  const qc = useQueryClient();
  const can = useCan();
  const now = useNow(30_000);
  const [resolving, setResolving] = useState(false);
  const [busy, setBusy] = useState(false);
  const manage = can('alerts.manage', a.stationId);
  const refresh = () => qc.invalidateQueries({ predicate: (q) => AFFECTED.includes(String(q.queryKey[0])) });
  const where = a.stationName ?? 'Estação';

  async function assume() {
    setBusy(true);
    try {
      await api.alerts.assume(a.id);
      toast.success('Alerta assumido. Ele fica com você até resolver.');
      await refresh();
    } catch (e) {
      toast.error(messageFor(e));
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <SeverityBadge severity={a.severity} />
        <div className="min-w-0">
          <p className="font-medium">{a.title}</p>
          <p className="text-sm text-muted">
            <Link href={`/monitor?estacao=${a.stationId}`} className="hover:underline">
              {where}
            </Link>
            {a.sessionId && (
              <>
                {' · '}
                <Link href={`/sessoes/${a.sessionId}`} className="text-brand hover:underline">
                  ver sessão
                </Link>
              </>
            )}
          </p>
          <p className="mt-1 text-xs text-muted">
            Aberto {relative(a.createdAt, now)} ({dateTime(a.createdAt)})
            {a.status === 'assumed' && ` · com ${a.owner?.name ?? 'alguém da equipe'} ${relative(a.assumedAt, now)}`}
            {a.status === 'resolved' &&
              (a.resolutionNote ? ` · resolvido por ${a.owner?.name ?? 'alguém da equipe'} ${relative(a.resolvedAt, now)}` : ` · fechou sozinho ${relative(a.resolvedAt, now)}`)}
          </p>
          {a.resolutionNote && <p className="mt-1 text-[13px] text-slate">“{a.resolutionNote}”</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {a.status !== 'resolved' && a.conditionCleared && <Badge tone="success">Condição normalizou</Badge>}
        {a.status === 'open' && !a.owner && <Badge tone="warning">Sem responsável</Badge>}
        {manage && a.status === 'open' && (
          <Button size="sm" icon={<Hand className="size-3.5" />} loading={busy} onClick={assume}>
            Assumir
          </Button>
        )}
        {manage && a.status !== 'resolved' && (
          <Button size="sm" variant="dark" onClick={() => setResolving(true)}>
            Resolver
          </Button>
        )}
      </div>
      <ReasonDialog
        open={resolving}
        onOpenChange={setResolving}
        title="Resolver alerta"
        description={`${a.title} · ${where}`}
        label="O que foi feito"
        placeholder="Ex.: disjuntor religado, carregador voltou a mandar heartbeat"
        minLength={3}
        confirmLabel="Resolver"
        onConfirm={async (note) => {
          await api.alerts.resolve(a.id, note);
          toast.success('Alerta resolvido.');
          await refresh();
        }}
      >
        {a.severity === 'critical' && !a.conditionCleared && (
          <p className="rounded-md bg-warning-bg px-3 py-2 text-sm text-warning">A condição ainda existe. Resolva só se a equipe já está cuidando dela fora do sistema.</p>
        )}
      </ReasonDialog>
    </li>
  );
}
