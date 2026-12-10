import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { AlertTriangle, Bell, CheckCheck, ChevronDown, Inbox, Landmark, LogOut, Menu, UserCog, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { api, unwrap } from '@/lib/api';
import { qk, type ReviewCounts } from '@/lib/queries';
import { STATUS_META } from '@/lib/status';
import { timeAgo } from '@/lib/format';
import { Avatar } from '@/components/ui';
import type { OrderStatus } from '@/types';

function useOutsideClose(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && onClose();
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [onClose]);
  return ref;
}

interface Notice {
  id: string;
  orderId: number;
  title: string;
  text: string;
  at: string;
  tone: 'warn' | 'info';
}

const SEEN_KEY = 'accountflow.notifs.seen';
const readSeen = () => {
  try {
    return localStorage.getItem(SEEN_KEY) ?? '';
  } catch {
    return '';
  }
};

function useNotices(): Notice[] {
  const { isStaff, hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');
  const staff = useQuery({
    queryKey: qk.stats,
    queryFn: () => unwrap(api.get('/admin/stats')),
    enabled: isAdmin,
    refetchInterval: 60_000,
  });
  const customer = useQuery({
    queryKey: ['customer-overview'],
    queryFn: () => unwrap(api.get('/customer/overview')),
    enabled: !isStaff,
    refetchInterval: 60_000,
  });

  if (isStaff) {
    if (!isAdmin) return [];
    const d = staff.data as { attention?: any[]; recentActivity?: any[] } | undefined;
    if (!d) return [];
    const attention: Notice[] = (d.attention ?? []).map((o) => ({
      id: `a${o.id}`,
      orderId: o.id,
      title: `${o.orderNumber} · ${o.fullName}`,
      text: o.holdReason ?? `${STATUS_META[o.status as OrderStatus].label} needs attention`,
      at: o.statusChangedAt,
      tone: 'warn',
    }));
    const activity: Notice[] = (d.recentActivity ?? []).map((a) => ({
      id: `r${a.id}`,
      orderId: a.order.id,
      title: a.order.orderNumber,
      text: a.fromStatus ? `Moved to ${STATUS_META[a.toStatus as OrderStatus].label}` : 'New order submitted',
      at: a.createdAt,
      tone: 'info',
    }));
    return [...attention, ...activity].sort((x, y) => +new Date(y.at) - +new Date(x.at)).slice(0, 10);
  }

  const d = customer.data as { orders?: any[] } | undefined;
  if (!d?.orders) return [];
  return d.orders
    .map((o): Notice => ({
      id: `o${o.id}`,
      orderId: o.id,
      title: o.orderNumber,
      text: o.holdReason ?? `${STATUS_META[o.status as OrderStatus].label}`,
      at: o.statusChangedAt ?? o.createdAt,
      tone: o.status === 'ON_HOLD' || o.status === 'REJECTED' ? 'warn' : 'info',
    }))
    .sort((x, y) => +new Date(y.at) - +new Date(x.at))
    .slice(0, 10);
}

function NotificationBell() {
  const { isStaff } = useAuth();
  const navigate = useNavigate();
  const notices = useNotices();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(readSeen);
  const ref = useOutsideClose(() => setOpen(false));
  const unread = notices.filter((n) => n.at > seen).length;

  function toggle() {
    setOpen((o) => {
      const next = !o;
      if (next && notices.length) {
        const latest = notices[0].at;
        setSeen(latest);
        try {
          localStorage.setItem(SEEN_KEY, latest);
        } catch {
          /* ignore */
        }
      }
      return next;
    });
  }

  function go(n: Notice) {
    setOpen(false);
    navigate(isStaff ? `/admin/orders?order=${n.orderId}` : '/portal/orders');
  }

  return (
    <div ref={ref} className="relative">
      <button onClick={toggle} className="relative rounded-full p-2 text-slate-500 hover:bg-slate-100" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open}>
        <Bell className="h-[18px] w-[18px]" />
        {unread > 0 && <span className="absolute right-1.5 top-1.5 flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" /><span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" /></span>}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-80 animate-fade-in overflow-hidden rounded-xl bg-white shadow-lift ring-1 ring-slate-200">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
            <p className="text-[13px] font-semibold text-slate-800">Notifications</p>
            {unread > 0 && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700">{unread} new</span>}
          </div>
          <div className="scrollbar-thin max-h-96 overflow-y-auto">
            {notices.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-slate-400">
                <CheckCheck className="h-6 w-6" />
                <p className="text-[13px]">You're all caught up</p>
              </div>
            ) : (
              notices.map((n) => (
                <button key={n.id} onClick={() => go(n)} className="flex w-full gap-3 border-b border-slate-50 px-4 py-3 text-left hover:bg-slate-50">
                  <span className={clsx('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full', n.tone === 'warn' ? 'bg-amber-50 text-amber-600' : 'bg-brand-50 text-brand-600')}>
                    {n.tone === 'warn' ? <AlertTriangle className="h-3.5 w-3.5" /> : <Inbox className="h-3.5 w-3.5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium text-slate-800">{n.title}</span>
                    <span className="block truncate text-[12.5px] text-slate-500">{n.text}</span>
                    <span className="mt-0.5 block text-[11.5px] text-slate-400">{timeAgo(n.at)}</span>
                  </span>
                </button>
              ))
            )}
          </div>
          <button onClick={() => (setOpen(false), navigate(isStaff ? '/admin/orders' : '/portal/orders'))} className="block w-full border-t border-slate-100 py-2.5 text-center text-[12.5px] font-medium text-brand-600 hover:bg-slate-50">
            View all orders
          </button>
        </div>
      )}
    </div>
  );
}

