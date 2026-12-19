'use client';

/** Ficha do cliente RecarPlug: cadastro, termos, conta do repasse, extrato e repasses. */
import { formatDoc, formatZip, stationAccessLabel, type ClientDetail, type Me } from '@plugga/core';
import { useQuery } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { BankCard, PayoutsPanel, StatementPanel, TermsCard } from '@/components/client-panels';
import { ClientStatusBadge, QueryView } from '@/components/domain';
import { ButtonLink, Card, CardBody, CardHeader, EmptyState, KeyValue, PageHeader, Tabs } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';

type Tab = 'cadastro' | 'extrato' | 'repasses';

/** Onde fica a ficha: a do próprio cliente é o Financeiro; a de um condomínio da administradora, /clientes/<id>. */
export const clientHref = (me: Me, id: string) => (me.client?.id === id ? '/extrato' : `/clientes/${id}`);

export function ClientSheet({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['client', id], queryFn: () => api.clients.get(id) });
  return <QueryView query={q}>{(c) => <ClientView c={c} />}</QueryView>;
}

function ClientView({ c }: { c: ClientDetail }) {
  const can = useCan();
  const me = useMe();
  // O cliente entra para ver o dinheiro. Cadastro, termos e conta são do portal interno e aqui só se leem.
  const [tab, setTab] = useState<Tab>('extrato');
  return (
    <>
      <PageHeader
        back={me.client && me.client.id !== c.id ? { href: '/extrato', label: me.client.name } : undefined}
        title={
          <span className="inline-flex flex-wrap items-center gap-2">
            {c.displayName} <ClientStatusBadge status={c.status} />
          </span>
        }
        description={c.parent ? `${c.type.label} · ${c.parent.name}` : c.type.label}
        actions={
          <>
            {c.type.requiresResidentApproval && can('residents.manage') && (
              <ButtonLink href={`/moradores?cliente=${c.id}`} icon={<Users className="size-4" />}>
                Moradores{c.pendingResidents > 0 ? ` (${c.pendingResidents} aguardando)` : ''}
              </ButtonLink>
            )}
          </>
        }
      />
      <div className="mb-6 flex">
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          items={[
            { value: 'cadastro', label: 'Cadastro' },
            { value: 'extrato', label: 'Extrato' },
            { value: 'repasses', label: 'Repasses' },
          ]}
        />
      </div>
      {tab === 'extrato' ? <StatementPanel c={c} /> : tab === 'repasses' ? <PayoutsPanel c={c} /> : <Registration c={c} />}
    </>
  );
}

function Registration({ c }: { c: ClientDetail }) {
  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-6">
        <Card>
          <CardHeader title="Cadastro" />
          <CardBody>
            <KeyValue
              items={[
                { label: 'Razão social ou nome', value: c.legalName },
                { label: c.docType === 'cpf' ? 'CPF' : 'CNPJ', value: c.doc ? formatDoc(c.doc) : '—' },
                { label: 'Endereço', value: c.address ?? '—' },
                { label: 'CEP', value: c.addressParts?.zip ? formatZip(c.addressParts.zip) : '—' },
                { label: 'Contato', value: c.contact.name ?? '—' },
                { label: 'E-mail', value: c.contact.email ?? '—' },
                { label: 'Telefone', value: c.contact.phone ?? '—' },
              ]}
            />
          </CardBody>
        </Card>
        {c.type.isGroup && (
          <Card>
            <CardHeader title="Condomínios" description="Clientes administrados por este." />
            {c.children.length === 0 ? (
              <EmptyState title="Nenhum condomínio ligado" text="No cadastro do condomínio, escolha esta administradora." />
            ) : (
              <LinkList items={c.children.map((k) => ({ id: k.id, href: `/clientes/${k.id}`, title: k.displayName, detail: `${k.stations} estaç${k.stations === 1 ? 'ão' : 'ões'}` }))} />
            )}
          </Card>
        )}
        {!c.type.isGroup && (
          <Card>
            <CardHeader title="Estações" />
            {c.stationList.length === 0 ? (
              <EmptyState title="Nenhuma estação ligada" text="No cadastro da estação, escolha este cliente." />
            ) : (
              <LinkList items={c.stationList.map((s) => ({ id: s.id, href: `/estacoes/${s.id}`, title: s.name, detail: stationAccessLabel[s.access] }))} />
            )}
          </Card>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <BankCard c={c} />
        <TermsCard c={c} />
      </div>
    </div>
  );
}

const LinkList = ({ items }: { items: { id: string; href: string; title: string; detail: string }[] }) => (
  <ul className="divide-y divide-line px-5 py-1">
    {items.map((i) => (
      <li key={i.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
        <Link href={i.href} className="min-w-0 truncate font-medium hover:underline">
          {i.title}
        </Link>
        <span className="shrink-0 text-muted">{i.detail}</span>
      </li>
    ))}
  </ul>
);
