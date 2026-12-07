'use client';

import { useState, useEffect, useCallback } from 'react';
import DashboardShell from './DashboardShell';
import { apiRequest } from '../lib/csrf-client';

export default function UsersClient({ user }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [feedback, setFeedback] = useState(null);

  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'SALES_STAFF',
  });
  const [creating, setCreating] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const params = new URLSearchParams();
      if (roleFilter) params.set('role', roleFilter);
      if (statusFilter) params.set('isActive', statusFilter);

      const query = params.toString();
      const res = await apiRequest(`/api/crm/users${query ? `?${query}` : ''}`);
      if (!res.ok) {
        setErrorMsg(res.payload?.message || 'Unable to load staff accounts.');
        return;
      }

      setUsers(res.payload?.data?.users || []);
    } catch {
      setErrorMsg('Unable to reach server.');
    } finally {
      setLoading(false);
    }
  }, [roleFilter, statusFilter]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  async function handleCreateUser(event) {
    event.preventDefault();
    setFeedback(null);

    if (createForm.name.trim().length < 2) {
      setFeedback({ type: 'error', text: 'Staff name must be at least 2 characters.' });
      return;
    }
    if (!createForm.email.trim()) {
      setFeedback({ type: 'error', text: 'Staff email is required.' });
      return;
    }
    if (createForm.password.length < 8) {
      setFeedback({ type: 'error', text: 'Password must be at least 8 characters.' });
      return;
    }

    setCreating(true);
    try {
      const res = await apiRequest('/api/crm/users', {
        method: 'POST',
        body: JSON.stringify({
          name: createForm.name.trim(),
          email: createForm.email.trim(),
          password: createForm.password,
          role: createForm.role,
        }),
      });

      if (!res.ok) {
        const detail = res.payload?.errors?.[0]?.message;
        setFeedback({
          type: 'error',
          text: detail ? `${res.payload.message} (${detail})` : res.payload?.message || 'Failed to create staff user.',
        });
        return;
      }

      setFeedback({ type: 'success', text: 'Staff account created successfully.' });
      setCreateForm({ name: '', email: '', password: '', role: 'SALES_STAFF' });
      await fetchUsers();
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(staffMember) {
    setFeedback(null);
    setUpdatingId(staffMember.id);
    try {
      const res = await apiRequest(`/api/crm/users/${staffMember.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !staffMember.isActive }),
      });

      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: res.payload?.message || 'Failed to update staff status.',
        });
        return;
      }

      setFeedback({
        type: 'success',
        text: `${staffMember.name} is now ${!staffMember.isActive ? 'active' : 'deactivated'}.`,
      });
      await fetchUsers();
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleChangeRole(staffMember, nextRole) {
    setFeedback(null);
    setUpdatingId(staffMember.id);
    try {
      const res = await apiRequest(`/api/crm/users/${staffMember.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });

      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: res.payload?.message || 'Failed to update staff role.',
        });
        return;
      }

      setFeedback({
        type: 'success',
        text: `Updated ${staffMember.name}'s role to ${nextRole}.`,
      });
      await fetchUsers();
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <DashboardShell user={user} title="Staff Management (Admin Only)">
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-error'}`}
        >
          {feedback.text}
        </div>
      )}

      {/* Create Staff Account */}
      <section className="card" style={{ marginTop: 0 }}>
        <h2>Create Staff Account</h2>
        <form onSubmit={handleCreateUser} noValidate>
          <div className="filter-bar">
            <div className="form-group">
              <label htmlFor="staff-name">
                Full Name <span aria-hidden="true">*</span>
              </label>
              <input
                id="staff-name"
                name="name"
                type="text"
                className="form-control"
                required
                value={createForm.name}
                onChange={(e) => setCreateForm((p) => ({ ...p, name: e.target.value }))}
              />
            </div>

            <div className="form-group">
              <label htmlFor="staff-email">
                Email <span aria-hidden="true">*</span>
              </label>
              <input
                id="staff-email"
                name="email"
                type="email"
                className="form-control"
                autoComplete="off"
                required
                value={createForm.email}
                onChange={(e) => setCreateForm((p) => ({ ...p, email: e.target.value }))}
              />
            </div>

            <div className="form-group">
              <label htmlFor="staff-password">
                Password (min 8 chars) <span aria-hidden="true">*</span>
              </label>
              <input
                id="staff-password"
                name="password"
                type="password"
                className="form-control"
                autoComplete="new-password"
                required
                value={createForm.password}
                onChange={(e) => setCreateForm((p) => ({ ...p, password: e.target.value }))}
              />
            </div>

            <div className="form-group">
              <label htmlFor="staff-role">Role</label>
              <select
                id="staff-role"
                name="role"
                className="form-control"
                value={createForm.role}
                onChange={(e) => setCreateForm((p) => ({ ...p, role: e.target.value }))}
              >
                <option value="SALES_STAFF">SALES_STAFF</option>
                <option value="ADMIN">ADMIN</option>
              </select>
            </div>
          </div>

          <button type="submit" className="btn" disabled={creating}>
            {creating ? 'Creating Account...' : 'Create Staff Account'}
          </button>
        </form>
      </section>

      {/* Staff Filter + List */}
      <section className="card">
        <div
          className="filter-bar"
          style={{ marginBottom: '1rem', maxWidth: '480px' }}
        >
          <div className="form-group" style={{ marginBlockEnd: 0 }}>
            <label htmlFor="user-filter-role">Filter Role</label>
            <select
              id="user-filter-role"
              className="form-control"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="">All Roles</option>
              <option value="ADMIN">ADMIN</option>
              <option value="SALES_STAFF">SALES_STAFF</option>
            </select>
          </div>

          <div className="form-group" style={{ marginBlockEnd: 0 }}>
            <label htmlFor="user-filter-status">Filter Status</label>
            <select
              id="user-filter-status"
              className="form-control"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="true">Active Only</option>
              <option value="false">Inactive Only</option>
            </select>
          </div>
        </div>

        {errorMsg && (
          <div role="alert" className="alert alert-error">
            {errorMsg}
          </div>
        )}

        {loading ? (
          <p role="status" className="meta-text">
            Loading staff accounts...
          </p>
        ) : users.length === 0 ? (
          <div role="status" className="alert alert-info" style={{ marginBlockEnd: 0 }}>
            No staff accounts match the selected filter.
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="users-table-caption"
            className="table-wrapper"
          >
            <table className="data-table responsive-users">
              <caption id="users-table-caption">
                Staff Accounts ({users.length})
              </caption>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((staff) => {
                  const isSelf = staff.id === user.id;
                  return (
                    <tr key={staff.id}>
                      <th scope="row">
                        {staff.name} {isSelf ? '(You)' : ''}
                      </th>
                      <td data-label="Email">{staff.email}</td>
                      <td data-label="Role">
                        <select
                          aria-label={`Role for ${staff.name}`}
                          className="form-control"
                          style={{ minBlockSize: '38px', fontSize: '0.875rem' }}
                          disabled={isSelf || updatingId === staff.id}
                          value={staff.role}
                          onChange={(e) => handleChangeRole(staff, e.target.value)}
                        >
                          <option value="SALES_STAFF">SALES_STAFF</option>
                          <option value="ADMIN">ADMIN</option>
                        </select>
                      </td>
                      <td data-label="Status">
                        <span
                          className={`badge ${staff.isActive ? 'badge-ok' : 'badge-error'}`}
                        >
                          {staff.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td data-label="Actions">
                        <button
                          type="button"
                          className={`btn btn-sm ${
                            staff.isActive ? 'btn-danger' : 'btn-secondary'
                          }`}
                          disabled={isSelf || updatingId === staff.id}
                          onClick={() => handleToggleActive(staff)}
                        >
                          {staff.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </DashboardShell>
  );
}
