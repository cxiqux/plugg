'use client';

/**
 * Usuários: a equipe RecarPlug, com papel, alçada e escopo, e as contas dos clientes. O convite devolve o link
 * uma única vez (a API não manda e-mail no MVP): quem convida repassa à pessoa, que cria a senha e
 * cadastra o autenticador. Zerar o autenticador resolve o celular perdido: a pessoa refaz o cadastro no
 * próximo login. É aqui que nasce o Dono de cada cliente (RN-M4-10); o link dele abre o portal Gestão,
 * onde o cliente trabalha. `?cliente=<id>` abre o convite do Dono já com o cliente escolhido.
 */
import {
  assignableRoles,
  canManageRole,
  centsToInput,
  CLIENT_ROLES,
  clientRoleHint,
  dateTime,
  fieldErrors,
  inputToCents,
  messageFor,
  money,
  requiresScope,
  roleHint,
  roleLabel,
  userStatusLabel,
  type OperatorUser,
  type Role,
  type UserPatch,
} from '@plugga/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Pencil, UserPlus } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { CopyButton } from '@/components/copy-button';
import { Dialog } from '@/components/dialog';
import { QueryView, useClientOptions, useStations } from '@/components/domain';
import { ReasonDialog } from '@/components/reason-dialog';
import { Badge, Banner, Button, Card, Checkbox, Field, Input, PageHeader, Select, Table, Td, Th } from '@/components/ui';
import { api, GESTAO_URL } from '@/lib/api';
import { useMe } from '@/lib/auth';

/** Convite novo (`{ ownerOf }` = Dono de um cliente) ou edição de um usuário. */
type Editing = OperatorUser | { ownerOf: string | null };

