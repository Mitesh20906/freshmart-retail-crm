'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import DashboardShell from './DashboardShell';
import StageBadge from './StageBadge';
import { apiRequest } from '../lib/csrf-client';

const PIPELINE_STAGES = ['NEW', 'CONTACTED', 'INTERESTED', 'NEGOTIATION', 'WON', 'LOST'];

export default function LeadDetailClient({ user, leadId }) {
  const isAdmin = user.role === 'ADMIN';

  const [lead, setLead] = useState(null);
  const [history, setHistory] = useState([]);
  const [salesStaff, setSalesStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [feedback, setFeedback] = useState(null);

  // Edit contact form state
  const [editForm, setEditForm] = useState({ fullName: '', phone: '', email: '' });
  const [savingEdit, setSavingEdit] = useState(false);

  // Assign form state
  const [assigneeId, setAssigneeId] = useState('');
  const [savingAssign, setSavingAssign] = useState(false);

  // Stage update form state
  const [nextStage, setNextStage] = useState('NEW');
  const [stageNote, setStageNote] = useState('');
  const [savingStage, setSavingStage] = useState(false);

  const loadLeadData = useCallback(async () => {
    setLoading(true);
    setLoadError('');

    try {
      const requests = [
        apiRequest(`/api/crm/leads/${leadId}`),
        apiRequest(`/api/crm/leads/${leadId}/history`),
      ];
      if (isAdmin) {
        requests.push(apiRequest('/api/crm/users?role=SALES_STAFF&isActive=true'));
      }

      const [leadRes, historyRes, staffRes] = await Promise.all(requests);

      if (!leadRes.ok) {
        setLoadError(leadRes.payload?.message || 'Unable to load lead details.');
        return;
      }

      const loadedLead = leadRes.payload?.data?.lead;
      setLead(loadedLead);
      setEditForm({
        fullName: loadedLead.fullName || '',
        phone: loadedLead.phone || '',
        email: loadedLead.email || '',
      });
      setAssigneeId(loadedLead.assignedToId ? String(loadedLead.assignedToId) : '');
      setNextStage(loadedLead.currentStage || 'NEW');

      if (historyRes.ok) {
        setHistory(historyRes.payload?.data?.history || []);
      }

      if (staffRes && staffRes.ok) {
        setSalesStaff(staffRes.payload?.data?.users || []);
      }
    } catch {
      setLoadError('Network error while loading lead details.');
    } finally {
      setLoading(false);
    }
  }, [leadId, isAdmin]);

  useEffect(() => {
    loadLeadData();
  }, [loadLeadData]);

  async function handleUpdateDetails(event) {
    event.preventDefault();
    setFeedback(null);

    if (editForm.fullName.trim().length < 2) {
      setFeedback({ type: 'error', text: 'Full name must be at least 2 characters.' });
      return;
    }

    setSavingEdit(true);
    try {
      const res = await apiRequest(`/api/crm/leads/${leadId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: editForm.fullName.trim(),
          phone: editForm.phone.trim() || null,
          email: editForm.email.trim() || null,
        }),
      });

      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: res.payload?.message || 'Failed to update lead details.',
        });
        return;
      }

      setFeedback({ type: 'success', text: 'Customer details updated.' });
      await loadLeadData();
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleAssignSubmit(event) {
    event.preventDefault();
    if (!isAdmin) return;
    setFeedback(null);
    setSavingAssign(true);

    try {
      const res = await apiRequest(`/api/crm/leads/${leadId}/assign`, {
        method: 'PATCH',
        body: JSON.stringify({
          assignedToId: assigneeId ? Number(assigneeId) : null,
        }),
      });

      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: res.payload?.message || 'Failed to assign lead.',
        });
        return;
      }

      setFeedback({ type: 'success', text: 'Lead assignment updated.' });
      await loadLeadData();
    } finally {
      setSavingAssign(false);
    }
  }

  async function handleStageSubmit(event) {
    event.preventDefault();
    setFeedback(null);

    if (nextStage === lead?.currentStage) {
      setFeedback({
        type: 'error',
        text: `Lead is already in the "${nextStage}" stage. Select a different stage.`,
      });
      return;
    }

    setSavingStage(true);
    try {
      const res = await apiRequest(`/api/crm/leads/${leadId}/stage`, {
        method: 'PATCH',
        body: JSON.stringify({
          stage: nextStage,
          note: stageNote.trim() || null,
        }),
      });

      if (!res.ok) {
        setFeedback({
          type: 'error',
          text: res.payload?.message || 'Failed to update pipeline stage.',
        });
        return;
      }

      setStageNote('');
      setFeedback({ type: 'success', text: `Pipeline stage updated to ${nextStage}.` });
      await loadLeadData();
    } finally {
      setSavingStage(false);
    }
  }

  return (
    <DashboardShell user={user} title={`Lead #${leadId}`}>
      <div style={{ marginBottom: '1rem' }}>
        <Link href="/dashboard" className="btn btn-secondary btn-sm">
          &larr; Back to Leads
        </Link>
      </div>

      {loading ? (
        <p role="status" className="meta-text">
          Loading lead details...
        </p>
      ) : loadError ? (
        <div role="alert" className="alert alert-error">
          {loadError}
        </div>
      ) : (
        <>
          {feedback && (
            <div
              role={feedback.type === 'error' ? 'alert' : 'status'}
              aria-live="polite"
              className={`alert ${
                feedback.type === 'success' ? 'alert-success' : 'alert-error'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Lead Overview Card */}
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
                <h2 style={{ marginBottom: '0.25rem' }}>{lead.fullName}</h2>
                <p className="meta-text" style={{ margin: 0 }}>
                  Source: <strong>{lead.primarySource}</strong> &middot; Assigned To:{' '}
                  <strong>{lead.assignedTo?.name || 'Unassigned'}</strong>
                </p>
              </div>
              <StageBadge stage={lead.currentStage} />
            </div>
          </section>

          <div className="detail-grid" style={{ marginTop: '1.25rem' }}>
            {/* Update Stage Card */}
            <section className="card" style={{ marginTop: 0 }}>
              <h2>Update Sales Stage</h2>
              <form onSubmit={handleStageSubmit}>
                <div className="form-group">
                  <label htmlFor="stage-select">New Pipeline Stage</label>
                  <select
                    id="stage-select"
                    name="stage"
                    className="form-control"
                    value={nextStage}
                    onChange={(e) => setNextStage(e.target.value)}
                  >
                    {PIPELINE_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="stage-note">Stage Change Note (Optional)</label>
                  <textarea
                    id="stage-note"
                    name="note"
                    className="form-control"
                    value={stageNote}
                    onChange={(e) => setStageNote(e.target.value)}
                  />
                </div>

                <button type="submit" className="btn" disabled={savingStage}>
                  {savingStage ? 'Updating Stage...' : 'Update Pipeline Stage'}
                </button>
              </form>

              {isAdmin && (
                <form
                  onSubmit={handleAssignSubmit}
                  style={{
                    marginTop: '1.5rem',
                    paddingTop: '1rem',
                    borderTop: '1px solid var(--border-soft)',
                  }}
                >
                  <h3>Assign Sales Staff</h3>
                  <div className="form-group">
                    <label htmlFor="detail-assignee">Assigned Staff Member</label>
                    <select
                      id="detail-assignee"
                      name="assignedToId"
                      className="form-control"
                      value={assigneeId}
                      onChange={(e) => setAssigneeId(e.target.value)}
                    >
                      <option value="">Unassigned</option>
                      {salesStaff.map((staff) => (
                        <option key={staff.id} value={staff.id}>
                          {staff.name} ({staff.email})
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="btn btn-secondary"
                    disabled={savingAssign}
                  >
                    {savingAssign ? 'Saving Assignment...' : 'Save Assignment'}
                  </button>
                </form>
              )}
            </section>

            {/* Edit Customer Details Card */}
            <section className="card" style={{ marginTop: 0 }}>
              <h2>Customer Details</h2>
              <form onSubmit={handleUpdateDetails}>
                <div className="form-group">
                  <label htmlFor="edit-fullName">Full Name</label>
                  <input
                    id="edit-fullName"
                    name="fullName"
                    type="text"
                    className="form-control"
                    required
                    value={editForm.fullName}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, fullName: e.target.value }))
                    }
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="edit-phone">Phone Number</label>
                  <input
                    id="edit-phone"
                    name="phone"
                    type="tel"
                    className="form-control"
                    value={editForm.phone}
                    onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="edit-email">Email Address</label>
                  <input
                    id="edit-email"
                    name="email"
                    type="email"
                    className="form-control"
                    value={editForm.email}
                    onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))}
                  />
                </div>

                <button type="submit" className="btn btn-secondary" disabled={savingEdit}>
                  {savingEdit ? 'Saving...' : 'Update Customer Details'}
                </button>
              </form>
            </section>
          </div>

          <div className="detail-grid" style={{ marginTop: '1.25rem' }}>
            {/* Customer Enquiries */}
            <section className="card" style={{ marginTop: 0 }}>
              <h2>Customer Enquiries ({lead.enquiries?.length || 0})</h2>
              {!lead.enquiries || lead.enquiries.length === 0 ? (
                <p className="meta-text">No enquiries recorded.</p>
              ) : (
                <ul className="timeline-list">
                  {lead.enquiries.map((enq) => (
                    <li key={enq.id} className="timeline-item">
                      <div>
                        <strong>{enq.source}</strong>{' '}
                        <span className="meta-text">
                          &middot; {new Date(enq.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p style={{ margin: '0.35rem 0 0' }}>{enq.message}</p>
                      <div className="meta-text" style={{ marginTop: '0.25rem' }}>
                        Logged by: {enq.submittedBy?.name || 'Public Website'}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Pipeline Stage History Timeline */}
            <section className="card" style={{ marginTop: 0 }}>
              <h2>Pipeline Stage History ({history.length})</h2>
              {history.length === 0 ? (
                <p className="meta-text">No stage history entries recorded.</p>
              ) : (
                <ol className="timeline-list">
                  {history.map((item) => (
                    <li key={item.id} className="timeline-item">
                      <div>
                        <strong>
                          {item.fromStage ? `${item.fromStage} → ${item.toStage}` : item.toStage}
                        </strong>
                      </div>
                      {item.note && <p style={{ margin: '0.25rem 0' }}>{item.note}</p>}
                      <div className="meta-text">
                        By: {item.changedBy?.name || 'Public Website'} &middot;{' '}
                        {new Date(item.changedAt).toLocaleString()}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        </>
      )}
    </DashboardShell>
  );
}