function TopUserMenu({ accountPath }: { accountPath: string }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(() => setOpen(false));
  const roleLabel = user?.roles.includes('ADMIN') ? 'Administrator' : user?.roles.includes('CREATOR') ? 'Creator' : 'Customer';
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="rounded-full ring-offset-2 transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-brand-500" aria-label="Account menu" aria-expanded={open}>
        <Avatar name={user?.fullName} size="sm" className="h-8 w-8 bg-slate-200 text-slate-700" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-56 animate-fade-in overflow-hidden rounded-xl bg-white py-1 text-sm shadow-lift ring-1 ring-slate-200">
          <div className="border-b border-slate-100 px-3 py-2.5">
            <p className="truncate font-medium text-slate-800">{user?.fullName}</p>
            <p className="truncate text-[12px] text-slate-500">{user?.email}</p>
            <p className="mt-0.5 text-[11.5px] text-slate-400">{roleLabel}</p>
          </div>
          <button className="flex w-full items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50" onClick={() => (setOpen(false), navigate(accountPath))}>
            <UserCog className="h-4 w-4" /> Account settings
          </button>
          <button className="flex w-full items-center gap-2 px-3 py-2 text-rose-600 hover:bg-rose-50" onClick={() => (logout(), navigate('/login'))}>
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  end?: boolean;
  count?: keyof ReviewCounts;
}

function Logo() {
  return (
    <div className="flex items-center gap-2.5 px-2 text-white">
      <Landmark className="h-6 w-6" strokeWidth={2.2} />
      <span className="text-[19px] font-bold tracking-tight">AccountFlow</span>
    </div>
  );
}

