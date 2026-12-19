'use client';

/**
 * Painel › Relatórios. Exportação em CSV (`;` e BOM, até 93 dias). A API grava cada exportação
 * (quem, relatório, período, linhas) antes de entregar o arquivo (RN-M3-06). Cada relatório pede
 * a sua permissão: o menu só mostra os que o perfil pode baixar.
 */
import { addDays, dateTime, exportableReports, exportReportLabel, int, messageFor, spDate, type ExportReport } from '@plugga/core';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Banner, Button, Card, CardBody, CardHeader, EmptyState, ErrorState, Field, Input, Loading, PageHeader, Table, Td, Th, cn } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';
import { downloadBlob } from '@/lib/hooks';

const MAX_DAYS = 93;

const DESCRIPTION: Record<ExportReport, string> = {
  sessions: 'Uma linha por recarga: estação, conector, FIPE, bateria na chegada e na saída, energia, tempos, pagamento, valor, ociosidade e motivo do fim. Sem nome e sem CPF.',
  finance: 'Repasse de cada dia fechado: sessões, bruto, taxa da plataforma, gateway, estornos, líquido e se conciliou.',
  refunds: 'Cada estorno: sessão, meio (carteira ou cartão), valor, situação, motivo e quem fez.',
  drivers: 'Motoristas da rede com CPF mascarado, situação, cadastro e quantas recargas fizeram no período.',
  commands: 'Comandos enviados aos carregadores: carregador, comando, motivo, quem enviou e a resposta.',
};

const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

export default function ReportsPage() {
  const me = useMe();
  const can = useCan();
  const qc = useQueryClient();
  const reports = exportableReports(me);
  const today = spDate();
  const [report, setReport] = useState<ExportReport>(reports[0] ?? 'sessions');
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState(false);
  const span = from && to ? days(from, to) : 0;
  const rangeError = span < 1 ? 'O início vem antes do fim.' : span > MAX_DAYS ? `No máximo ${MAX_DAYS} dias por arquivo.` : null;

  async function download() {
    setBusy(true);
    try {
      const { filename, blob } = await api.exportCsv({ report, from, to });
      downloadBlob(filename, blob);
      toast.success('Arquivo baixado. A exportação ficou registrada com o seu nome.');
      await qc.invalidateQueries({ queryKey: ['exports-audit'] });
    } catch (e) {
      toast.error(messageFor(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Relatórios" description="Exportação em CSV, separado por ponto e vírgula: abre direto no Excel. Datas em dias de São Paulo." />
      {reports.length === 0 ? (
        <Banner tone="info">Seu perfil não exporta relatórios.</Banner>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px]">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Relatório">
              {reports.map((r) => (
                <button
                  key={r}
                  role="radio"
                  aria-checked={report === r}
                  onClick={() => setReport(r)}
                  className={cn('rounded-lg border bg-surface p-4 text-left transition', report === r ? 'border-brand ring-2 ring-brand/20' : 'border-line hover:border-line-strong')}
                >
                  <FileSpreadsheet className={cn('mb-2 size-5', report === r ? 'text-brand' : 'text-muted')} />
                  <p className="font-medium">{exportReportLabel[r]}</p>
                  <p className="mt-1 text-[13px] text-muted">{DESCRIPTION[r]}</p>
                </button>
              ))}
            </div>
            <Card className="self-start">
              <CardHeader title="Período" description={`Dias de São Paulo, inclusive. Até ${MAX_DAYS} dias.`} />
              <CardBody className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="De" htmlFor="from">
                    <Input id="from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
                  </Field>
                  <Field label="Até" htmlFor="to">
                    <Input id="to" type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} />
                  </Field>
                </div>
                {rangeError && <p className="text-xs text-danger">{rangeError}</p>}
                <Button variant="dark" icon={<Download className="size-4" />} loading={busy} onClick={download} disabled={!from || !to || !!rangeError}>
                  Baixar {exportReportLabel[report].toLowerCase()}
                </Button>
                <p className="text-xs text-muted">A exportação fica registrada com o seu nome, o relatório, o período e o número de linhas.</p>
              </CardBody>
            </Card>
          </div>
          {can('users.manage') && <ExportsLog />}
        </div>
      )}
    </>
  );
}

/** Exportações feitas pela equipe (dono e admin). */
function ExportsLog() {
  const q = useInfiniteQuery({
    queryKey: ['exports-audit'],
    queryFn: ({ pageParam }) => api.exportsAudit({ cursor: pageParam, limit: 20 }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.cursor,
  });
  const rows = q.data?.pages.flatMap((p) => p.data) ?? [];
  return (
    <Card>
      <CardHeader title="Exportações feitas" description="Quem baixou, qual relatório, o período e quantas linhas. Não pode ser apagado." />
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={messageFor(q.error)} onRetry={() => void q.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title="Nenhuma exportação ainda" />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Quando</Th>
                <Th>Quem</Th>
                <Th>Relatório</Th>
                <Th>Período</Th>
                <Th align="right">Linhas</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <Td className="text-sm whitespace-nowrap">{dateTime(e.at)}</Td>
                  <Td className="text-sm">{e.actor.name ?? '—'}</Td>
                  <Td className="text-sm">{exportReportLabel[e.report] ?? e.report}</Td>
                  <Td className="text-sm whitespace-nowrap">
                    {e.params.from.split('-').reverse().join('/')} a {e.params.to.split('-').reverse().join('/')}
                  </Td>
                  <Td align="right">{int(e.rowCount)}</Td>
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
  );
}
