'use client';

/**
 * Clientes › Moradores. O motorista pede acesso no app, com o endereço e a unidade. Aprovado, ele passa
 * a ver no mapa as estações privadas do condomínio. Recusar e remover pedem motivo, que ele lê no app.
 */
import { dateTime, messageFor, type Membership, type MembershipAction } from '@plugga/core';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Dialog } from '@/components/dialog';
import { MembershipStatusBadge, useClientOptions } from '@/components/domain';
import { ReasonDialog } from '@/components/reason-dialog';
import { Button, Card, EmptyState, ErrorState, Loading, PageHeader, Select, Table, Tabs, Td, Th } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';

type View = 'requested' | 'approved' | 'closed';
const EMPTY: Record<View, string> = {
  requested: 'Nenhum pedido aguardando',
  approved: 'Nenhum morador aprovado',
  closed: 'Nenhum pedido recusado ou removido',
};
const DONE: Record<MembershipAction, string> = { approve: 'aprovado', reject: 'recusado', revoke: 'removido' };

export default function ResidentsPage() {
  const can = useCan();
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const [view, setView] = useState<View>('requested');
  const [deciding, setDeciding] = useState<{ m: Membership; action: MembershipAction } | null>(null);
  const clientId = params.get('cliente') ?? '';
  const clients = useClientOptions(can('clients.read'));
  const condos = clients.data?.filter((c) => c.type.requiresResidentApproval) ?? [];

  const q = useInfiniteQuery({
    queryKey: ['memberships', view, clientId],
    queryFn: ({ pageParam }) => api.memberships.list({ status: view, clientId: clientId || undefined, cursor: pageParam, limit: 50 }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.cursor,
    refetchInterval: view === 'requested' ? 30_000 : false,
  });
  const rows = q.data?.pages.flatMap((p) => p.data) ?? [];

  async function decide(m: Membership, action: MembershipAction, reason?: string) {
    try {
      await api.memberships.decide(m.id, action, reason);
      toast.success(`${m.driver.name ?? 'Morador'} ${DONE[action]}.`);
    } finally {
      // Mesmo no erro: outra pessoa pode ter decidido antes.
      void qc.invalidateQueries({ predicate: (x) => ['memberships', 'clients', 'client'].includes(String(x.queryKey[0])) });
    }
  }

  return (
    <>
      <PageHeader title="Moradores" description="Quem pede acesso às estações privadas do condomínio. Sem aprovação, o motorista ainda recarrega pelo QR, como visitante." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs<View>
          value={view}
          onChange={setView}
          items={[
            { value: 'requested', label: 'Aguardando' },
            { value: 'approved', label: 'Aprovados' },
            { value: 'closed', label: 'Recusados e removidos' },
          ]}
        />
        {(condos.length > 1 || clientId) && (
          <Select aria-label="Condomínio" value={clientId} onChange={(e) => router.replace(e.target.value ? `/moradores?cliente=${e.target.value}` : '/moradores')} className="sm:w-72">
            <option value="">Todos os condomínios</option>
            {condos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.displayName}
              </option>
            ))}
          </Select>
        )}
      </div>
      <Card>
        {q.isPending ? (
          <Loading />
        ) : q.isError ? (
          <ErrorState message={messageFor(q.error)} onRetry={() => void q.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState title={EMPTY[view]} text={view === 'requested' ? 'O pedido aparece aqui quando o motorista escolhe o condomínio no app.' : undefined} />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Morador</Th>
                  <Th>Condomínio</Th>
                  <Th>Unidade</Th>
                  <Th>{view === 'requested' ? 'Pedido em' : 'Decisão'}</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m.id}>
                    <Td>
                      <p className="font-medium">{m.driver.name ?? 'Sem nome'}</p>
                      {m.address && <p className="text-xs text-muted">{m.address}</p>}
                    </Td>
                    <Td>{m.client.name}</Td>
                    <Td>{m.unit ?? '—'}</Td>
                    <Td className="text-sm">
                      {view === 'requested' ? (
                        <span className="whitespace-nowrap text-muted">{dateTime(m.requestedAt)}</span>
                      ) : (
                        <>
                          {view === 'closed' && <MembershipStatusBadge status={m.status} />}
                          <p className="text-xs text-muted">
                            {dateTime(m.decidedAt)}
                            {m.decidedBy?.name ? ` · ${m.decidedBy.name}` : ''}
                          </p>
                          {m.note && <p className="text-xs text-muted">{m.note}</p>}
                        </>
                      )}
                    </Td>
                    <Td align="right">
                      {m.status === 'requested' && (
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="ghost" onClick={() => setDeciding({ m, action: 'reject' })}>
                            Recusar
                          </Button>
                          <Button size="sm" variant="dark" icon={<Check className="size-3.5" />} onClick={() => setDeciding({ m, action: 'approve' })}>
                            Aprovar
                          </Button>
                        </div>
                      )}
                      {m.status === 'approved' && (
                        <Button size="sm" variant="ghost" onClick={() => setDeciding({ m, action: 'revoke' })}>
                          Remover
                        </Button>
                      )}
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

      {deciding?.action === 'approve' && <ApproveDialog m={deciding.m} onClose={() => setDeciding(null)} onConfirm={() => decide(deciding.m, 'approve')} />}
      {deciding && deciding.action !== 'approve' && (
        <ReasonDialog
          open
          onOpenChange={(v) => !v && setDeciding(null)}
          title={deciding.action === 'reject' ? 'Recusar pedido' : 'Remover morador'}
          description={`${deciding.m.driver.name ?? 'O morador'} recebe este motivo no app.${deciding.action === 'revoke' ? ' As estações do condomínio saem do mapa do app.' : ''}`}
          placeholder={deciding.action === 'reject' ? 'Ex.: a unidade informada não existe' : 'Ex.: mudou-se do condomínio'}
          confirmLabel={deciding.action === 'reject' ? 'Recusar' : 'Remover'}
          danger
          onConfirm={(reason) => decide(deciding.m, deciding.action, reason)}
        />
      )}
    </>
  );
}

function ApproveDialog({ m, onClose, onConfirm }: { m: Membership; onClose: () => void; onConfirm: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={`Aprovar ${m.driver.name ?? 'morador'}?`}
      description={`As estações de ${m.client.name} passam a aparecer no mapa do app desta pessoa.${m.unit ? ` Unidade informada: ${m.unit}.` : ''}`}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="dark"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await onConfirm();
                onClose();
              } catch (e) {
                setError(messageFor(e));
                setBusy(false);
              }
            }}
          >
            Aprovar
          </Button>
        </>
      }
    >
      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  );
}
