'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import DashboardShell from './DashboardShell';
import StageBadge from './StageBadge';
import { apiRequest } from '../lib/csrf-client';

const PIPELINE_STAGES = ['NEW', 'CONTACTED', 'INTERESTED', 'NEGOTIATION', 'WON', 'LOST'];
const LEAD_SOURCES = ['WEBSITE', 'PHONE', 'WHATSAPP', 'STORE_VISIT'];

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
  const [salesStaff, setSalesStaff] = useState([]);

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

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    source: 'PHONE',
    message: '',
    assignedToId: '',
  });

  const [assigningLeadId, setAssigningLeadId] = useState(null);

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
    const res = await apiRequest('/api/crm/users?role=SALES_STAFF&isActive=true');
    if (res.ok) {
      setSalesStaff(res.payload?.data?.users || []);
    }
  }, [isAdmin]);

  useEffect(() => {
    fetchStats();
    fetchStaff();
  }, [fetchStats, fetchStaff]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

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
    setActionMsg(null);

    if (createForm.fullName.trim().length < 2) {
      setActionMsg({ type: 'error', text: 'Customer full name must be at least 2 characters.' });
      return;
    }
    if (!createForm.phone.trim() && !createForm.email.trim()) {
      setActionMsg({
        type: 'error',
        text: 'Please provide at least a phone number or an email address.',
      });
      return;
    }
    if (createForm.message.trim().length < 3) {
      setActionMsg({ type: 'error', text: 'Enquiry message must be at least 3 characters.' });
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
        setActionMsg({
          type: 'error',
          text: detail ? `${res.payload.message} (${detail})` : res.payload?.message || 'Failed to create lead.',
        });
        return;
      }

      setActionMsg({
        type: 'success',
        text: res.payload?.message || 'Lead saved successfully.',
      });
      setCreateForm({
        fullName: '',
        phone: '',
        email: '',
        source: 'PHONE',
        message: '',
        assignedToId: '',
      });
      setShowCreateForm(false);
      await Promise.all([fetchLeads(), fetchStats()]);
    } finally {
      setCreating(false);
    }
  }

  async function handleQuickAssign(leadId, nextAssignedToId) {
    if (!isAdmin) return;
    setAssigningLeadId(leadId);
    setActionMsg(null);

    try {
      const res = await apiRequest(`/api/crm/leads/${leadId}/assign`, {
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

      setActionMsg({ type: 'success', text: 'Lead assignment updated.' });
      await fetchLeads();
    } finally {
      setAssigningLeadId(null);
    }
  }

  return (
    <DashboardShell user={user} title={isAdmin ? 'Admin CRM Dashboard' : 'My Assigned Leads'}>
      {/* Live Pipeline Statistics */}
      <section aria-label="Lead pipeline statistics" className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">{isAdmin ? 'Total Leads' : 'My Total Leads'}</div>
          <div className="stat-value">{stageStats.total}</div>
        </div>
        {PIPELINE_STAGES.map((stage) => (
          <div className="stat-card" key={stage}>
            <div className="stat-label">{stage}</div>
            <div className="stat-value">{stageStats[stage]}</div>
          </div>
        ))}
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

      {/* Action Header + Create Lead Form */}
      <section className="card" style={{ marginTop: 0 }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <div>
            <h2 style={{ marginBottom: '0.2rem' }}>Capture New Lead</h2>
            <p className="meta-text" style={{ margin: 0 }}>
              Record customer enquiries from phone, WhatsApp, store visits, or website.
              Duplicates are automatically matched.
            </p>
          </div>
          <button
            type="button"
            className="btn"
            aria-expanded={showCreateForm}
            aria-controls="create-lead-panel"
            onClick={() => setShowCreateForm((prev) => !prev)}
          >
            {showCreateForm ? 'Hide Form' : '+ Add Customer Lead'}
          </button>
        </div>

        {showCreateForm && (
          <form
            id="create-lead-panel"
            onSubmit={handleCreateLead}
            noValidate
            style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border-soft)' }}
          >
            <div className="filter-bar">
              <div className="form-group">
                <label htmlFor="create-lead-name">
                  Customer Full Name <span aria-hidden="true">*</span>
                </label>
                <input
                  id="create-lead-name"
                  name="fullName"
                  type="text"
                  className="form-control"
                  required
                  value={createForm.fullName}
                  onChange={(e) => setCreateForm((p) => ({ ...p, fullName: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label htmlFor="create-lead-phone">Phone Number</label>
                <input
                  id="create-lead-phone"
                  name="phone"
                  type="tel"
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
                  className="form-control"
                  value={createForm.email}
                  onChange={(e) => setCreateForm((p) => ({ ...p, email: e.target.value }))}
                />
              </div>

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
                      {src}
                    </option>
                  ))}
                </select>
              </div>

              {isAdmin && (
                <div className="form-group">
                  <label htmlFor="create-lead-assignee">Assign to Sales Staff (Optional)</label>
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
                    {salesStaff.map((staff) => (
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
                className="form-control"
                required
                value={createForm.message}
                onChange={(e) => setCreateForm((p) => ({ ...p, message: e.target.value }))}
              />
            </div>

            <button type="submit" className="btn" disabled={creating}>
              {creating ? 'Saving Lead...' : 'Save Lead'}
            </button>
          </form>
        )}
      </section>

      {/* Search & Filters */}
      <section className="card" aria-label="Filter leads">
        <search>
          <form onSubmit={handleApplyFilters} className="filter-bar">
            <div className="form-group" style={{ marginBlockEnd: 0 }}>
              <label htmlFor="filter-search">Search Name / Phone / Email</label>
              <input
                id="filter-search"
                name="search"
                type="search"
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
                    {st}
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
                    {src}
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
                  {salesStaff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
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

      {/* Lead Table */}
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
                  <th scope="col">Assigned To</th>
                  <th scope="col">Enquiries</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {leads.map((lead) => (
                  <tr key={lead.id}>
                    <th scope="row">{lead.fullName}</th>
                    <td data-label="Contact">
                      <div>{lead.phone || '—'}</div>
                      <div className="meta-text">{lead.email || '—'}</div>
                    </td>
                    <td data-label="Source">{lead.primarySource}</td>
                    <td data-label="Stage">
                      <StageBadge stage={lead.currentStage} />
                    </td>
                    <td data-label="Assigned To">
                      {isAdmin ? (
                        <select
                          aria-label={`Assign ${lead.fullName} to staff`}
                          className="form-control"
                          style={{ minBlockSize: '38px', fontSize: '0.875rem' }}
                          disabled={assigningLeadId === lead.id}
                          value={lead.assignedToId ? String(lead.assignedToId) : ''}
                          onChange={(e) => handleQuickAssign(lead.id, e.target.value)}
                        >
                          <option value="">Unassigned</option>
                          {salesStaff.map((staff) => (
                            <option key={staff.id} value={staff.id}>
                              {staff.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        lead.assignedTo?.name || 'Unassigned'
                      )}
                    </td>
                    <td data-label="Enquiries">{lead._count?.enquiries ?? 0}</td>
                    <td data-label="Actions">
                      <Link
                        href={`/dashboard/leads/${lead.id}`}
                        className="btn btn-secondary btn-sm"
                      >
                        View Details
                      </Link>
                    </td>
                  </tr>
                ))}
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
    </DashboardShell>
  );
}
