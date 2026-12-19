'use client';

/**
 * QR do conector gerado pela API, já com a cor e o nome da rede e o código público embaixo.
 * A rota exige o token, então o SVG vem por fetch e vira data URL (sem objeto para liberar depois).
 */
import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { Skeleton, cn } from './ui';
import { api } from '@/lib/api';

async function qrDataUrl(connectorId: string): Promise<string> {
  const svg = await (await api.connectors.qrSvg(connectorId)).text();
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Opções de consulta do QR, para usar com useQuery ou useQueries. O QR só muda com o conector. */
export function qrQuery(connectorId: string): UseQueryOptions<string> {
  return { queryKey: ['qr', connectorId], queryFn: () => qrDataUrl(connectorId), staleTime: Infinity, gcTime: 30 * 60_000 };
}

/** Imagem do QR. A proporção segue o SVG da API (o código fica embaixo do QR). */
export function QrImage({ src, alt, className }: { src: string | undefined; alt: string; className?: string }) {
  if (!src) return <Skeleton className={cn('aspect-[37/45] w-full', className)} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={cn('h-auto w-full', className)} />;
}

export function ConnectorQr({ connectorId, alt, className }: { connectorId: string; alt: string; className?: string }) {
  const qr = useQuery(qrQuery(connectorId));
  if (qr.isError) return <p className="text-sm text-danger">Não foi possível carregar o QR. Tente de novo em instantes.</p>;
  return <QrImage src={qr.data} alt={alt} className={className} />;
}
