'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import DashboardShell from './DashboardShell';
import { apiRequest } from '../lib/csrf-client';
import { formatRole } from '../lib/format';

export default function UsersClient({ user }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [feedback, setFeedback] = useState(null);

  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Create staff modal state
  const createDialogRef = useRef(null);
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'SALES_STAFF',
  });
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [modalError, setModalError] = useState('');
  const [creating, setCreating] = useState(false);

  // Deactivation confirm modal state
  const confirmDialogRef = useRef(null);
  const [pendingDeactivate, setPendingDeactivate] = useState(null);

  // Remove staff (soft delete) confirm modal state
  const removeDialogRef = useRef(null);
  const [pendingRemove, setPendingRemove] = useState(null);
  const [removing, setRemoving] = useState(false);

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

  function openCreateModal() {
    setModalError('');
    setShowCreatePassword(false);
    createDialogRef.current?.showModal();
  }

  function closeCreateModal() {
    if (createDialogRef.current?.open) {
      createDialogRef.current.close();
      createDialogRef.current.returnValue = '';
    }
    setModalError('');
  }

  async function handleCreateUser(event) {
    event.preventDefault();
    if (creating) return;
    setModalError('');

    if (createForm.name.trim().length < 2) {
      setModalError('Staff name must be at least 2 characters.');
      return;
    }
    if (!createForm.email.trim()) {
      setModalError('Staff email address is required.');
      return;
    }
    if (createForm.password.length < 8) {
      setModalError('Password must be at least 8 characters long.');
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
        setModalError(
          detail ? `${res.payload.message} (${detail})` : res.payload?.message || 'Failed to create staff user.'
        );
        return;
      }

      const createdName = createForm.name.trim();
      setCreateForm({ name: '', email: '', password: '', role: 'SALES_STAFF' });
      closeCreateModal();
      setFeedback({ type: 'success', text: `Staff account for ${createdName} was created successfully.` });
      await fetchUsers();
    } finally {
      setCreating(false);
    }
  }

  async function applyStatusToggle(staffMember, nextActive) {
    setFeedback(null);
    setUpdatingId(staffMember.id);
    try {
      const res = await apiRequest(`/api/crm/users/${staffMember.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: nextActive }),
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
        text: `${staffMember.name}'s account is now ${nextActive ? 'Active' : 'Inactive'}.`,
      });
      await fetchUsers();
    } finally {
      setUpdatingId(null);
    }
  }

  function handleStatusButtonClick(staffMember) {
    if (staffMember.isActive) {
      setPendingDeactivate(staffMember);
      confirmDialogRef.current?.showModal();
    } else {
      applyStatusToggle(staffMember, true);
    }
  }

  function closeDeactivateModal() {
    if (confirmDialogRef.current?.open) {
      confirmDialogRef.current.close();
      confirmDialogRef.current.returnValue = '';
    }
    setPendingDeactivate(null);
  }

  async function confirmDeactivate() {
    const target = pendingDeactivate;
    closeDeactivateModal();
    if (target) {
      await applyStatusToggle(target, false);
    }
  }

  function openRemoveModal(staffMember) {
    setPendingRemove(staffMember);
    removeDialogRef.current?.showModal();
  }

  function closeRemoveModal() {
    if (removeDialogRef.current?.open) {
      removeDialogRef.current.close();
      removeDialogRef.current.returnValue = '';
    }
    setPendingRemove(null);
  }

  async function confirmRemoveStaff() {
    const target = pendingRemove;
    if (!target || removing) return;
    setRemoving(true);
    setFeedback(null);

    try {
      const res = await apiRequest(`/api/crm/users/${target.id}`, {
        method: 'DELETE',
      });

      closeRemoveModal();

      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: res.payload?.message || 'Failed to remove staff account.',
        });
        return;
      }

      const unassignedCount = res.payload?.data?.unassignedLeadCount ?? 0;
      setFeedback({
        type: 'success',
        text: `${target.name} has been removed. ${
          unassignedCount > 0
            ? `${unassignedCount} assigned lead${unassignedCount === 1 ? ' is' : 's are'} now Unassigned, and all historical records remain preserved.`
            : 'Historical enquiries and status history remain preserved.'
        }`,
      });
      await fetchUsers();
    } finally {
      setRemoving(false);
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
        text: `Updated ${staffMember.name}'s role to ${formatRole(nextRole)}.`,
      });
      await fetchUsers();
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <DashboardShell user={user} title="Staff Management">
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-error'}`}
        >
          {feedback.text}
        </div>
      )}

      {/* Top Action Card + Filters */}
      <section className="card" style={{ marginTop: 0 }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
            marginBottom: '1rem',
          }}
        >
          <div>
            <h2 style={{ marginBottom: '0.2rem' }}>Store Team Accounts</h2>
            <p className="meta-text" style={{ margin: 0 }}>
              Create Admin or Sales Staff logins and manage active CRM access.
            </p>
          </div>
          <button type="button" className="btn" onClick={openCreateModal}>
            + Add Staff Member
          </button>
        </div>

        <div className="filter-bar" style={{ marginBottom: '1rem', maxWidth: '480px' }}>
          <div className="form-group" style={{ marginBlockEnd: 0 }}>
            <label htmlFor="user-filter-role">Filter Role</label>
            <select
              id="user-filter-role"
              className="form-control"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="">All Roles</option>
              <option value="ADMIN">Admin</option>
              <option value="SALES_STAFF">Sales Staff</option>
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
                        {staff.name}{' '}
                        {isSelf && <span className="meta-text">(You)</span>}
                      </th>
                      <td data-label="Email">{staff.email}</td>
                      <td data-label="Role">
                        <select
                          aria-label={`Role for ${staff.name}`}
                          className="form-control"
                          style={{ minBlockSize: '38px', fontSize: '0.875rem' }}
                          disabled={isSelf || updatingId === staff.id || removing}
                          value={staff.role}
                          onChange={(e) => handleChangeRole(staff, e.target.value)}
                        >
                          <option value="SALES_STAFF">Sales Staff</option>
                          <option value="ADMIN">Admin</option>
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
                        <div className="filter-actions">
                          <button
                            type="button"
                            className={`btn btn-sm ${
                              staff.isActive ? 'btn-danger' : 'btn-secondary'
                            }`}
                            disabled={isSelf || updatingId === staff.id || removing}
                            onClick={() => handleStatusButtonClick(staff)}
                          >
                            {staff.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger"
                            aria-label={`Remove ${staff.name}`}
                            disabled={isSelf || updatingId === staff.id || removing}
                            onClick={() => openRemoveModal(staff)}
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Create Staff Native Accessible Modal */}
      <dialog
        ref={createDialogRef}
        className="crm-dialog"
        aria-labelledby="create-staff-title"
        closedby="any"
        onClose={() => {
          if (createDialogRef.current) createDialogRef.current.returnValue = '';
          setModalError('');
        }}
      >
        <div className="crm-dialog-header">
          <h1 id="create-staff-title">Add Staff Member</h1>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-label="Close Add Staff Member dialog"
            onClick={closeCreateModal}
          >
            Close
          </button>
        </div>

        <div className="crm-dialog-body">
          {modalError && (
            <div role="alert" className="alert alert-error">
              {modalError}
            </div>
          )}

          <form onSubmit={handleCreateUser} noValidate>
            <div className="form-group">
              <label htmlFor="staff-name">
                Full Name <span aria-hidden="true">*</span>
              </label>
              <input
                id="staff-name"
                name="name"
                type="text"
                placeholder="e.g., Vikram Desai"
                className="form-control"
                autoFocus
                required
                value={createForm.name}
                onChange={(e) => setCreateForm((p) => ({ ...p, name: e.target.value }))}
              />
            </div>

            <div className="form-group">
              <label htmlFor="staff-email">
                Email Address <span aria-hidden="true">*</span>
              </label>
              <input
                id="staff-email"
                name="email"
                type="email"
                placeholder="e.g., vikram.sales@freshmart.local"
                className="form-control"
                autoComplete="off"
                required
                value={createForm.email}
                onChange={(e) => setCreateForm((p) => ({ ...p, email: e.target.value }))}
              />
            </div>

            <div className="form-group">
              <label htmlFor="staff-password">
                Initial Password (min 8 characters) <span aria-hidden="true">*</span>
              </label>
              <div className="password-row">
                <input
                  id="staff-password"
                  name="password"
                  type={showCreatePassword ? 'text' : 'password'}
                  placeholder="Enter a strong password"
                  className="form-control"
                  autoComplete="new-password"
                  required
                  value={createForm.password}
                  onChange={(e) => setCreateForm((p) => ({ ...p, password: e.target.value }))}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ minBlockSize: '44px', flexShrink: 0 }}
                  aria-pressed={showCreatePassword}
                  aria-label={showCreatePassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowCreatePassword((prev) => !prev)}
                >
                  {showCreatePassword ? 'Hide' : 'Show'}
                </button>
              </div>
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
                <option value="SALES_STAFF">Sales Staff</option>
                <option value="ADMIN">Admin</option>
              </select>
            </div>

            <div className="crm-dialog-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={closeCreateModal}
                disabled={creating}
              >
                Cancel
              </button>
              <button type="submit" className="btn" disabled={creating}>
                {creating ? 'Creating Account...' : 'Create Staff Account'}
              </button>
            </div>
          </form>
        </div>
      </dialog>

      {/* Deactivation Confirmation Native Accessible Modal */}
      <dialog
        ref={confirmDialogRef}
        className="crm-dialog"
        aria-labelledby="confirm-deactivate-title"
        closedby="closerequest"
        onClose={() => {
          if (confirmDialogRef.current) confirmDialogRef.current.returnValue = '';
          setPendingDeactivate(null);
        }}
      >
        <div className="crm-dialog-header">
          <h1 id="confirm-deactivate-title">Confirm Account Deactivation</h1>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-label="Close confirmation dialog"
            onClick={closeDeactivateModal}
          >
            Close
          </button>
        </div>

        <div className="crm-dialog-body">
          <p style={{ marginTop: 0 }}>
            Are you sure you want to deactivate{' '}
            <strong>{pendingDeactivate?.name}</strong>?
          </p>
          <p className="meta-text" style={{ marginBottom: 0 }}>
            They will immediately lose CRM login access. Existing assigned leads will remain
            attributed to them until reassigned by an Admin.
          </p>

          <div className="crm-dialog-footer">
            <button
              type="button"
              className="btn btn-secondary"
              autoFocus
              onClick={closeDeactivateModal}
            >
              Cancel
            </button>
            <button type="button" className="btn btn-danger" onClick={confirmDeactivate}>
              Confirm Deactivate
            </button>
          </div>
        </div>
      </dialog>

      {/* Remove Staff (Soft Delete) Confirmation Native Accessible Modal */}
      <dialog
        ref={removeDialogRef}
        className="crm-dialog"
        aria-labelledby="confirm-remove-title"
        closedby="closerequest"
        onClose={() => {
          if (removeDialogRef.current) removeDialogRef.current.returnValue = '';
          setPendingRemove(null);
        }}
      >
        <div className="crm-dialog-header">
          <h1 id="confirm-remove-title">Confirm Staff Removal</h1>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-label="Close Remove Staff confirmation dialog"
            onClick={closeRemoveModal}
          >
            Close
          </button>
        </div>

        <div className="crm-dialog-body">
          <p style={{ marginTop: 0 }}>
            Are you sure you want to remove <strong>{pendingRemove?.name}</strong>?
          </p>

          <div className="alert alert-info" style={{ marginBottom: '0.85rem' }}>
            Currently assigned leads:{' '}
            <strong>{pendingRemove?._count?.assignedLeads ?? 0}</strong>
          </div>

          <ul style={{ margin: '0 0 0.75rem', paddingLeft: '1.25rem', fontSize: '0.92rem' }}>
            <li>
              Their CRM login access will be permanently revoked through the normal interface, and
              any active session will end immediately.
            </li>
            <li>
              All currently assigned customer leads will automatically become{' '}
              <strong>Unassigned</strong> so an Admin can reassign them.
            </li>
            <li>
              All previous customer enquiries and status history records created by this staff
              member will be safely preserved.
            </li>
          </ul>

          <div className="crm-dialog-footer">
            <button
              type="button"
              className="btn btn-secondary"
              autoFocus
              onClick={closeRemoveModal}
              disabled={removing}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={confirmRemoveStaff}
              disabled={removing}
            >
              {removing ? 'Removing Staff...' : 'Remove Staff'}
            </button>
          </div>
        </div>
      </dialog>
    </DashboardShell>
  );
}
