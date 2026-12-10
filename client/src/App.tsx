import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import {
  Building2,
  CalendarClock,
  CircleDollarSign,
  ClipboardList,
  FilePlus2,
  FileText,
  Home,
  Kanban,
  Receipt,
  Settings,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';
import { customerPortalEnabled } from './lib/features';
import { useAuth } from './lib/auth';
import { AppShell, type NavItem } from './components/layout/AppShell';
import { Spinner } from './components/ui';
import type { Role, User } from './types';

import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import VerifyEmailPage from './pages/auth/VerifyEmailPage';

import AdminDashboard from './pages/admin/DashboardPage';
import CreatorDashboard from './pages/admin/CreatorDashboard';
import OrdersPage from './pages/admin/OrdersPage';
import CustomersPage from './pages/admin/CustomersPage';
import BankAccountsPage from './pages/admin/BankAccountsPage';
import SchedulesPage from './pages/admin/SchedulesPage';
import WalletsPage from './pages/admin/WalletsPage';
import PaymentsPage from './pages/admin/PaymentsPage';
import AuditLogsPage from './pages/admin/AuditLogsPage';
import SettingsPage from './pages/admin/SettingsPage';

import CustomerDashboard from './pages/customer/DashboardPage';
import SubmitOrderPage from './pages/customer/SubmitOrderPage';
import MyOrdersPage from './pages/customer/MyOrdersPage';
import MyAccountPage from './pages/customer/MyAccountPage';
import PaymentHistoryPage from './pages/customer/PaymentHistoryPage';

const homeFor = (u: User) => u.roles.some((r) => r === 'ADMIN' || r === 'CREATOR') ? '/admin' : customerPortalEnabled ? '/portal' : '/login';

function FullScreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Spinner className="h-8 w-8" />
    </div>
  );
}

function RequireAuth({ roles, children, requireVerified }: { roles: Role[]; children: ReactNode; requireVerified?: boolean }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!user.roles.some((r) => roles.includes(r))) return <Navigate to={homeFor(user)} replace />;
  if (requireVerified && !user.emailVerifiedAt) return <Navigate to="/verify-email" replace />;
  return <>{children}</>;
}

function GuestOnly({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (user) return <Navigate to={homeFor(user)} replace />;
  return <>{children}</>;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  return <Navigate to={user ? homeFor(user) : '/login'} replace />;
}

export default function App() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');

  const adminNav: NavItem[] = [
    { to: '/admin', label: 'Dashboard', icon: Home, end: true },
    { to: '/admin/orders', label: 'Orders', icon: Kanban, count: 'orders' },
    { to: '/admin/customers', label: 'Customers', icon: Users },
    { to: '/admin/bank-accounts', label: 'Bank Accounts', icon: Building2, count: 'bankAccounts' },
    { to: '/admin/payment-schedules', label: 'Payment Schedules', icon: CalendarClock, count: 'schedules' },
    { to: '/admin/wallets', label: 'Wallets', icon: Wallet },
    { to: '/admin/payments', label: 'Payments', icon: CircleDollarSign, count: 'payments' },
    ...(hasRole('ADMIN') ? [{ to: '/admin/audit-logs', label: 'Audit Logs', icon: FileText }] : []),
    { to: '/admin/settings', label: 'Settings', icon: Settings },
  ];

  const customerNav: NavItem[] = [
    { to: '/portal', label: 'Dashboard', icon: Home, end: true },
    { to: '/portal/submit', label: 'Submit Order', icon: FilePlus2 },
    { to: '/portal/orders', label: 'My Orders', icon: ClipboardList },
    { to: '/portal/account', label: 'My Account', icon: UserRound },
    { to: '/portal/payments', label: 'Payment History', icon: Receipt },
  ];

  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
      {customerPortalEnabled && <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />}
      {customerPortalEnabled && <Route path="/verify-email" element={<RequireAuth roles={['CUSTOMER']}><VerifyEmailPage /></RequireAuth>} />}

      <Route
        path="/admin"
        element={
          <RequireAuth roles={['ADMIN', 'CREATOR']}>
            <AppShell nav={isAdmin ? adminNav : adminNav.filter((item) => ['/admin', '/admin/orders', '/admin/payment-schedules', '/admin/payments', '/admin/settings'].includes(item.to))} userPlacement="top" accountPath="/admin/settings" />
          </RequireAuth>
        }
      >
        <Route index element={isAdmin ? <AdminDashboard /> : <CreatorDashboard />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="customers" element={<RequireAuth roles={['ADMIN']}><CustomersPage /></RequireAuth>} />
        <Route path="bank-accounts" element={<RequireAuth roles={['ADMIN']}><BankAccountsPage /></RequireAuth>} />
        <Route path="payment-schedules" element={<SchedulesPage />} />
        <Route path="wallets" element={<RequireAuth roles={['ADMIN']}><WalletsPage /></RequireAuth>} />
        <Route path="payments" element={<PaymentsPage />} />
        <Route path="audit-logs" element={<RequireAuth roles={['ADMIN']}><AuditLogsPage /></RequireAuth>} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>

      {customerPortalEnabled && <Route
        path="/portal"
        element={
          <RequireAuth roles={['CUSTOMER']} requireVerified>
            <AppShell nav={customerNav} userPlacement="bottom" accountPath="/portal/account" />
          </RequireAuth>
        }
      >
        <Route index element={<CustomerDashboard />} />
        <Route path="submit" element={<SubmitOrderPage />} />
        <Route path="orders" element={<MyOrdersPage />} />
        <Route path="account" element={<MyAccountPage />} />
        <Route path="payments" element={<PaymentHistoryPage />} />
      </Route>}

      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
