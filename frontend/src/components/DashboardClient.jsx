'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import DashboardShell from './DashboardShell';
import StageBadge from './StageBadge';
import { apiRequest } from '../lib/csrf-client';
import {
  PIPELINE_STAGES,
  LEAD_SOURCES,
  formatSource,
  formatStage,
  formatAssigneeLabel,
} from '../lib/format';

const STAGE_BORDER_COLORS = {
  NEW: '#0284c7',
  CONTACTED: '#d97706',
  INTERESTED: '#ea580c',
  NEGOTIATION: '#7c3aed',
  WON: '#15803d',
  LOST: '#b91c1c',
};

export default function DashboardClient({ user }) {
  const isAdmin = user.role === 'ADMIN';

  const [leads, setLeads] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [stageStats, setStageStats] = useState({
    total: 0,
    NEW: 0,
    CONTACTED: 0,
    INTERESTED: 0,
    NEGOTIATION: 0,
    WON: 0,
    LOST: 0,
  });
  const [allSalesStaff, setAllSalesStaff] = useState([]);

  const [filters, setFilters] = useState({
    search: '',
    stage: '',
    source: '',
    assignedToId: '',
  });
  const [appliedFilters, setAppliedFilters] = useState({
    search: '',
    stage: '',
    source: '',
    assignedToId: '',
  });
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [actionMsg, setActionMsg] = useState(null);

  const createDialogRef = useRef(null);
  const [creating, setCreating] = useState(false);
  const [modalError, setModalError] = useState('');
  const [createForm, setCreateForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    source: 'PHONE',
    message: '',
    assignedToId: '',
  });

  const [assigningLeadId, setAssigningLeadId] = useState(null);
  const [notificationRefreshKey, setNotificationRefreshKey] = useState(0);

  const removeDialogRef = useRef(null);
  const [removeTarget, setRemoveTarget] = useState(null);
  const [removingLead, setRemovingLead] = useState(false);
  const [removeError, setRemoveError] = useState('');

  const activeSalesStaff = allSalesStaff.filter((s) => s.isActive);

  const fetchStats = useCallback(async () => {
    const [allRes, ...stageResponses] = await Promise.all([
      apiRequest('/api/crm/leads?page=1&limit=1'),
      ...PIPELINE_STAGES.map((stage) =>
        apiRequest(`/api/crm/leads?page=1&limit=1&stage=${encodeURIComponent(stage)}`)
      ),
    ]);

    if (!allRes.ok) return;

    const nextStats = {
      total: allRes.payload?.data?.pagination?.total ?? 0,
      NEW: 0,
      CONTACTED: 0,
      INTERESTED: 0,
      NEGOTIATION: 0,
      WON: 0,
      LOST: 0,
    };

    PIPELINE_STAGES.forEach((stage, idx) => {
      const res = stageResponses[idx];
      if (res.ok) {
        nextStats[stage] = res.payload?.data?.pagination?.total ?? 0;
      }
    });

    setStageStats(nextStats);
  }, []);

  const fetchLeads = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '10',
      });
      if (appliedFilters.search) params.set('search', appliedFilters.search);
      if (appliedFilters.stage) params.set('stage', appliedFilters.stage);
      if (appliedFilters.source) params.set('source', appliedFilters.source);
      if (isAdmin && appliedFilters.assignedToId) {
        params.set('assignedToId', appliedFilters.assignedToId);
      }

      const res = await apiRequest(`/api/crm/leads?${params.toString()}`);
      if (!res.ok) {
        setErrorMsg(res.payload?.message || 'Failed to load leads.');
        return;
      }

      setLeads(res.payload?.data?.leads || []);
      setPagination(
        res.payload?.data?.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 }
      );
    } catch {
      setErrorMsg('Unable to reach CRM server.');
    } finally {
      setLoading(false);
    }
  }, [page, appliedFilters, isAdmin]);

  const fetchStaff = useCallback(async () => {
    if (!isAdmin) return;
    const res = await apiRequest('/api/crm/users?role=SALES_STAFF');
    if (res.ok) {
      setAllSalesStaff(res.payload?.data?.users || []);
    }
  }, [isAdmin]);

  useEffect(() => {
    fetchStats();
    fetchStaff();
  }, [fetchStats, fetchStaff]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  function openCreateLeadModal() {
    setModalError('');
    createDialogRef.current?.showModal();
  }

  function closeCreateLeadModal() {
    if (createDialogRef.current?.open) {
      createDialogRef.current.close();
      createDialogRef.current.returnValue = '';
    }
    setModalError('');
  }

  function handleApplyFilters(event) {
    event.preventDefault();
    setPage(1);
    setAppliedFilters({
      search: filters.search.trim(),
      stage: filters.stage,
      source: filters.source,
      assignedToId: filters.assignedToId,
    });
  }

  function handleResetFilters() {
    const empty = { search: '', stage: '', source: '', assignedToId: '' };
    setFilters(empty);
    setAppliedFilters(empty);
    setPage(1);
  }

  async function handleCreateLead(event) {
    event.preventDefault();
    if (creating) return;
    setModalError('');
    setActionMsg(null);

    if (createForm.fullName.trim().length < 2) {
      setModalError('Customer full name must be at least 2 characters.');
      return;
    }
    if (!createForm.phone.trim() && !createForm.email.trim()) {
      setModalError('Please provide at least a phone number or an email address.');
      return;
    }
    if (createForm.message.trim().length < 3) {
      setModalError('Enquiry message must be at least 3 characters.');
      return;
    }

    const body = {
      fullName: createForm.fullName.trim(),
      phone: createForm.phone.trim() || null,
      email: createForm.email.trim() || null,
      source: createForm.source,
      message: createForm.message.trim(),
    };

    if (isAdmin && createForm.assignedToId) {
      body.assignedToId = Number(createForm.assignedToId);
    }

    setCreating(true);
    try {
      const res = await apiRequest('/api/crm/leads', {
        method: 'POST',
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const detail = res.payload?.errors?.[0]?.message;
        setModalError(
          detail ? `${res.payload.message} (${detail})` : res.payload?.message || 'Failed to save lead.'
        );
        return;
      }

      setCreateForm({
        fullName: '',
        phone: '',
        email: '',
        source: 'PHONE',
        message: '',
        assignedToId: '',
      });
      closeCreateLeadModal();
      setActionMsg({
        type: 'success',
        text: res.payload?.message || 'Lead saved successfully.',
      });
      await Promise.all([fetchLeads(), fetchStats()]);
    } finally {
      setCreating(false);
    }
  }

  async function handleQuickAssign(lead, nextAssignedToId) {
    if (!isAdmin) return;
    if (nextAssignedToId && !activeSalesStaff.some((s) => String(s.id) === String(nextAssignedToId))) {
      setActionMsg({
        type: 'error',
        text: 'Leads can only be reassigned to active Sales Staff or marked Unassigned.',
      });
      return;
    }

    setAssigningLeadId(lead.id);
    setActionMsg(null);

    try {
      const res = await apiRequest(`/api/crm/leads/${lead.id}/assign`, {
        method: 'PATCH',
        body: JSON.stringify({
          assignedToId: nextAssignedToId ? Number(nextAssignedToId) : null,
        }),
      });

      if (!res.ok) {
        setActionMsg({
          type: 'error',
          text: res.payload?.message || 'Unable to update lead assignment.',
        });
        return;
      }

      setActionMsg({ type: 'success', text: `Assignment updated for ${lead.fullName}.` });
      setNotificationRefreshKey((k) => k + 1);
      await fetchLeads();
    } finally {
      setAssigningLeadId(null);
    }
  }

  function openRemoveModal(lead) {
    setRemoveTarget(lead);
    setRemoveError('');
    removeDialogRef.current?.showModal();
  }

  function closeRemoveModal() {
    if (removeDialogRef.current?.open) {
      removeDialogRef.current.close();
      removeDialogRef.current.returnValue = '';
    }
    setRemoveTarget(null);
    setRemoveError('');
  }

  async function handleConfirmRemove() {
    if (!removeTarget || removingLead) return;
    setRemovingLead(true);
    setRemoveError('');
    setActionMsg(null);
    try {
      const res = await apiRequest(`/api/crm/leads/${removeTarget.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setRemoveError(res.payload?.message || 'Unable to remove customer.');
        return;
      }
      const removedName = removeTarget.fullName;
      closeRemoveModal();
      setActionMsg({
        type: 'success',
        text: `Customer "${removedName}" has been removed from the active dashboard. Historical enquiries and stage logs remain preserved.`,
      });
      setNotificationRefreshKey((k) => k + 1);
      await Promise.all([fetchLeads(), fetchStats()]);
    } catch {
      setRemoveError('Network error while removing customer.');
    } finally {
      setRemovingLead(false);
    }
  }

  const addLeadButton = (
    <button type="button" className="btn btn-sm" onClick={openCreateLeadModal}>
      + Add Customer Lead
    </button>
  );

  return (
    <DashboardShell
      user={user}
      title={isAdmin ? 'Admin CRM Dashboard' : 'My Assigned Leads'}
      headerAction={addLeadButton}
      notificationRefreshKey={notificationRefreshKey}
      onNotificationsChanged={fetchLeads}
    >
      {/* Balanced KPI Summary: Total Leads + 6 Sales Stages */}
      <section aria-label="Lead pipeline statistics" className="kpi-layout">
        <div className="kpi-total-card">
          <div className="stat-label">{isAdmin ? 'Total Leads' : 'My Total Leads'}</div>
          <div className="stat-value">{stageStats.total}</div>
        </div>

        <div className="stages-grid">
          {PIPELINE_STAGES.map((stage) => (
            <div
              className="stat-card"
              key={stage}
              style={{ borderTopColor: STAGE_BORDER_COLORS[stage] || 'var(--green-700)' }}
            >
              <div className="stat-label">{formatStage(stage)}</div>
              <div className="stat-value">{stageStats[stage]}</div>
            </div>
          ))}
        </div>
      </section>

      {actionMsg && (
        <div
          role={actionMsg.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`alert ${actionMsg.type === 'success' ? 'alert-success' : 'alert-error'}`}
        >
          {actionMsg.text}
        </div>
      )}

      {/* Compact Search & Filters */}
      <section className="card" aria-label="Filter leads" style={{ marginTop: 0 }}>
        <search>
          <form onSubmit={handleApplyFilters} className="filter-bar">
            <div className="form-group" style={{ marginBlockEnd: 0 }}>
              <label htmlFor="filter-search">Search Leads</label>
              <input
                id="filter-search"
                name="search"
                type="search"
                placeholder="Name, phone, or email..."
                className="form-control"
                value={filters.search}
                onChange={(e) => setFilters((p) => ({ ...p, search: e.target.value }))}
              />
            </div>

            <div className="form-group" style={{ marginBlockEnd: 0 }}>
              <label htmlFor="filter-stage">Pipeline Stage</label>
              <select
                id="filter-stage"
                name="stage"
                className="form-control"
                value={filters.stage}
                onChange={(e) => setFilters((p) => ({ ...p, stage: e.target.value }))}
              >
                <option value="">All Stages</option>
                {PIPELINE_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {formatStage(st)}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group" style={{ marginBlockEnd: 0 }}>
              <label htmlFor="filter-source">Source</label>
              <select
                id="filter-source"
                name="source"
                className="form-control"
                value={filters.source}
                onChange={(e) => setFilters((p) => ({ ...p, source: e.target.value }))}
              >
                <option value="">All Sources</option>
                {LEAD_SOURCES.map((src) => (
                  <option key={src} value={src}>
                    {formatSource(src)}
                  </option>
                ))}
              </select>
            </div>

            {isAdmin && (
              <div className="form-group" style={{ marginBlockEnd: 0 }}>
                <label htmlFor="filter-assignee">Assigned Staff</label>
                <select
                  id="filter-assignee"
                  name="assignedToId"
                  className="form-control"
                  value={filters.assignedToId}
                  onChange={(e) => setFilters((p) => ({ ...p, assignedToId: e.target.value }))}
                >
                  <option value="">All Staff</option>
                  {allSalesStaff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.isActive ? s.name : `${s.name} (Inactive)`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="filter-actions">
              <button type="submit" className="btn">
                Apply Filters
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleResetFilters}>
                Reset
              </button>
            </div>
          </form>
        </search>
      </section>

      {/* Customer Leads Table */}
      <section className="card">
        {errorMsg && (
          <div role="alert" className="alert alert-error">
            {errorMsg}
          </div>
        )}

        {loading ? (
          <p role="status" className="meta-text">
            Loading leads...
          </p>
        ) : leads.length === 0 ? (
          <div role="status" className="alert alert-info" style={{ marginBlockEnd: 0 }}>
            No leads found matching your current filters.
          </div>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="leads-table-caption"
            className="table-wrapper"
          >
            <table className="data-table responsive-leads">
              <caption id="leads-table-caption">
                Customer Leads ({pagination.total} total)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Customer</th>
                  <th scope="col">Contact</th>
                  <th scope="col">Source</th>
                  <th scope="col">Stage</th>
                  {isAdmin && <th scope="col">Assigned To</th>}
                  <th scope="col">Enquiries</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {leads.map((lead) => {
                  const hasInactiveAssignee =
                    lead.assignedTo &&
                    (!lead.assignedTo.isActive ||
                      !activeSalesStaff.some((s) => s.id === lead.assignedTo.id));

                  return (
                    <tr key={lead.id}>
                      <th scope="row">{lead.fullName}</th>
                      <td data-label="Contact">
                        <div>{lead.phone || '—'}</div>
                        <div className="meta-text">{lead.email || '—'}</div>
                      </td>
                      <td data-label="Source">{formatSource(lead.primarySource)}</td>
                      <td data-label="Stage">
                        <StageBadge stage={lead.currentStage} />
                      </td>
                      {isAdmin && (
                        <td data-label="Assigned To">
                          <select
                            aria-label={`Assign ${lead.fullName} to staff`}
                            className="form-control assign-select"
                            disabled={assigningLeadId === lead.id}
                            value={lead.assignedToId ? String(lead.assignedToId) : ''}
                            onChange={(e) => handleQuickAssign(lead, e.target.value)}
                          >
                            <option value="">Unassigned</option>
                            {hasInactiveAssignee && (
                              <option value={String(lead.assignedTo.id)} disabled>
                                {formatAssigneeLabel(lead.assignedTo)}
                              </option>
                            )}
                            {activeSalesStaff.map((staff) => (
                              <option key={staff.id} value={staff.id}>
                                {staff.name}
                              </option>
                            ))}
                          </select>
                        </td>
                      )}
                      <td data-label="Enquiries">
                        <span className="enquiry-count-wrap">
                          <span>{lead._count?.enquiries ?? 0}</span>
                          {lead.unreadEnquiryCount > 0 && (
                            <span
                              className="enquiry-new-badge"
                              title={`${lead.unreadEnquiryCount} unread customer enquiry`}
                            >
                              New
                            </span>
                          )}
                        </span>
                      </td>
                      <td data-label="Actions">
                        <div className="table-actions-row">
                          <Link
                            href={`/dashboard/leads/${lead.id}`}
                            className="btn btn-secondary btn-sm"
                          >
                            View Details
                          </Link>
                          {isAdmin && (
                            <button
                              type="button"
                              className="btn btn-outline-danger btn-sm"
                              onClick={() => openRemoveModal(lead)}
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="pagination-bar">
          <span className="meta-text">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} leads)
          </span>
          <div className="filter-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={page >= pagination.totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {/* Accessible Add Customer Lead Modal */}
      <dialog
        ref={createDialogRef}
        className="crm-dialog"
        aria-labelledby="add-lead-title"
        closedby="any"
        onClose={() => {
          if (createDialogRef.current) createDialogRef.current.returnValue = '';
          setModalError('');
        }}
      >
        <div className="crm-dialog-header">
          <h1 id="add-lead-title">Add Customer Lead</h1>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-label="Close Add Customer Lead dialog"
            onClick={closeCreateLeadModal}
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

          <form onSubmit={handleCreateLead} noValidate>
            <div className="form-group">
              <label htmlFor="create-lead-name">
                Customer Full Name <span aria-hidden="true">*</span>
              </label>
              <input
                id="create-lead-name"
                name="fullName"
                type="text"
                placeholder="e.g., Meera Nair"
                className="form-control"
                autoFocus
                required
                value={createForm.fullName}
                onChange={(e) => setCreateForm((p) => ({ ...p, fullName: e.target.value }))}
              />
            </div>

            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="create-lead-phone">Phone Number</label>
                <input
                  id="create-lead-phone"
                  name="phone"
                  type="tel"
                  placeholder="e.g., 9876543210"
                  className="form-control"
                  value={createForm.phone}
                  onChange={(e) => setCreateForm((p) => ({ ...p, phone: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label htmlFor="create-lead-email">Email Address</label>
                <input
                  id="create-lead-email"
                  name="email"
                  type="email"
                  placeholder="e.g., customer@example.com"
                  className="form-control"
                  value={createForm.email}
                  onChange={(e) => setCreateForm((p) => ({ ...p, email: e.target.value }))}
                />
              </div>
            </div>

            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="create-lead-source">
                  Enquiry Source <span aria-hidden="true">*</span>
                </label>
                <select
                  id="create-lead-source"
                  name="source"
                  className="form-control"
                  value={createForm.source}
                  onChange={(e) => setCreateForm((p) => ({ ...p, source: e.target.value }))}
                >
                  {LEAD_SOURCES.map((src) => (
                    <option key={src} value={src}>
                      {formatSource(src)}
                    </option>
                  ))}
                </select>
              </div>

              {isAdmin && (
                <div className="form-group">
                  <label htmlFor="create-lead-assignee">Assign to Sales Staff</label>
                  <select
                    id="create-lead-assignee"
                    name="assignedToId"
                    className="form-control"
                    value={createForm.assignedToId}
                    onChange={(e) =>
                      setCreateForm((p) => ({ ...p, assignedToId: e.target.value }))
                    }
                  >
                    <option value="">Unassigned</option>
                    {activeSalesStaff.map((staff) => (
                      <option key={staff.id} value={staff.id}>
                        {staff.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="create-lead-message">
                Enquiry Message <span aria-hidden="true">*</span>
              </label>
              <textarea
                id="create-lead-message"
                name="message"
                placeholder="Describe customer items or request details..."
                className="form-control"
                required
                value={createForm.message}
                onChange={(e) => setCreateForm((p) => ({ ...p, message: e.target.value }))}
              />
            </div>

            <div className="crm-dialog-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={closeCreateLeadModal}
                disabled={creating}
              >
                Cancel
              </button>
              <button type="submit" className="btn" disabled={creating}>
                {creating ? 'Saving Lead...' : 'Save Lead'}
              </button>
            </div>
          </form>
        </div>
      </dialog>

      {/* Accessible Confirm Customer Removal Modal */}
      <dialog
        ref={removeDialogRef}
        className="crm-dialog"
        aria-labelledby="remove-lead-title"
        closedby="any"
        onClose={() => {
          if (removeDialogRef.current) removeDialogRef.current.returnValue = '';
          setRemoveTarget(null);
          setRemoveError('');
        }}
      >
        <div className="crm-dialog-header">
          <h1 id="remove-lead-title">Confirm Customer Removal</h1>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            aria-label="Close Confirm Customer Removal dialog"
            onClick={closeRemoveModal}
            disabled={removingLead}
          >
            Close
          </button>
        </div>
        <div className="crm-dialog-body">
          {removeError && (
            <div role="alert" className="alert alert-error">
              {removeError}
            </div>
          )}
          <p style={{ marginTop: 0 }}>
            Remove <strong>{removeTarget?.fullName || 'this customer'}</strong> from the active CRM
            dashboard?
          </p>
          <p className="meta-text" style={{ marginBottom: 0 }}>
            Historical enquiries and sales stage history remain preserved. If this customer submits
            a new enquiry later, their record will automatically restore as New and Unassigned.
          </p>
          <div className="crm-dialog-footer">
            <button
              type="button"
              className="btn btn-secondary"
              autoFocus
              onClick={closeRemoveModal}
              disabled={removingLead}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={handleConfirmRemove}
              disabled={removingLead}
            >
              {removingLead ? 'Removing...' : 'Remove Customer'}
            </button>
          </div>
        </div>
      </dialog>
    </DashboardShell>
  );
}
