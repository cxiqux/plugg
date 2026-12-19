'use client';

import { can, initials, roleLabel, UNAVAILABLE_IN_API, type Me, type Permission } from '@plugga/core';
import { useQuery } from '@tanstack/react-query';
import { CloudOff, LogOut, Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { browser } from 'react-dom';
import { use, useEffect, useState, type ReactNode } from 'react';
import { Dialog } from './dialog';
import { Button, cn, Mark } from './ui';
import { api } from '@/lib/api';
import { inkFor } from '@/lib/brand';
import { useLogout, useSession } from '@/lib/auth';
import { IDLE_WARNING_MS, idleLimitMs, lastActivity, markActivity, sessionStore } from '@/lib/session';

interface NavItem {
  href: string;
  label: string;
  permission: Permission;
  badge?: 'alerts' | 'tickets' | 'residents';
  /** A tela existe, mas a API ainda não tem a função: aparece desabilitada. */
  unavailable?: boolean;
}

interface NavSection {
  label: string;
  /** Páginas da seção; viram abas no topo quando a pessoa vê mais de uma. */
  items: NavItem[];
  /** Seção da Fase 2: aparece no menu, desabilitada. */
  phase2?: Permission;
}

/**
 * Portal do cliente RecarPlug (eletroposto, condomínio). Moradores só aparece para quem tem a permissão:
 * condomínio. A equipe RecarPlug usa o portal interno (M4) e não entra aqui.
 */
const NAV: NavSection[] = [
  {
    label: 'Painel',
    items: [
      { href: '/', label: 'Visão geral', permission: 'live.read' },
      { href: '/relatorios', label: 'Relatórios', permission: 'reports.export' },
    ],
  },
  { label: 'Estações', items: [{ href: '/estacoes', label: 'Estações', permission: 'monitor.read' }] },
  { label: 'Tarifas', items: [{ href: '/tarifas', label: 'Tarifas', permission: 'tariffs.draft' }] },
  {
    label: 'Monitor',
    items: [
      { href: '/monitor', label: 'Ao vivo', permission: 'monitor.read' },
      { href: '/alertas', label: 'Alertas', permission: 'alerts.read', badge: 'alerts' },
      { href: '/sessoes', label: 'Sessões', permission: 'sessions.read' },
    ],
  },
  { label: 'Chamados', items: [{ href: '/chamados', label: 'Chamados', permission: 'tickets.read', badge: 'tickets' }] },
  { label: 'Moradores', items: [{ href: '/moradores', label: 'Moradores', permission: 'residents.manage', badge: 'residents' }] },
  { label: 'Financeiro', items: [{ href: '/extrato', label: 'Extrato', permission: 'clients.read' }] },
  {
    label: 'Equipe',
    items: [
      { href: '/configuracoes/usuarios', label: 'Usuários', permission: 'users.manage' },
      { href: '/auditoria', label: 'Auditoria', permission: 'users.manage' },
    ],
  },
];

/** A seção e a página do caminho atual: a de caminho mais longo que casa (/financeiro x /financeiro/conciliacao). */
function locate(pathname: string): { section: NavSection; item: NavItem } | null {
  let found: { section: NavSection; item: NavItem } | null = null;
  for (const section of NAV) {
    for (const item of section.items) {
      const match = item.href === '/' ? pathname === '/' : pathname === item.href || pathname.startsWith(`${item.href}/`);
      if (match && (!found || item.href.length > found.item.href.length)) found = { section, item };
    }
  }
  return found;
}

export function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center bg-paper">
      <div className="flex flex-col items-center gap-3 text-sm text-muted">
        <span className="size-8 animate-spin rounded-full border-2 border-ink/15 border-t-ink" aria-hidden />
        Abrindo o portal…
      </div>
    </div>
  );
}

export function PortalShell({ children }: { children: ReactNode }) {
  // Sessão e token vivem no sessionStorage: esta parte só renderiza no navegador.
  use(browser('A sessão do operador fica no sessionStorage do navegador.'));
  const session = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (session.status === 'anonymous') {
      const motivo = session.reason === 'idle' ? '&motivo=inatividade' : '';
      router.replace(`/login?next=${encodeURIComponent(pathname)}${motivo}`);
    }
  }, [session, router, pathname]);

  if (session.status !== 'authenticated') return <Splash />;
  return (
    <Frame me={session.me}>
      {children}
    </Frame>
  );
}

