'use client';

/**
 * Estações › ficha, só para consulta: cliente dono, carregadores, conectores com código e QR,
 * horário e histórico. Editar, cadastrar carregador e mandar comando ficam com o cliente, no Gestão.
 */
import {
  dateTime,
  formatZip,
  isAllDay,
  kw,
  messageFor,
  relative,
  slotsText,
  standardLabel,
  stationAccessLabel,
  weekdayLabel,
  weekdays,
  type ChargerWithConnectors,
  type Connector,
  type StationDetail,
} from '@plugga/core';
import { useQuery } from '@tanstack/react-query';
import { QrCode, Wifi, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { qrQuery, QrImage } from '@/components/connector-qr';
import { Dialog } from '@/components/dialog';
import { ConnectorBadge, QueryView } from '@/components/domain';
import { Badge, Button, ButtonLink, Card, CardBody, CardHeader, EmptyState, KeyValue, PageHeader, Table, Td, Th } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan } from '@/lib/auth';
import { useNow } from '@/lib/hooks';

export default function StationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const station = useQuery({ queryKey: ['station', id], queryFn: () => api.stations.get(id), refetchInterval: 10_000 });

  return (
    <QueryView query={station}>
      {(s) => (
        <>
          <PageHeader
            back={{ href: '/estacoes', label: 'Estações' }}
            title={s.name}
            description={`${s.address}${s.addressParts?.zip ? ` · CEP ${formatZip(s.addressParts.zip)}` : ''}`}
            actions={<ButtonLink href={`/sessoes?estacao=${s.id}`}>Sessões desta estação</ButtonLink>}
          />

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_320px]">
            <div className="flex min-w-0 flex-col gap-6">
              {s.chargers.length === 0 ? (
                <Card>
                  <EmptyState title="Nenhum carregador cadastrado" text="O cliente dono cadastra os carregadores no portal Gestão." />
                </Card>
              ) : (
                s.chargers.map((c) => <ChargerCard key={c.id} charger={c} />)
              )}
            </div>
            <StationSide s={s} />
          </div>
        </>
      )}
    </QueryView>
  );
}

