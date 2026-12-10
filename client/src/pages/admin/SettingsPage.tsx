import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ShieldCheck, UserCheck, UserPlus, UserRoundX } from 'lucide-react';
import { api, errorMessage, fieldErrors } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { qk, useStaff } from '@/lib/queries';
import { timeAgo } from '@/lib/format';
import { Avatar, Badge, Button, Field, IconButton, Modal, PageHeader, SectionTitle } from '@/components/ui';
import { AccountSettings } from '@/components/AccountSettings';

export default function SettingsPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');
  return (
    <div>
      <PageHeader title="Settings" subtitle={isAdmin ? 'Your account and team access' : 'Your account settings'} />
      <AccountSettings />
      {isAdmin && <TeamSettings />}
    </div>
  );
}

function TeamSettings() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: staff = [] } = useStaff();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ fullName: '', email: '', password: '', role: 'CREATOR' as 'ADMIN' | 'CREATOR' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    setErrors({});
    try {
      await api.post('/admin/staff', form);
      toast.success(`${form.fullName} added as ${form.role.toLowerCase()}`);
      setOpen(false);
      setForm({ fullName: '', email: '', password: '', role: 'CREATOR' });
      void qc.invalidateQueries({ queryKey: qk.staff });
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(id: number, isActive: boolean) {
    try {
      await api.patch(`/admin/users/${id}/status`, { isActive });
      void qc.invalidateQueries({ queryKey: qk.staff });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <>
      <div className="card mt-6 p-6">
        <SectionTitle
          icon={<ShieldCheck className="h-4 w-4" />}
          action={<IconButton label="Add team member" tone="blue" aria-haspopup="dialog" onClick={() => setOpen(true)}><UserPlus aria-hidden="true" className="h-4 w-4" /></IconButton>}
        >
          Team & roles
        </SectionTitle>
        <p className="mb-4 text-[13px] text-slate-500">
          <b>Administrators</b> have full access. <b>Creators</b> can review In Progress orders and complete them by entering bank details.
        </p>
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {staff.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <Avatar name={s.fullName} />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-800">{s.fullName} {s.id === user?.id && <span className="text-[12px] font-normal text-slate-500">(you)</span>}</p>
                <p className="text-[12px] text-slate-500">{s.email} · last active {s.lastLoginAt ? timeAgo(s.lastLoginAt) : 'never'}</p>
              </div>
              <Badge tone={s.roles.includes('ADMIN') ? 'blue' : 'violet'}>{s.roles.includes('ADMIN') ? 'Administrator' : 'Creator'}</Badge>
              {!s.isActive && <Badge tone="red">Disabled</Badge>}
              {s.id !== user?.id && (
                <IconButton label={s.isActive ? 'Disable team member' : 'Enable team member'} tone={s.isActive ? 'amber' : 'green'} onClick={() => toggle(s.id, !s.isActive)}>
                  {s.isActive ? <UserRoundX aria-hidden="true" className="h-4 w-4" /> : <UserCheck aria-hidden="true" className="h-4 w-4" />}
                </IconButton>
              )}
            </li>
          ))}
        </ul>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add team member"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button loading={busy} onClick={create}>Add member</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Full name" required error={errors.fullName}>
            <input className="input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          </Field>
          <Field label="Email" required error={errors.email}>
            <input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Temporary password" required error={errors.password} hint="Share securely; ask them to change it after first sign-in">
            <input className="input" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </Field>
          <Field label="Role">
            <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as 'ADMIN' | 'CREATOR' })}>
              <option value="CREATOR">Creator</option>
              <option value="ADMIN">Administrator</option>
            </select>
          </Field>
        </div>
      </Modal>
    </>
  );
}