function Frame({ me, children }: { me: Me; children: ReactNode }) {
  const pathname = usePathname();
  const [drawer, setDrawer] = useState(false);
  const [openedAt, setOpenedAt] = useState(pathname);

  // Fecha a gaveta do celular ao trocar de página.
  if (openedAt !== pathname) {
    setOpenedAt(pathname);
    if (drawer) setDrawer(false);
  }

  // Papel, escopo e alçada podem mudar enquanto a sessão está aberta.
  const fresh = useQuery({ queryKey: ['me'], queryFn: api.me, staleTime: 60_000 });
  useEffect(() => {
    if (fresh.data) sessionStore.updateProfile(fresh.data);
  }, [fresh.data]);

  // A API só entrega a marca a quem pode editá-la (dono e admin); os demais ficam com o tema padrão.
  const brand = useQuery({ queryKey: ['branding'], queryFn: api.branding.get, staleTime: 5 * 60_000, enabled: can(me, 'branding.manage') });
  const b = brand.data?.brand;
  useEffect(() => {
    const root = document.documentElement;
    if (b?.primaryColor) {
      root.style.setProperty('--brand', b.primaryColor);
      root.style.setProperty('--brand-ink', inkFor(b.primaryColor));
    }
    // A cor secundária vai no QR impresso; o portal fica no tema escuro do protótipo.
  }, [b?.primaryColor]);

  const displayName = me.client?.name ?? me.network.name ?? b?.name ?? 'RecarPlug Gestão';
  useEffect(() => {
    document.title = `${displayName} · Gestão`;
  }, [displayName]);

  return (
    <div className="min-h-dvh lg:pl-[220px] print:pl-0">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[220px] print:hidden lg:block">
        <Sidebar me={me} displayName={displayName} />
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-paper px-4 text-ink print:hidden lg:hidden">
        <button onClick={() => setDrawer(true)} className="-ml-1 rounded-md p-1.5 hover:bg-ink/5" aria-label="Abrir menu">
          <Menu className="size-5" />
        </button>
        <span className="flex items-center gap-2 font-display font-extrabold">
          <Mark className="size-7" />
          {displayName}
        </span>
        <span className="grid size-8 place-items-center rounded-full bg-ink/10 text-xs font-semibold">{initials(me.fullName)}</span>
      </header>

      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button className="absolute inset-0 bg-black/60" aria-label="Fechar menu" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 w-[272px] max-w-[85vw]">
            <Sidebar me={me} displayName={displayName} onClose={() => setDrawer(false)} />
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8 print:max-w-none print:p-0">
        <SectionTabs me={me} />
        {children}
      </main>
      <IdleGuard limitMs={idleLimitMs(me)} />
    </div>
  );
}

