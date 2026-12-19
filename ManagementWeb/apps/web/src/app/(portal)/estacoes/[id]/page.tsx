'use client';

import {
  commandLabel,
  dateTime,
  formatZip,
  isAllDay,
  kw,
  messageFor,
  ocppResultLabel,
  relative,
  slotsText,
  standardLabel,
  stationAccessLabel,
  UNAVAILABLE_IN_API,
  weekdayLabel,
  weekdays,
  type ChargerWithConnectors,
  type CommandName,
  type Connector,
  type StationDetail,
} from '@plugga/core';
import { useQuery } from '@tanstack/react-query';
import { Activity, CloudOff, Pencil, Plus, Power, Printer, QrCode, Wifi, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { ChargerDialog } from '@/components/charger-dialog';
import { clientHref } from '@/components/client-sheet';
import { CommandDialog, type CommandTarget } from '@/components/command-dialog';
import { qrQuery, QrImage } from '@/components/connector-qr';
import { Dialog } from '@/components/dialog';
import { CommandStatusBadge, ConnectorBadge, QueryView } from '@/components/domain';
import { Badge, Button, ButtonLink, Card, CardBody, CardHeader, EmptyState, KeyValue, PageHeader, Select, Table, Td, Th } from '@/components/ui';
import { api } from '@/lib/api';
import { useCan, useMe } from '@/lib/auth';
import { useNow } from '@/lib/hooks';

export default function StationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const station = useQuery({ queryKey: ['station', id], queryFn: () => api.stations.get(id), refetchInterval: 10_000 });
  const [newCharger, setNewCharger] = useState(false);
  const manage = can('network.manage');

  return (
    <QueryView query={station}>
      {(s) => {
        const hasConnectors = s.chargers.some((c) => c.connectors.length > 0);
        return (
          <>
            <PageHeader
              back={{ href: '/estacoes', label: 'Estações' }}
              title={s.name}
              description={`${s.address}${s.addressParts?.zip ? ` · CEP ${formatZip(s.addressParts.zip)}` : ''}`}
              actions={
                <>
                  <ButtonLink href={`/monitor?estacao=${s.id}`} icon={<Activity className="size-4" />}>
                    Ao vivo
                  </ButtonLink>
                  {hasConnectors && (
                    <ButtonLink href={`/estacoes/${s.id}/qr`} icon={<Printer className="size-4" />}>
                      Imprimir QRs
                    </ButtonLink>
                  )}
                  {manage && (
                    <ButtonLink href={`/estacoes/${s.id}/editar`} icon={<Pencil className="size-4" />}>
                      Editar
                    </ButtonLink>
                  )}
                </>
              }
            />

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_320px]">
              <div className="flex min-w-0 flex-col gap-6">
                {s.chargers.length === 0 ? (
                  <Card>
                    <EmptyState
                      title="Nenhum carregador cadastrado"
                      text="Cadastre o carregador com o ChargeBoxId e os conectores. A plataforma gera a senha OCPP e o QR de cada conector."
                      action={
                        manage && (
                          <Button variant="dark" icon={<Plus className="size-4" />} onClick={() => setNewCharger(true)}>
                            Novo carregador
                          </Button>
                        )
                      }
                    />
                  </Card>
                ) : (
                  s.chargers.map((c) => <ChargerCard key={c.id} charger={c} stationId={s.id} />)
                )}
                {s.chargers.length > 0 && manage && (
                  <div>
                    <Button icon={<Plus className="size-4" />} onClick={() => setNewCharger(true)}>
                      Novo carregador
                    </Button>
                  </div>
                )}
              </div>
              <StationSide s={s} />
            </div>
            {manage && <ChargerDialog stationId={s.id} open={newCharger} onOpenChange={setNewCharger} />}
          </>
        );
      }}
    </QueryView>
  );
}