export default function UsersPage() {
  const me = useMe();
  const router = useRouter();
  const cliente = useSearchParams().get('cliente');
  const q = useQuery({ queryKey: ['users'], queryFn: api.users.list });
  const stations = useStations();
  const [editing, setEditing] = useState<Editing | null>(null);
  // Vindo da ficha do cliente (?cliente=<id>), o convite do Dono já abre com ele. A página pode
  // estar guardada escondida pelo Next, então a abertura segue o parâmetro, não a montagem.
  const [seen, setSeen] = useState<string | null>(null);
  if (cliente !== seen) {
    setSeen(cliente);
    if (cliente) setEditing({ ownerOf: cliente });
  }
  const close = () => {
    setEditing(null);
    if (cliente) router.replace('/configuracoes/usuarios');
  };
  const [resetting, setResetting] = useState<OperatorUser | null>(null);
  const qc = useQueryClient();
  const stationName = (id: string) => stations.data?.find((s) => s.id === id)?.name ?? 'Estação';

  return (
    <>
      <PageHeader
        title="Usuários"
        description="A equipe RecarPlug e as contas dos clientes. O Dono de cada cliente nasce aqui e cuida da própria equipe no portal Gestão."
        actions={
          <Button variant="dark" icon={<UserPlus className="size-4" />} onClick={() => setEditing({ ownerOf: null })}>
            Convidar
          </Button>
        }
      />
      <QueryView query={q}>
        {({ data }) => (
          <Card>
            <Table>
              <thead>
                <tr>
                  <Th>Pessoa</Th>
                  <Th>Papel</Th>
                  <Th>Estações</Th>
                  <Th align="right">Alçada</Th>
                  <Th>Situação</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {data.map((u) => {
                  const canEdit = u.id === me.id || canManageRole(me.role, u.role);
                  return (
                    <tr key={u.id} className={u.status === 'disabled' ? 'opacity-60' : undefined}>
                      <Td>
                        <p className="font-medium">
                          {u.fullName} {u.id === me.id && <Badge className="ml-1">você</Badge>}
                        </p>
                        <p className="text-xs text-muted">{u.email}</p>
                      </Td>
                      <Td>{roleLabel[u.role]}</Td>
                      <Td className="max-w-[260px] text-[13px]">{u.client ? `Cliente: ${u.client.name ?? 'sem nome'}` : u.networkWide ? 'Rede inteira' : u.stationScope.length ? u.stationScope.map(stationName).join(', ') : <span className="text-danger">Nenhuma</span>}</Td>
                      <Td align="right">{u.role === 'tech' || u.client ? 'Não estorna' : u.refundLimitCents === null ? 'Sem teto' : money(u.refundLimitCents)}</Td>
                      <Td>
                        <Badge tone={u.status === 'active' ? 'success' : u.status === 'invited' ? 'warning' : 'neutral'}>{userStatusLabel[u.status]}</Badge>
                        <p className="mt-1 text-xs text-muted">
                          {u.status === 'invited' ? 'Ainda não aceitou o convite' : !u.mfaEnabled ? 'Sem autenticador: cadastra no próximo login' : u.lastLoginAt ? `Último acesso ${dateTime(u.lastLoginAt)}` : 'Nunca entrou'}
                        </p>
                      </Td>
                      <Td align="right">
                        {canEdit && (
                          <div className="flex justify-end gap-1">
                            {u.id !== me.id && u.status !== 'invited' && u.mfaEnabled && (
                              <Button size="sm" variant="ghost" icon={<KeyRound className="size-3.5" />} onClick={() => setResetting(u)}>
                                Zerar autenticador
                              </Button>
                            )}
                            <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(u)}>
                              Editar
                            </Button>
                          </div>
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </Card>
        )}
      </QueryView>
      {editing && (
        <UserDialog
          user={'ownerOf' in editing ? null : editing}
          ownerOf={'ownerOf' in editing ? editing.ownerOf : null}
          self={!('ownerOf' in editing) && editing.id === me.id}
          roles={assignableRoles(me.role, false)}
          onClose={close}
        />
      )}
      <ReasonDialog
        open={!!resetting}
        onOpenChange={(v) => !v && setResetting(null)}
        title="Zerar autenticador"
        description={resetting ? `${resetting.fullName} sai de todas as sessões e, no próximo login, cadastra o autenticador de novo com um QR novo.` : undefined}
        placeholder="Ex.: perdeu o celular; identidade confirmada por videochamada"
        confirmLabel="Zerar autenticador"
        confirmText="Confirmo que conferi a identidade da pessoa por outro canal."
        danger
        onConfirm={async (reason) => {
          if (!resetting) return;
          await api.users.resetMfa(resetting.id, reason);
          toast.success(`Autenticador de ${resetting.fullName} zerado. No próximo login ela cadastra de novo.`);
          await qc.invalidateQueries({ queryKey: ['users'] });
        }}
      />
    </>
  );
}

function UserDialog({ user, ownerOf, self, roles, onClose }: { user: OperatorUser | null; ownerOf: string | null; self: boolean; roles: Role[]; onClose: () => void }) {
  const qc = useQueryClient();
  const stations = useStations();
  const [email, setEmail] = useState(user?.email ?? '');
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [role, setRole] = useState<Role>(user?.role ?? (ownerOf ? 'owner' : 'support'));
  const [noCap, setNoCap] = useState(user ? user.refundLimitCents === null : false);
  const [limit, setLimit] = useState(user?.refundLimitCents ? centsToInput(user.refundLimitCents) : '');
  const [scope, setScope] = useState<string[]>(user?.stationScope ?? []);
  const [clientId, setClientId] = useState(user?.client?.id ?? ownerOf ?? '');
  const [status, setStatus] = useState<'active' | 'disabled' | 'invited'>(user?.status ?? 'invited');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [emailed, setEmailed] = useState(false);

  const scoped = requiresScope(role);
  const linkable = CLIENT_ROLES.includes(role);
  const clients = useClientOptions(linkable);
  /** Dono novo é sempre de um cliente; só quem já é dono da rede continua sem vínculo. */
  const needsClient = role === 'owner' && !(user?.role === 'owner' && !user.client);
  /** Pessoa de um cliente: o escopo é o dele e não há estorno. */
  const linked = needsClient || (linkable && clientId !== '');
  const noRefund = role === 'tech' || linked;
  const canNoCap = role === 'owner' || role === 'admin';
  // undefined = padrão do papel (só no convite); null = sem teto; tech nunca estorna.
  const refundLimitCents: number | null | undefined = noRefund ? 0 : canNoCap && noCap ? null : limit.trim() ? (inputToCents(limit) ?? -1) : user ? user.refundLimitCents : undefined;

  async function save() {
    const local: Record<string, string> = {};
    if (!user && fullName.trim().length < 2) local.fullName = 'Informe o nome';
    if (!user && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) local.email = 'E-mail inválido';
    if (refundLimitCents === -1) local.refundLimitCents = 'Valor inválido';
    if (scoped && !linked && scope.length === 0) local.stationScope = 'Gerente e operador da rede precisam de pelo menos uma estação.';
    if (needsClient && !clientId) local.clientId = 'Escolha o cliente deste Dono.';
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    setError(null);
    try {
      if (user) {
        const patch: UserPatch = { refundLimitCents: refundLimitCents ?? null, stationScope: scoped && !linked ? scope : [], clientId: linked ? clientId : null };
        if (role !== user.role) patch.role = role;
        if (status !== user.status && status !== 'invited') patch.status = status;
        await api.users.update(user.id, patch);
        toast.success('Usuário atualizado. Mudança de papel ou desativação derruba as sessões da pessoa.');
        await qc.invalidateQueries({ queryKey: ['users'] });
        onClose();
      } else {
        const r = await api.users.invite({
          fullName: fullName.trim(),
          email: email.trim(),
          role,
          stationScope: scoped && !linked ? scope : [],
          clientId: linked ? clientId : null,
          refundLimitCents,
        });
        // Conta de cliente entra pelo portal Gestão; a da equipe, por este.
        const origin = linked ? GESTAO_URL.replace(/\/+$/, '') : window.location.origin;
        setEmailed(r.invite.emailQueued === true);
        setLink(`${origin}/convite?token=${encodeURIComponent(r.invite.token)}`);
        await qc.invalidateQueries({ queryKey: ['users'] });
      }
    } catch (e) {
      setErrors(fieldErrors(e));
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  }

  if (link) {
    // O convite vai por e-mail; o link continua aqui, uma única vez, para mandar por outro meio.
    const where = linked ? ' Ele abre o portal Gestão, onde o cliente trabalha.' : '';
    return (
      <Dialog
        open
        onOpenChange={(v) => !v && onClose()}
        title={emailed ? 'Convite enviado' : 'Convite criado'}
        description={
          emailed
            ? `Mandamos o convite para ${email.trim()}. Se preferir, copie o link abaixo e envie por outro meio. Ele vale por 72 horas e não aparece de novo.${where}`
            : `Envie este link para ${fullName.trim()}. Ele vale por 72 horas e não aparece de novo.${where}`
        }
        footer={
          <Button variant="dark" onClick={onClose}>
            {emailed ? 'Fechar' : 'Já enviei, fechar'}
          </Button>
        }
      >
        <div className="flex flex-col gap-3">
          {!emailed && (
            <Banner tone="warning" title="O e-mail não saiu">
              Copie o link e envie você mesmo.
            </Banner>
          )}
          <div className="flex items-center gap-2 rounded-md border border-line bg-paper px-3 py-2">
            <span className="min-w-0 flex-1 font-mono text-xs break-all">{link}</span>
            <CopyButton text={link} />
          </div>
          <p className="text-sm text-muted">No link, a pessoa cria a senha (10 caracteres ou mais) e cadastra o autenticador do celular.</p>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      title={user ? `Editar ${user.fullName}` : 'Convidar pessoa'}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="dark" loading={busy} onClick={save}>
            {user ? 'Salvar' : 'Criar convite'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {!user && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Nome" htmlFor="fullName" error={errors.fullName}>
              <Input id="fullName" value={fullName} onChange={(e) => setFullName(e.target.value)} autoFocus maxLength={120} />
            </Field>
            <Field label="E-mail de trabalho" htmlFor="email" error={errors.email}>
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
          </div>
        )}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Papel" htmlFor="role" hint={self ? 'Você não muda o próprio papel.' : (linked ? clientRoleHint : roleHint)[role]} error={errors.role}>
            <Select id="role" value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={self}>
              {(roles.includes(role) ? roles : [role, ...roles]).map((r) => (
                <option key={r} value={r}>
                  {roleLabel[r]}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Alçada de estorno"
            htmlFor="limit"
            error={errors.refundLimitCents}
            hint={linked ? 'Usuário de cliente não estorna.' : role === 'tech' ? 'Operador não estorna.' : canNoCap ? 'Dono e admin podem ficar sem teto.' : user ? 'Estorno acima disso é recusado.' : 'Em branco: o padrão do papel.'}
          >
            {noRefund ? (
              <Input id="limit" value="Não estorna" disabled />
            ) : (
              <div className="flex flex-col gap-2">
                <Input id="limit" prefix="R$" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} disabled={canNoCap && noCap} placeholder={user ? '' : 'Padrão do papel'} />
                {canNoCap && <Checkbox label="Sem teto" checked={noCap} onChange={setNoCap} />}
              </div>
            )}
          </Field>
        </div>
        {user && (
          <Field
            label="Situação"
            htmlFor="status"
            hint={self ? 'Você não desativa o próprio acesso.' : user.status === 'invited' ? 'Fica ativo quando a pessoa aceita o convite.' : 'Desativar derruba as sessões abertas da pessoa.'}
          >
            <Select id="status" value={status} onChange={(e) => setStatus(e.target.value as 'active' | 'disabled')} disabled={self}>
              {user.status === 'invited' && <option value="invited">Convidado</option>}
              {user.status !== 'invited' && <option value="active">Ativo</option>}
              <option value="disabled">Desativado</option>
            </Select>
          </Field>
        )}
        {linkable && (
          <Field
            label="Vínculo"
            htmlFor="clientId"
            error={errors.clientId}
            hint={linked ? 'No portal Gestão, vê só as estações, os moradores e o extrato deste cliente. Numa administradora, também os condomínios dela.' : 'Escolha um cliente para criar o acesso dele ao portal Gestão, começando pelo Dono.'}
          >
            <Select id="clientId" value={clientId} onChange={(e) => setClientId(e.target.value)} disabled={self}>
              <option value="" disabled={needsClient}>
                {needsClient ? 'Escolha o cliente' : 'Equipe da rede'}
              </option>
              {(clients.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.displayName} ({c.type.label})
                </option>
              ))}
            </Select>
          </Field>
        )}
        {linked ? null : scoped ? (
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-medium text-slate">Estações</legend>
            <p className="mb-2 text-xs text-muted">Gerente e operador só veem e operam as estações marcadas.</p>
            <div className="grid grid-cols-1 gap-2 rounded-md border border-line p-3 sm:grid-cols-2">
              {(stations.data ?? []).map((s) => (
                <Checkbox key={s.id} label={s.name} checked={scope.includes(s.id)} onChange={(on) => setScope((x) => (on ? [...x, s.id] : x.filter((y) => y !== s.id)))} />
              ))}
            </div>
            {errors.stationScope && <p className="mt-1 text-xs text-danger">{errors.stationScope}</p>}
          </fieldset>
        ) : (
          <p className="text-sm text-muted">{roleLabel[role]} vê a rede inteira.</p>
        )}
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