function Sidebar({ me, displayName, onClose }: { me: Me; displayName: string; onClose?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const logout = useLogout();

  const alerts = useQuery({
    queryKey: ['alerts', 'badge'],
    queryFn: () => api.alerts.list({ status: 'active' }),
    refetchInterval: 30_000,
    enabled: can(me, 'alerts.read'),
  });
  // Chamados com o prazo vencido (só os encaminhados a este cliente).
  const tickets = useQuery({
    queryKey: ['tickets', 'badge'],
    queryFn: () => api.tickets.list({ status: 'active', slaBreached: true, limit: 100 }),
    refetchInterval: 60_000,
    enabled: can(me, 'tickets.read'),
  });
  // Pedidos de morador aguardando aprovação.
  const residents = useQuery({
    queryKey: ['memberships', 'badge'],
    queryFn: () => api.memberships.list({ status: 'requested', limit: 1 }),
    refetchInterval: 60_000,
    enabled: can(me, 'residents.manage'),
  });
  const alertCount = alerts.data?.data.filter((a) => a.severity !== 'info').length ?? 0;
  const ticketCount = tickets.data?.data.length ?? 0;

  const here = locate(pathname)?.section;
  const counts = { alerts: alertCount, tickets: ticketCount, residents: residents.data?.meta.pending ?? 0 };
  const countOf = (badge?: NavItem['badge']) => (badge ? counts[badge] : 0);

  return (
    <div className="flex h-full flex-col border-r border-line bg-paper text-ink">
      <div className="flex items-center justify-between gap-2 px-4 pt-5 pb-5">
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          <Mark className="size-8" />
          <span className="min-w-0">
            <span className="block truncate font-display text-[15px] font-extrabold">{displayName}</span>
            <span className="block truncate text-[11px] text-muted">{me.network.name ?? 'RecarPlug'}</span>
          </span>
        </Link>
        {onClose && (
          <button onClick={onClose} className="rounded-md p-1.5 text-muted hover:bg-ink/5" aria-label="Fechar menu">
            <X className="size-5" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label="Menu principal">
        <ul className="flex flex-col gap-1">
          {NAV.map((section) => {
            if (section.phase2) {
              if (!can(me, section.phase2)) return null;
              return (
                <li key={section.label}>
                  <span className="flex items-center gap-2 rounded-sm px-3 py-2 text-sm text-faint" title="Fase 2" aria-disabled>
                    <span className="flex-1">{section.label}</span>
                    <span className="rounded-sm border border-line px-1.5 text-[10px] tracking-wide uppercase">Fase 2</span>
                  </span>
                </li>
              );
            }
            const items = section.items.filter((i) => can(me, i.permission));
            const first = items.find((i) => !i.unavailable) ?? items[0];
            if (!first) return null;
            const active = section === here;
            const count = items.reduce((n, i) => n + countOf(i.badge), 0);
            return (
              <li key={section.label}>
                <Link
                  href={first.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-2 rounded-sm px-3 py-2 text-sm transition',
                    active ? 'bg-brand font-medium text-brand-ink' : 'text-muted hover:text-ink',
                  )}
                >
                  <span className="flex-1">{section.label}</span>
                  {count > 0 && <span className="tnum rounded-sm bg-danger px-1.5 text-[11px] font-semibold text-night">{count >= 100 ? '99+' : count}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="flex items-center gap-3 border-t border-line px-4 py-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ink/10 text-xs font-semibold">{initials(me.fullName)}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{me.fullName}</p>
          <p className="truncate text-xs text-muted">
            {roleLabel[me.role]}
            {me.networkWide ? ' · rede inteira' : ` · ${me.stationScope.length} estaç${me.stationScope.length === 1 ? 'ão' : 'ões'}`}
          </p>
        </div>
        <button
          onClick={async () => {
            await logout();
            router.replace('/login');
          }}
          className="rounded-md p-2 text-muted hover:bg-ink/5 hover:text-ink"
          aria-label="Sair"
          title="Sair"
        >
          <LogOut className="size-4" />
        </button>
      </div>
    </div>
  );
}

/** Abas da seção (Monitor: Ao vivo, Alertas, Sessões…), quando a pessoa vê mais de uma página dela. */
function SectionTabs({ me }: { me: Me }) {
  const pathname = usePathname();
  const here = locate(pathname);
  if (!here) return null;
  const items = here.section.items.filter((i) => can(me, i.permission));
  if (items.length < 2) return null;
  return (
    <nav aria-label={`Páginas de ${here.section.label}`} className="mb-6 flex gap-1 overflow-x-auto border-b border-line print:hidden">
      {items.map((i) => {
        const active = i === here.item;
        return (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active ? 'page' : undefined}
            title={i.unavailable ? UNAVAILABLE_IN_API : undefined}
            className={cn(
              '-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm whitespace-nowrap transition',
              active ? 'border-brand font-medium text-ink' : 'border-transparent text-muted hover:text-ink',
              i.unavailable && !active && 'text-faint',
            )}
          >
            {i.label}
            {i.unavailable && <CloudOff className="size-3.5" aria-label={UNAVAILABLE_IN_API} />}
          </Link>
        );
      })}
    </nav>
  );
}

/** RN-M3-15: avisa um minuto antes e encerra a sessão depois do tempo sem uso da API (15 min). */
function IdleGuard({ limitMs }: { limitMs: number }) {
  const [warnLeft, setWarnLeft] = useState<number | null>(null);
  const logout = useLogout();
  const router = useRouter();

  useEffect(() => {
    let lastMark = 0;
    const onUse = () => {
      const t = Date.now();
      if (t - lastMark < 10_000) return;
      lastMark = t;
      markActivity(t);
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'pointermove'] as const;
    for (const e of events) window.addEventListener(e, onUse, { passive: true });

    const timer = window.setInterval(() => {
      const idle = Date.now() - (lastActivity() ?? 0);
      if (idle >= limitMs) {
        window.clearInterval(timer);
        void logout('idle').then(() => router.replace('/login?motivo=inatividade'));
        return;
      }
      const left = limitMs - idle;
      setWarnLeft(left <= IDLE_WARNING_MS ? Math.ceil(left / 1000) : null);
    }, 1_000);

    return () => {
      for (const e of events) window.removeEventListener(e, onUse);
      window.clearInterval(timer);
    };
  }, [logout, router, limitMs]);

  return (
    <Dialog
      open={warnLeft !== null}
      onOpenChange={(open) => {
        if (!open) {
          markActivity();
          setWarnLeft(null);
        }
      }}
      title="Sua sessão vai cair"
      description={`Por segurança, o portal encerra a sessão depois de ${Math.round(limitMs / 60_000)} minutos sem uso. Faltam ${warnLeft ?? 0} s.`}
      size="sm"
      footer={
        <>
          <Button
            variant="ghost"
            onClick={async () => {
              await logout('logout');
              router.replace('/login');
            }}
          >
            Sair agora
          </Button>
          <Button
            variant="dark"
            onClick={() => {
              markActivity();
              setWarnLeft(null);
            }}
          >
            Continuar conectado
          </Button>
        </>
      }
    />
  );
}
