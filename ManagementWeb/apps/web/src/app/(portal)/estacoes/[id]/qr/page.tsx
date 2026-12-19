'use client';

/**
 * Folha de QRs para imprimir e colar nos conectores. O QR vem da API com a cor e o nome da rede
 * (TenantBranding), nunca a marca RecarPlug (critério de aceite do M3), e o código público embaixo.
 */
import { kw, standardLabel } from '@plugga/core';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { useParams } from 'next/navigation';
import { qrQuery, QrImage } from '@/components/connector-qr';
import { QueryView } from '@/components/domain';
import { Button, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';
import { inkFor } from '@/lib/brand';

export default function StationQrPage() {
  const { id } = useParams<{ id: string }>();
  const me = useMe();
  const can = useCan();
  const station = useQuery({ queryKey: ['station', id], queryFn: () => api.stations.get(id) });
  // A marca só é legível por quem a administra; sem ela, o cartão usa o nome da rede do perfil.
  const brand = useQuery({ queryKey: ['branding'], queryFn: api.branding.get, staleTime: 5 * 60_000, enabled: can('branding.manage') });
  const connectors = (station.data?.chargers ?? []).flatMap((c) => c.connectors.map((k) => ({ ...k, chargerOcppId: c.ocppId })));
  const qrs = useQueries({ queries: connectors.map((k) => qrQuery(k.id)) });
  const ready = connectors.length > 0 && qrs.every((q) => q.isSuccess);

  return (
    <QueryView query={station}>
      {(s) => {
        const b = brand.data?.brand;
        const name = b?.name ?? me.network.name ?? '';
        const secondary = b?.secondaryColor ?? '#121212';
        const primary = b?.primaryColor ?? '#C6F432';
        return (
          <>
            <div className="print:hidden">
              <PageHeader
                back={{ href: `/estacoes/${s.id}`, label: s.name }}
                title="QRs para imprimir"
                description="Um cartão por conector. Imprima em papel adesivo, recorte na linha e cole no conector certo."
                actions={
                  <Button variant="dark" icon={<Printer className="size-4" />} onClick={() => window.print()} disabled={!ready} loading={connectors.length > 0 && !ready}>
                    Imprimir
                  </Button>
                }
              />
            </div>
            {connectors.length === 0 ? (
              <p className="text-sm text-muted">Esta estação ainda não tem conectores.</p>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 print:grid-cols-2 print:gap-2">
                {connectors.map((k, i) => (
                  <article key={k.id} className="theme-light break-inside-avoid overflow-hidden rounded-lg border-2 border-dashed border-line-strong bg-white print:rounded-none">
                    <header className="flex items-center justify-between gap-3 px-5 py-3" style={{ background: secondary, color: inkFor(secondary) }}>
                      <span className="flex shrink-0 items-center gap-2">
                        {b?.logoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={b.logoUrl} alt="" className="h-7 w-auto" />
                        ) : (
                          <span className="grid size-7 shrink-0 place-items-center rounded-lg font-display text-sm font-bold" style={{ background: primary, color: inkFor(primary) }}>
                            {name.slice(0, 1)}
                          </span>
                        )}
                        <span className="max-w-48 truncate font-display font-semibold">{name}</span>
                      </span>
                      <span className="min-w-0 truncate text-right text-xs opacity-70">{s.name}</span>
                    </header>
                    <div className="flex flex-col items-center gap-2 px-5 py-4">
                      <p className="text-center text-sm font-medium text-ink">Escaneie no app {name} para carregar, ou digite o código</p>
                      <div className="w-full max-w-[220px]">
                        {qrs[i]?.isError ? <p className="text-center text-sm text-danger">QR indisponível. Recarregue a página.</p> : <QrImage src={qrs[i]?.data} alt={`QR do conector ${k.publicCode}`} />}
                      </div>
                    </div>
                    <footer className="flex items-center justify-between gap-2 border-t border-line px-5 py-2.5 text-xs text-slate">
                      <span>
                        Conector {k.ocppConnectorId} · {standardLabel[k.standard]}
                      </span>
                      <span>
                        {k.current.toUpperCase()} · {kw(k.powerW)} · {k.chargerOcppId}
                      </span>
                    </footer>
                  </article>
                ))}
              </div>
            )}
          </>
        );
      }}
    </QueryView>
  );
}
