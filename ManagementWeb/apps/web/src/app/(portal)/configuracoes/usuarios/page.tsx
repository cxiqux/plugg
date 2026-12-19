'use client';

/**
 * Usuários: a equipe do cliente, com papel e situação. O convite devolve o link uma única vez (o convite
 * também vai por e-mail, pelo Brevo; o link é o plano B): a pessoa cria a senha e cadastra o autenticador. Dono
 * gerencia todos, mas não cria outro dono (isso é do portal interno, RN-M4-10); admin, todos menos o dono.
 * Zerar o autenticador resolve o celular perdido: a pessoa refaz o cadastro no próximo login. Usuário de
 * cliente não estorna e vê todas as estações do cliente, então não há alçada nem escopo aqui.
 */
import {
  assignableRoles,
  canManageRole,
  clientRoleHint,
  dateTime,
  fieldErrors,
  messageFor,
  roleLabel,
  userStatusLabel,
  type OperatorUser,
  type Role,
  type UserPatch,
} from '@plugga/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Pencil, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { CopyButton } from '@/components/charger-dialog';
import { Dialog } from '@/components/dialog';
import { QueryView } from '@/components/domain';
import { ReasonDialog } from '@/components/reason-dialog';
import { Badge, Banner, Button, Card, Field, Input, PageHeader, Select, Table, Td, Th } from '@/components/ui';
import { api } from '@/lib/api';
import { useMe } from '@/lib/auth';

export default function UsersPage() {
  const me = useMe();
  const q = useQuery({ queryKey: ['users'], queryFn: api.users.list });
  const [editing, setEditing] = useState<OperatorUser | 'new' | null>(null);
  const [resetting, setResetting] = useState<OperatorUser | null>(null);
  const qc = useQueryClient();

  return (
    <>
      <PageHeader
        title="Usuários"
        description={`A equipe de ${me.client?.name ?? 'seu cliente'}. O mesmo login serve o portal e o app de gestão.`}
        actions={
          <Button variant="dark" icon={<UserPlus className="size-4" />} onClick={() => setEditing('new')}>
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
      {editing && <UserDialog user={editing === 'new' ? null : editing} self={editing !== 'new' && editing.id === me.id} roles={assignableRoles(me.role, true)} onClose={() => setEditing(null)} />}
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

function UserDialog({ user, self, roles, onClose }: { user: OperatorUser | null; self: boolean; roles: Role[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [email, setEmail] = useState(user?.email ?? '');
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [role, setRole] = useState<Role>(user?.role ?? 'manager');
  const [status, setStatus] = useState<'active' | 'disabled' | 'invited'>(user?.status ?? 'invited');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  /** O convite entrou na fila de e-mail (Brevo). O link aparece de qualquer jeito, como plano B. */
  const [emailed, setEmailed] = useState(false);

  async function save() {
    const local: Record<string, string> = {};
    if (!user && fullName.trim().length < 2) local.fullName = 'Informe o nome';
    if (!user && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) local.email = 'E-mail inválido';
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    setError(null);
    try {
      if (user) {
        const patch: UserPatch = {};
        if (role !== user.role) patch.role = role;
        if (status !== user.status && status !== 'invited') patch.status = status;
        await api.users.update(user.id, patch);
        toast.success('Usuário atualizado. Mudança de papel ou desativação derruba as sessões da pessoa.');
        await qc.invalidateQueries({ queryKey: ['users'] });
        onClose();
      } else {
        const r = await api.users.invite({ fullName: fullName.trim(), email: email.trim(), role });
        setEmailed(r.invite.emailQueued === true);
        setLink(`${window.location.origin}/convite?token=${encodeURIComponent(r.invite.token)}`);
        setEmailed(r.invite.emailQueued === true);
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
    return (
      <Dialog
        open
        onOpenChange={(v) => !v && onClose()}
        title="Convite criado"
        description={
          emailed
            ? `Enviamos o convite para ${email.trim()}. O link vale por 72 horas.`
            : `Envie este link para ${fullName.trim()}. Ele vale por 72 horas e não aparece de novo.`
        }
        footer={
          <Button variant="dark" onClick={onClose}>
            {emailed ? 'Fechar' : 'Já enviei, fechar'}
          </Button>
        }
      >
        <div className="flex flex-col gap-3">
          {emailed ? (
            <Banner tone="info" title="Convite enviado por e-mail">
              Se o e-mail não chegar (confira o spam), copie o link abaixo e envie por outro canal. Ele não aparece de novo.
            </Banner>
          ) : (
            <Banner tone="warning" title="Guarde o link agora">
              Não foi possível enviar o e-mail do convite. Envie o link abaixo; se perder, desative este usuário e convide de novo.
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
          <Field label="Papel" htmlFor="role" hint={self ? 'Você não muda o próprio papel.' : clientRoleHint[role]} error={errors.role}>
            <Select id="role" value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={self}>
              {(roles.includes(role) ? roles : [role, ...roles]).map((r) => (
                <option key={r} value={r}>
                  {roleLabel[r]}
                </option>
              ))}
            </Select>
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
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