function StationSide({ s }: { s: StationDetail }) {
  const can = useCan();
  const hours = s.hours;
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader title="Funcionamento" />
        <CardBody>
          {hours ? (
            <KeyValue
              items={weekdays.map((d) => {
                const slots = hours[d] ?? [];
                return { label: weekdayLabel[d], value: slots.length === 0 ? 'Fechada' : isAllDay(slots) ? '24 horas' : slotsText(slots) };
              })}
            />
          ) : (
            <div className="text-sm">
              <p>{s.openingHours === '24h' ? 'Aberta 24 horas' : (s.openingHours ?? 'Horário não informado.')}</p>
              {s.openingHours && s.openingHours !== '24h' && <p className="mt-1 text-xs text-muted">Gravado só em texto, sem o horário por dia.</p>}
            </div>
          )}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Comodidades" />
        <CardBody className="flex flex-wrap gap-1.5">
          {s.amenities.length ? s.amenities.map((a) => <Badge key={a}>{a}</Badge>) : <span className="text-sm text-muted">Nenhuma informada</span>}
        </CardBody>
      </Card>
      {s.photos.length > 0 && (
        <Card>
          <CardHeader title="Fotos" />
          <CardBody className="grid grid-cols-3 gap-2">
            {s.photos.map((p) => (
              <a key={p} href={p} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-line">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p} alt="" className="aspect-square w-full object-cover" />
              </a>
            ))}
          </CardBody>
        </Card>
      )}
      <Card>
        <CardHeader title="Cadastro" />
        <CardBody>
          <KeyValue
            items={[
              {
                label: 'Cliente',
                value: s.client ? (
                  can('clients.read') ? (
                    <Link href={`/clientes/${s.client.id}`} className="hover:underline">
                      {s.client.name}
                    </Link>
                  ) : (
                    s.client.name
                  )
                ) : (
                  '—'
                ),
              },
              { label: 'Acesso', value: stationAccessLabel[s.access] },
              { label: 'Criada em', value: dateTime(s.createdAt) },
              { label: 'Alterada em', value: dateTime(s.updatedAt) },
              { label: 'Coordenada', value: `${s.location.lat.toFixed(5)}, ${s.location.lng.toFixed(5)}` },
            ]}
          />
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Histórico de cadastro" description="Quem criou e alterou a estação." />
        <CardBody>
          {s.history.length === 0 ? (
            <p className="text-sm text-muted">Sem alterações registradas pelo portal.</p>
          ) : (
            <ul className="flex flex-col gap-2 text-sm">
              {s.history.map((h) => (
                <li key={h.id} className="flex flex-wrap justify-between gap-2">
                  <span>
                    {h.action === 'created' ? 'Criada' : 'Alterada'} por {h.actor?.name ?? 'sistema'}
                  </span>
                  <span className="text-muted">{dateTime(h.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

function ChargerCard({ charger: c }: { charger: ChargerWithConnectors }) {
  const now = useNow(15_000);
  const [qrFor, setQrFor] = useState<Connector | null>(null);

  const device = [c.vendor, c.model].filter(Boolean).join(' ');
  const info = [
    device || 'Fabricante e modelo chegam no BootNotification',
    c.serialNumber ? `série ${c.serialNumber}` : null,
    c.firmware ? `firmware ${c.firmware}` : null,
    c.online ? (c.lastSeenAt ? `visto ${relative(c.lastSeenAt, now)}` : null) : c.lastSeenAt ? `offline, visto ${relative(c.lastSeenAt, now)}` : 'nunca conectou',
  ].filter(Boolean);

  return (
    <Card>
      <CardHeader
        title={
          <span className="inline-flex flex-wrap items-center gap-2">
            <span className="font-mono">{c.ocppId}</span>
            {c.online ? (
              <Badge tone="success">
                <Wifi className="size-3" /> Online
              </Badge>
            ) : (
              <Badge tone="danger">
                <WifiOff className="size-3" /> Offline
              </Badge>
            )}
          </span>
        }
        description={info.join(' · ')}
      />
      <Table>
        <thead>
          <tr>
            <Th>Conector</Th>
            <Th>Status</Th>
            <Th>Código público</Th>
            <Th>QR</Th>
          </tr>
        </thead>
        <tbody>
          {c.connectors.map((k) => (
            <tr key={k.id}>
              <Td>
                <p className="font-medium">
                  {k.ocppConnectorId} · {standardLabel[k.standard]}
                </p>
                <p className="text-xs text-muted">
                  {k.current.toUpperCase()} · {kw(k.powerW)}
                </p>
              </Td>
              <Td>
                <ConnectorBadge status={k.status} />
                {k.statusUpdatedAt && <p className="mt-1 text-xs text-muted">desde {relative(k.statusUpdatedAt, now)}</p>}
              </Td>
              <Td>
                <span className="font-mono text-[15px] font-semibold tracking-widest">{k.publicCode}</span>
              </Td>
              <Td>
                <Button size="sm" variant="ghost" icon={<QrCode className="size-4" />} onClick={() => setQrFor(k)}>
                  Ver
                </Button>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {qrFor && <QrDialog connector={qrFor} chargerOcppId={c.ocppId} onClose={() => setQrFor(null)} />}
    </Card>
  );
}

function QrDialog({ connector: k, chargerOcppId, onClose }: { connector: Connector; chargerOcppId: string; onClose: () => void }) {
  const qr = useQuery(qrQuery(k.id));
  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={`QR do conector ${k.ocppConnectorId}`}
      description={`${chargerOcppId} · ${standardLabel[k.standard]} · ${k.current.toUpperCase()} · ${kw(k.powerW)}`}
      size="sm"
    >
      <div className="mx-auto flex max-w-[240px] flex-col items-center gap-3 py-2">
        {qr.isError ? <p className="text-sm text-danger">{messageFor(qr.error)}</p> : <QrImage src={qr.data} alt={`QR do conector ${k.publicCode}`} />}
        <p className="text-center text-xs text-muted">O QR sai com a cor e o nome da rede. Abaixo dele vai o código {k.publicCode}, para digitar no app.</p>
      </div>
    </Dialog>
  );
}