function UserMenu({ placement, accountPath }: { placement: 'top' | 'bottom'; accountPath: string }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);
  const roleLabel = user?.roles.includes('ADMIN') ? 'Administrator' : user?.roles.includes('CREATOR') ? 'Creator' : 'Customer';
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className={clsx(
          'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition',
          placement === 'top' ? 'bg-navy-950/60 ring-1 ring-white/10 hover:bg-navy-950/80' : 'hover:bg-white/5',
        )}
      >
        <Avatar name={user?.fullName} className="bg-brand-500/90 text-white" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold text-white">{user?.fullName}</span>
          <span className="block truncate text-[12px] text-slate-400">{roleLabel}</span>
        </span>
        <ChevronDown className={clsx('h-4 w-4 text-slate-400 transition', open && 'rotate-180')} />
      </button>
      {open && (
        <div
          className={clsx(
            'absolute left-0 right-0 z-30 animate-fade-in overflow-hidden rounded-xl bg-white py-1 text-sm shadow-lift ring-1 ring-slate-200',
            placement === 'top' ? 'top-full mt-2' : 'bottom-full mb-2',
          )}
        >
          <div className="border-b border-slate-100 px-3 py-2 text-[12px] text-slate-500">{user?.email}</div>
          <button
            className="flex w-full items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-50"
            onClick={() => {
              setOpen(false);
              navigate(accountPath);
            }}
          >
            <UserCog className="h-4 w-4" /> Account settings
          </button>
          <button
            className="flex w-full items-center gap-2 px-3 py-2 text-rose-600 hover:bg-rose-50"
            onClick={() => {
              logout();
              navigate('/login');
            }}
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

function Sidebar({ nav, counts, userPlacement, accountPath, onNavigate }: { nav: NavItem[]; counts?: ReviewCounts; userPlacement: 'top' | 'bottom'; accountPath: string; onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col bg-navy-800 px-3 pb-4 pt-6">
      <Logo />
      {userPlacement === 'top' && (
        <div className="mt-6">
          <UserMenu placement="top" accountPath={accountPath} />
        </div>
      )}
      <nav className="mt-6 flex-1 space-y-1 overflow-y-auto">
        {nav.map(({ to, label, icon: Icon, end, count }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              clsx(
                'group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[14px] font-medium transition',
                isActive ? 'bg-navy-600 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]' : 'text-slate-200/90 hover:bg-white/5 hover:text-white',
              )
            }
          >
            <Icon className="h-[18px] w-[18px] shrink-0 opacity-90" />
            <span className="min-w-0 flex-1">{label}</span>
            {count && !!counts?.[count] && (
              <span className="shrink-0 rounded-full bg-brand-500 px-1.5 text-xs font-semibold tabular-nums text-white" aria-label={`${counts[count]} unreviewed`}>
                {counts[count]}
              </span>
            )}
          </NavLink>
        ))}
      </nav>
      {userPlacement === 'bottom' && (
        <div className="border-t border-white/10 pt-3">
          <UserMenu placement="bottom" accountPath={accountPath} />
        </div>
      )}
    </div>
  );
}

export function AppShell({ nav, userPlacement, accountPath, topbar }: { nav: NavItem[]; userPlacement: 'top' | 'bottom'; accountPath: string; topbar?: ReactNode }) {
  const { isStaff } = useAuth();
  const { data: counts } = useQuery({
    queryKey: qk.reviewCounts,
    queryFn: ({ signal }) => unwrap(api.get<ReviewCounts>('/admin/reviews/counts', { signal })),
    enabled: isStaff,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setMobileOpen(false), [location.pathname]);

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[240px] lg:block">
        <Sidebar nav={nav} counts={counts} userPlacement={userPlacement} accountPath={accountPath} />
      </aside>

      {/* Mobile sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <div className="relative h-full w-[260px] animate-[slide-in-left_.2s_ease-out]">
            <Sidebar nav={nav} counts={counts} userPlacement={userPlacement} accountPath={accountPath} onNavigate={() => setMobileOpen(false)} />
            <button className="absolute right-3 top-6 rounded-lg p-1.5 text-slate-300 hover:bg-white/10" onClick={() => setMobileOpen(false)} aria-label="Close menu">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-[240px]">
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-slate-200/70 bg-white/80 px-4 backdrop-blur lg:border-none lg:bg-transparent lg:px-8 lg:backdrop-blur-0">
          <div className="flex items-center gap-2 lg:hidden">
            <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100" onClick={() => setMobileOpen(true)} aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </button>
            <span className="flex items-center gap-2 font-bold text-navy-800">
              <Landmark className="h-5 w-5" /> AccountFlow
            </span>
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            {topbar}
            <NotificationBell />
            <TopUserMenu accountPath={accountPath} />
          </div>
        </header>
        <main className="flex-1 px-4 pb-10 pt-2 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
