'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import DashboardShell from './DashboardShell';
import StageBadge from './StageBadge';
import { apiRequest } from '../lib/csrf-client';
import {
  PIPELINE_STAGES,
  LEAD_SOURCES,
  formatRole,
  formatSource,
  formatStage,
  formatAssigneeLabel,
} from '../lib/format';

export default function LeadDetailClient({ user, leadId }) {
  const isAdmin = user.role === 'ADMIN';

  const [lead, setLead] = useState(null);
  const [history, setHistory] = useState([]);
  const [allSalesStaff, setAllSalesStaff] = useState([]);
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

  // Add enquiry / follow-up note state
  const [enquirySource, setEnquirySource] = useState('PHONE');
  const [enquiryMessage, setEnquiryMessage] = useState('');
  const [savingEnquiry, setSavingEnquiry] = useState(false);

  const activeSalesStaff = allSalesStaff.filter((s) => s.isActive);

  const loadLeadData = useCallback(async () => {
    setLoading(true);
    setLoadError('');

    try {
      const requests = [
        apiRequest(`/api/crm/leads/${leadId}`),
        apiRequest(`/api/crm/leads/${leadId}/history`),
      ];
      if (isAdmin) {
        requests.push(apiRequest('/api/crm/users?role=SALES_STAFF'));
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
        setAllSalesStaff(staffRes.payload?.data?.users || []);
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
    if (savingEdit) return;
    setFeedback(null);

    if (editForm.fullName.trim().length < 2) {
      setFeedback({ type: 'error', text: 'Customer full name must be at least 2 characters.' });
      return;
    }
    if (!editForm.phone.trim() && !editForm.email.trim()) {
      setFeedback({ type: 'error', text: 'At least one contact method (phone or email) is required.' });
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
        const detail = res.payload?.errors?.[0]?.message;
        setFeedback({
          type: 'error',
          text: detail ? `${res.payload.message} (${detail})` : res.payload?.message || 'Failed to update customer details.',
        });
        return;
      }

      setFeedback({ type: 'success', text: 'Customer details updated successfully.' });
      await loadLeadData();
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleAssignSubmit(event) {
    event.preventDefault();
    if (!isAdmin || savingAssign) return;
    setFeedback(null);

    if (assigneeId && !activeSalesStaff.some((s) => String(s.id) === String(assigneeId))) {
      setFeedback({
        type: 'error',
        text: 'Select an active Sales Staff member or choose Unassigned.',
      });
      return;
    }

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
          text: res.payload?.message || 'Failed to update assignment.',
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
    if (savingStage) return;
    setFeedback(null);

    if (nextStage === lead?.currentStage) {
      setFeedback({
        type: 'error',
        text: `Lead is already in the "${formatStage(nextStage)}" stage. Select a different stage.`,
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
      setFeedback({
        type: 'success',
        text: `Pipeline stage updated to ${formatStage(nextStage)}.`,
      });
      await loadLeadData();
    } finally {
      setSavingStage(false);
    }
  }

  async function handleAddEnquiry(event) {
    event.preventDefault();
    if (savingEnquiry) return;
    setFeedback(null);

    const trimmedMsg = enquiryMessage.trim();
    if (trimmedMsg.length < 3) {
      setFeedback({
        type: 'error',
        text: 'Enquiry or follow-up message must be at least 3 characters.',
      });
      return;
    }

    setSavingEnquiry(true);
    try {
      const res = await apiRequest(`/api/crm/leads/${leadId}/enquiries`, {
        method: 'POST',
        body: JSON.stringify({
          source: enquirySource,
          message: trimmedMsg,
        }),
      });

      if (!res.ok) {
        const detail = res.payload?.errors?.[0]?.message;
        setFeedback({
          type: 'error',
          text: detail ? `${res.payload.message} (${detail})` : res.payload?.message || 'Failed to record enquiry.',
        });
        return;
      }

      setEnquiryMessage('');
      setFeedback({
        type: 'success',
        text: 'New customer enquiry / follow-up recorded.',
      });
      await loadLeadData();
    } finally {
      setSavingEnquiry(false);
    }
  }

  const hasInactiveAssignee =
    lead?.assignedTo &&
    (!lead.assignedTo.isActive ||
      !activeSalesStaff.some((s) => s.id === lead.assignedTo.id));

  return (
    <DashboardShell user={user} title={`Lead #${leadId}`}>
      <div style={{ marginBottom: '0.85rem' }}>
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
                gap: '0.85rem',
              }}
            >
              <div>
                <h2 style={{ marginBottom: '0.3rem' }}>{lead.fullName}</h2>
                <p className="meta-text" style={{ margin: 0 }}>
                  Source: <strong>{formatSource(lead.primarySource)}</strong> &middot; Assigned To:{' '}
                  <strong>{formatAssigneeLabel(lead.assignedTo)}</strong>{' '}
                  {lead.assignedTo?.isActive === false && (
                    <span className="badge badge-error" style={{ marginLeft: '0.35rem' }}>
                      Inactive Account
                    </span>
                  )}
                </p>
              </div>
              <StageBadge stage={lead.currentStage} />
            </div>
          </section>

          <div className="detail-grid" style={{ marginTop: '1.1rem' }}>
            {/* Update Stage + Assignment Card */}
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
                        {formatStage(st)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="stage-note">Stage Change Note (Optional)</label>
                  <textarea
                    id="stage-note"
                    name="note"
                    placeholder="Record outcome or next follow-up step..."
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
                    marginTop: '1.35rem',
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
                      {hasInactiveAssignee && (
                        <option value={String(lead.assignedTo.id)} disabled>
                          {formatAssigneeLabel(lead.assignedTo)}
                        </option>
                      )}
                      {activeSalesStaff.map((staff) => (
                        <option key={staff.id} value={staff.id}>
                          {staff.name} ({staff.email})
                        </option>
                      ))}
                    </select>
                    {hasInactiveAssignee && (
                      <span className="form-hint">
                        Current assignee is inactive. Choose an active Sales Staff member or
                        Unassigned to reassign.
                      </span>
                    )}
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
              <h2>Customer Information</h2>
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
                    placeholder="e.g., 9876543210"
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
                    placeholder="e.g., customer@example.com"
                    className="form-control"
                    value={editForm.email}
                    onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))}
                  />
                </div>

                <button type="submit" className="btn" disabled={savingEdit}>
                  {savingEdit ? 'Saving Changes...' : 'Save Customer Details'}
                </button>
              </form>
            </section>
          </div>

          <div className="detail-grid" style={{ marginTop: '1.1rem' }}>
            {/* Enquiries List + Add Follow-Up Enquiry Form */}
            <section className="card" style={{ marginTop: 0 }}>
              <h2>Customer Enquiries ({lead.enquiries?.length || 0})</h2>
              {!lead.enquiries || lead.enquiries.length === 0 ? (
                <p className="meta-text">No enquiries recorded for this lead.</p>
              ) : (
                <ul className="timeline-list" style={{ borderLeft: 'none', paddingLeft: 0 }}>
                  {lead.enquiries.map((enq) => (
                    <li key={enq.id} className="enquiry-item">
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: '0.4rem',
                          marginBottom: '0.3rem',
                        }}
                      >
                        <strong>{formatSource(enq.source)}</strong>
                        <span className="meta-text">
                          {new Date(enq.createdAt).toLocaleString()}
                        </span>
                      </div>
                      {enq.submittedBy && (
                        <div className="meta-text" style={{ marginBottom: '0.25rem', fontSize: '0.82rem' }}>
                          Recorded by {enq.submittedBy.name}
                        </div>
                      )}
                      <p style={{ margin: 0 }}>{enq.message}</p>
                    </li>
                  ))}
                </ul>
              )}

              <form
                onSubmit={handleAddEnquiry}
                style={{
                  marginTop: '1.25rem',
                  paddingTop: '1rem',
                  borderTop: '1px solid var(--border-soft)',
                }}
              >
                <h3>Add Enquiry / Follow-Up</h3>
                <div className="form-group">
                  <label htmlFor="add-enquiry-source">Channel / Source</label>
                  <select
                    id="add-enquiry-source"
                    name="source"
                    className="form-control"
                    value={enquirySource}
                    onChange={(e) => setEnquirySource(e.target.value)}
                  >
                    {LEAD_SOURCES.map((src) => (
                      <option key={src} value={src}>
                        {formatSource(src)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label htmlFor="add-enquiry-message">
                    Enquiry or Follow-Up Notes <span aria-hidden="true">*</span>
                  </label>
                  <textarea
                    id="add-enquiry-message"
                    name="message"
                    placeholder="Record new customer request, quote details, or call follow-up..."
                    className="form-control"
                    required
                    value={enquiryMessage}
                    onChange={(e) => setEnquiryMessage(e.target.value)}
                  />
                </div>

                <button type="submit" className="btn" disabled={savingEnquiry}>
                  {savingEnquiry ? 'Recording Enquiry...' : 'Record Enquiry'}
                </button>
              </form>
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
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '0.4rem',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                          {item.fromStage ? (
                            <>
                              <StageBadge stage={item.fromStage} />
                              <span aria-hidden="true">&rarr;</span>
                              <StageBadge stage={item.toStage} />
                            </>
                          ) : (
                            <StageBadge stage={item.toStage} />
                          )}
                        </div>
                        <span className="meta-text">
                          {new Date(item.changedAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="meta-text" style={{ marginTop: '0.35rem' }}>
                        Updated by:{' '}
                        {item.changedBy
                          ? `${item.changedBy.name} (${formatRole(item.changedBy.role)})`
                          : 'Public Customer Enquiry'}
                      </div>
                      {item.note && (
                        <p style={{ margin: '0.35rem 0 0' }}>{item.note}</p>
                      )}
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
