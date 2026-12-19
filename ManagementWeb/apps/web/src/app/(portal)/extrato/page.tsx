'use client';

/** Financeiro do portal do cliente: extrato, repasses e cadastro dele. */
import { ClientSheet } from '@/components/client-sheet';
import { Banner } from '@/components/ui';
import { useMe } from '@/lib/auth';

export default function StatementPage() {
  const me = useMe();
  // O login só aceita conta de cliente; a guarda fica para o tipo.
  if (!me.client) return <Banner tone="info">O extrato é do cliente da conta.</Banner>;
  return <ClientSheet id={me.client.id} />;
}