function StationSide({ s }: { s: StationDetail }) {
  const can = useCan();
  const me = useMe();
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
              {s.openingHours && s.openingHours !== '24h' && <p className="mt-1 text-xs text-muted">Gravado só em texto. Edite a estação para informar por dia.</p>}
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
                    <Link href={clientHref(me, s.client.id)} className="hover:underline">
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
              { label: 'Situação', value: <span className="inline-flex items-center gap-1.5">Ativa <CloudOff className="size-3.5 text-faint" aria-label={UNAVAILABLE_IN_API} /></span> },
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

function ChargerCard({ charger: c, stationId }: { charger: ChargerWithConnectors; stationId: string }) {
  const can = useCan();
  const now = useNow(15_000);
  const [cmd, setCmd] = useState<{ command: CommandName; target: CommandTarget } | null>(null);
  const [qrFor, setQrFor] = useState<Connector | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const canCommand = can('commands.send', stationId);
  const manage = can('network.manage');
  const history = useQuery({
    queryKey: ['charger-commands', c.id],
    queryFn: () => api.chargers.commands(c.id, { limit: 20 }),
    enabled: showHistory && canCommand,
  });

  const target = (k?: Connector): CommandTarget => ({ chargerId: c.id, chargerOcppId: c.ocppId, connectorId: k?.id, ocppConnectorId: k?.ocppConnectorId });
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
        actions={
          canCommand && (
            <Button size="sm" variant="danger-soft" icon={<Power className="size-3.5" />} onClick={() => setCmd({ command: 'reset', target: target() })}>
              Reiniciar
            </Button>
          )
        }
      />
      <Table>
        <thead>
          <tr>
            <Th>Conector</Th>
            <Th>Status</Th>
            <Th>Código público</Th>
            <Th>QR</Th>
            {canCommand && <Th align="right">Comando</Th>}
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
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" icon={<QrCode className="size-4" />} onClick={() => setQrFor(k)}>
                    Ver
                  </Button>
                  {manage && (
                    <Button size="sm" variant="ghost" disabled title={UNAVAILABLE_IN_API} icon={<CloudOff className="size-3.5" />}>
                      Gerar de novo
                    </Button>
                  )}
                </div>
              </Td>
              {canCommand && (
                <Td align="right">
                  <Select
                    aria-label={`Comando para o conector ${k.ocppConnectorId}`}
                    className="ml-auto h-8 w-44 text-[13px]"
                    value=""
                    onChange={(e) => {
                      const command = e.target.value as CommandName;
                      if (command) setCmd({ command, target: target(k) });
                    }}
                  >
                    <option value="">Escolher…</option>
                    <option value="unlock">{commandLabel.unlock}</option>
                    {k.status === 'unavailable' ? (
                      <option value="available">{commandLabel.available}</option>
                    ) : (
                      <option value="unavailable">{commandLabel.unavailable}</option>
                    )}
                  </Select>
                </Td>
              )}
            </tr>
          ))}
        </tbody>
      </Table>
      {canCommand && (
        <div className="border-t border-line px-5 py-3">
          <button className="text-[13px] font-medium text-info hover:underline" onClick={() => setShowHistory((v) => !v)}>
            {showHistory ? 'Esconder comandos enviados' : 'Ver comandos enviados'}
          </button>
          {showHistory && (
            <div className="mt-3">
              <QueryView query={history}>
                {(h) =>
                  h.data.length === 0 ? (
                    <p className="text-sm text-muted">Nenhum comando enviado para este carregador.</p>
                  ) : (
                    <ul className="divide-y divide-line text-sm">
                      {h.data.map((x) => (
                        <li key={x.commandId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                          <span className="min-w-0">
                            <span className="font-medium">{commandLabel[x.command]}</span>
                            <span className="text-muted">
                              {' '}
                              · {x.actor?.name ?? 'Sistema'} · {dateTime(x.createdAt)}
                            </span>
                            {x.reason && <span className="block text-xs text-muted">“{x.reason}”</span>}
                          </span>
                          <span className="flex items-center gap-2">
                            {x.ocppResult && x.ocppResult !== 'Accepted' && <span className="text-xs text-muted">{ocppResultLabel[x.ocppResult]}</span>}
                            <CommandStatusBadge status={x.status} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  )
                }
              </QueryView>
            </div>
          )}
        </div>
      )}

      {cmd && <CommandDialog open command={cmd.command} target={cmd.target} onOpenChange={(v) => !v && setCmd(null)} />}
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
