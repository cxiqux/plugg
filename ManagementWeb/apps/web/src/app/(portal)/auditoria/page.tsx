'use client';

/**
 * Marca › Auditoria. Trilha append-only do operador (GET /v1/manage/audit): quem, quando, alvo,
 * resultado e motivo. Filtros da API: ação exata, pessoa e id do alvo. A trilha chega com alguns
 * segundos de atraso (o worker leva do banco principal para o de identidade).
 */
import { auditActionLabel, auditResultLabel, auditResultTone, dateTime, messageFor, roleLabel, type AuditEntry } from '@plugga/core';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Card, EmptyState, ErrorState, Input, Loading, PageHeader, Select } from '@/components/ui';
import { api } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ações agrupadas pelo prefixo, na ordem do menu. */
const GROUPS: { title: string; prefix: string }[] = [
  { title: 'Acesso', prefix: 'auth.' },
  { title: 'Usuários', prefix: 'user.' },
  { title: 'Rede', prefix: 'station.' },
  { title: 'Carregadores', prefix: 'charger.' },
  { title: 'Conectores', prefix: 'connector.' },
  { title: 'Tarifas', prefix: 'tariff.' },
  { title: 'Alertas', prefix: 'alert.' },
  { title: 'Comandos', prefix: 'command.' },
  { title: 'Estornos', prefix: 'refund.' },
  { title: 'Motoristas', prefix: 'driver.' },
  { title: 'Chamados', prefix: 'ticket.' },
  { title: 'Financeiro', prefix: 'finance.' },
  { title: 'Marca e políticas', prefix: 'branding.' },
  { title: 'Marca e políticas', prefix: 'policies.' },
];

export default function AuditPage() {
  const [action, setAction] = useState('');
  const [actorId, setActorId] = useState('');
  const [targetText, setTargetText] = useState('');
  const target = useDebounced(targetText.trim(), 400);
  const targetId = UUID.test(target) ? target : '';
  const users = useQuery({ queryKey: ['users'], queryFn: api.users.list });
  const q = useInfiniteQuery({
    queryKey: ['audit', action, actorId, targetId],
    queryFn: ({ pageParam }) => api.audit({ action: action || undefined, actorId: actorId || undefined, targetId: targetId || undefined, cursor: pageParam, limit: 50 }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.meta.cursor,
  });
  const rows = q.data?.pages.flatMap((p) => p.data) ?? [];
  const actions = Object.keys(auditActionLabel);
  const titles = [...new Set(GROUPS.map((g) => g.title))];

  return (
    <>
      <PageHeader
        title="Auditoria"
        description="Quem fez o quê, quando e por quê. Nada aqui pode ser alterado ou apagado. A ação aparece alguns segundos depois de feita."
        actions={
          <Button icon={<RefreshCw className="size-4" />} loading={q.isRefetching} onClick={() => void q.refetch()}>
            Atualizar
          </Button>
        }
      />
      <Card className="mb-4 grid grid-cols-1 gap-3 p-4 md:grid-cols-3">
        <Select aria-label="Ação" value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">Todas as ações</option>
          {titles.map((title) => (
            <optgroup key={title} label={title}>
              {actions
                .filter((a) => GROUPS.some((g) => g.title === title && a.startsWith(g.prefix)))
                .map((a) => (
                  <option key={a} value={a}>
                    {auditActionLabel[a]}
                  </option>
                ))}
            </optgroup>
          ))}
        </Select>
        <Select aria-label="Pessoa" value={actorId} onChange={(e) => setActorId(e.target.value)}>
          <option value="">Todas as pessoas</option>
          {(users.data?.data ?? []).map((u) => (
            <option key={u.id} value={u.id}>
              {u.fullName}
            </option>
          ))}
        </Select>
        <Input aria-label="Id do alvo" value={targetText} onChange={(e) => setTargetText(e.target.value)} placeholder="Id do alvo (sessão, motorista, tarifa…)" aria-invalid={!!target && !targetId} />
      </Card>
      <Card>
        {q.isPending ? (
          <Loading />
        ) : q.isError ? (
          <ErrorState message={messageFor(q.error)} onRetry={() => void q.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState title="Nada registrado com esses filtros" />
        ) : (
          <>
            <ul className="divide-y divide-line">
              {rows.map((e) => (
                <AuditRow key={e.id} e={e} onTarget={setTargetText} />
              ))}
            </ul>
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
    </>
  );
}

function AuditRow({ e, onTarget }: { e: AuditEntry; onTarget: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const targetId = e.target.id;
  return (
    <li className="px-5 py-3">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-medium">{auditActionLabel[e.action] ?? e.action}</p>
          <p className="text-xs text-muted">
            {e.actor ? `${e.actor.name ?? 'Usuário removido'}${e.actor.role ? ` (${roleLabel[e.actor.role]})` : ''}` : 'Sistema'} · {dateTime(e.at)}
            {targetId && (
              <>
                {' · '}
                <button className="font-mono underline-offset-2 hover:underline" onClick={() => onTarget(targetId)} title="Filtrar por este alvo">
                  {e.target.type} {targetId.slice(0, 8)}
                </button>
              </>
            )}
          </p>
          {e.reason && <p className="mt-1 text-[13px] text-slate">“{e.reason}”</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Badge tone={auditResultTone[e.result]}>{auditResultLabel[e.result]}</Badge>
          {e.detail && (
            <button className="text-xs font-medium text-muted hover:text-ink" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
              {open ? 'Esconder detalhe' : 'Detalhe'}
            </button>
          )}
        </div>
      </div>
      {open && e.detail && <pre className="mt-2 overflow-x-auto rounded-md bg-paper px-3 py-2 font-mono text-[11px] text-slate">{JSON.stringify(e.detail, null, 2)}</pre>}
    </li>
  );
}
