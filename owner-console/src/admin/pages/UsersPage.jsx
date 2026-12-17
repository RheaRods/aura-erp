import React, { useState } from 'react';
import { Shield, UserPlus, Users, UserCheck, UserX } from 'lucide-react';
import { Page, Card, PageHead, Toolbar, KpiGrid, Kpi, DataTable, Tag, Btn, SearchBox, Pills, FormModal, StatusBadge, Avatar } from '../ui';

const FIELDS = [
  { name: 'name', label: 'Full name' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'role', label: 'Role / permission level', type: 'select', options: ['Manager', 'Staff', 'Admin'] },
];
const ROLE_TONE = { Admin: 'violet', Manager: 'blue', Staff: 'slate' };
const opts = (list) => list.map(([value, label]) => ({ value, label }));

export default function UsersPage({ users, onToggleStatus, onSaveUser }) {
  const [q, setQ] = useState('');
  const [role, setRole] = useState('All roles');
  const [status, setStatus] = useState('All statuses');
  const [modal, setModal] = useState(null); // null | { user? }

  const filtered = users.filter((u) =>
    (u.name + u.email).toLowerCase().includes(q.toLowerCase()) &&
    (role === 'All roles' || u.role === role) && (status === 'All statuses' || u.status === status));
  const active = users.filter((u) => u.status === 'Active').length;

  return (
    <Page>
      <PageHead title="User Management" sub="Add, edit and activate or deactivate Admin, Manager and Staff accounts.">
        <Btn variant="primary" onClick={() => setModal({})}><UserPlus className="h-4 w-4" /> Add User</Btn>
      </PageHead>

      <KpiGrid cols={4}>
        <Kpi label="Total users" value={users.length} note="all accounts" icon={Users} tone="blue" />
        <Kpi label="Active" value={active} note="can sign in" icon={UserCheck} tone="emerald" />
        <Kpi label="Inactive" value={users.length - active} note="access switched off" icon={UserX} tone="rose" />
        <Kpi label="Admins" value={users.filter((u) => u.role === 'Admin').length} note="full access" icon={Shield} tone="violet" />
      </KpiGrid>

      <Toolbar>
        <SearchBox className="w-full sm:w-72" placeholder="Search name or email" aria-label="Search users" value={q} onChange={(e) => setQ(e.target.value)} />
        <Pills label="Filter by role" value={role} onChange={setRole}
          options={opts([['All roles', 'All roles'], ['Admin', 'Admin'], ['Manager', 'Manager'], ['Staff', 'Staff']])} />
        <Pills label="Filter by status" value={status} onChange={setStatus}
          options={opts([['All statuses', 'All'], ['Active', 'Active'], ['Inactive', 'Inactive']])} />
      </Toolbar>

      <Card flush>
        <DataTable
          headers={['User', 'Email', 'Role', 'Last login', 'Status', 'Actions']}
          empty="No users match your filters."
          rows={filtered.map((u) => [
            <span key="n" className="flex items-center gap-3"><Avatar name={u.name} size="w-9 h-9 text-xs" />{u.name}</span>,
            u.email,
            <StatusBadge key="r" tone={ROLE_TONE[u.role] || 'slate'} label={u.role} />,
            <span key="l" className="text-ink-500">{u.lastLogin}</span>,
            <Tag key="s">{u.status}</Tag>,
            <span key="a" className="flex gap-2">
              <Btn onClick={() => setModal({ user: u })}>Edit</Btn>
              {u.role !== 'Admin' && (u.status === 'Active'
                ? <Btn variant="danger" onClick={() => onToggleStatus(u.email)}>Deactivate</Btn>
                : <Btn onClick={() => onToggleStatus(u.email)}>Activate</Btn>)}
            </span>,
          ])}
        />
      </Card>

      {modal && (
        <FormModal title={modal.user ? 'Edit User' : 'Add New User'} fields={FIELDS} initial={modal.user}
          submitLabel={modal.user ? 'Save changes' : 'Add user'}
          onClose={() => setModal(null)}
          onSubmit={(v) => { onSaveUser(v, modal.user?.email); setModal(null); }} />
      )}
    </Page>
  );
}
