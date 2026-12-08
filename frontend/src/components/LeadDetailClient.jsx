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
  formatActorLabel,
} from '../lib/format';

export default function LeadDetailClient({ user, leadId }) {
  const isAdmin = user.role === 'ADMIN';

  const [lead, setLead] = useState(null);
  const [history, setHistory] = useState([]);
  const [allSalesStaff, setAllSalesStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [notificationRefreshKey, setNotificationRefreshKey] = useState(0);

  // Status history collapsible state (collapsed by default)
  const [historyOpen, setHistoryOpen] = useState(false);

  // Edit Customer modal state
  const editDialogRef = useRef(null);
  const [editForm, setEditForm] = useState({ fullName: '', phone: '', email: '' });
  const [editError, setEditError] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Add Follow-up modal state
  const followUpDialogRef = useRef(null);
  const [enquirySource, setEnquirySource] = useState('PHONE');
  const [enquiryMessage, setEnquiryMessage] = useState('');
  const [followUpError, setFollowUpError] = useState('');
  const [savingEnquiry, setSavingEnquiry] = useState(false);

  // Update Status modal state
  const statusDialogRef = useRef(null);
  const [nextStage, setNextStage] = useState('NEW');
  const [stageNote, setStageNote] = useState('');
  const [statusError, setStatusError] = useState('');
  const [savingStage, setSavingStage] = useState(false);

  // Reassign Staff modal state (Admin only)
  const assignDialogRef = useRef(null);
  const [assigneeId, setAssigneeId] = useState('');
  const [assignError, setAssignError] = useState('');
  const [savingAssign, setSavingAssign] = useState(false);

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

      try {
        const readRes = await apiRequest(`/api/crm/notifications/lead/${leadId}/read`, {
          method: 'PATCH',
        });
        if (readRes.ok) {
          setNotificationRefreshKey((k) => k + 1);
        }
      } catch {
        // Non-blocking: failing to mark notifications read must not break Lead Details view.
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

  function openEditModal() {
    if (!lead) return;
    setEditForm({
      fullName: lead.fullName || '',
      phone: lead.phone || '',
      email: lead.email || '',
    });
    setEditError('');
    editDialogRef.current?.showModal();
  }

  function closeEditModal() {
    if (editDialogRef.current?.open) {
      editDialogRef.current.close();
      editDialogRef.current.returnValue = '';
    }
    setEditError('');
  }

  async function handleUpdateDetails(event) {
    event.preventDefault();
    if (savingEdit) return;
    setEditError('');
    setFeedback(null);

    if (editForm.fullName.trim().length < 2) {
      setEditError('Customer full name must be at least 2 characters.');
      return;
    }
    if (!editForm.phone.trim() && !editForm.email.trim()) {
      setEditError('At least one contact method (phone or email) is required.');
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
        setEditError(
          detail ? `${res.payload.message} (${detail})` : res.payload?.message || 'Failed to update customer details.'
        );
        return;
      }

      closeEditModal();
      setFeedback({ type: 'success', text: 'Customer details updated successfully.' });
      await loadLeadData();
    } finally {
      setSavingEdit(false);
    }
  }

  function openFollowUpModal() {
    setEnquirySource('PHONE');
    setEnquiryMessage('');
    setFollowUpError('');
    followUpDialogRef.current?.showModal();
  }

  function closeFollowUpModal() {
    if (followUpDialogRef.current?.open) {
      followUpDialogRef.current.close();
      followUpDialogRef.current.returnValue = '';
    }
    setFollowUpError('');
  }

  async function handleAddEnquiry(event) {
    event.preventDefault();
    if (savingEnquiry) return;
    setFollowUpError('');
    setFeedback(null);

    const trimmedMsg = enquiryMessage.trim();
    if (trimmedMsg.length < 3) {
      setFollowUpError('Follow-up message must be at least 3 characters.');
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
        setFollowUpError(
          detail ? `${res.payload.message} (${detail})` : res.payload?.message || 'Failed to record follow-up.'
        );
        return;
      }

      setEnquiryMessage('');
      closeFollowUpModal();
      setFeedback({ type: 'success', text: 'New customer follow-up enquiry added.' });
      await loadLeadData();
    } finally {
      setSavingEnquiry(false);
    }
  }

  function openStatusModal() {
    if (!lead) return;
    setNextStage(lead.currentStage || 'NEW');
    setStageNote('');
    setStatusError('');
    statusDialogRef.current?.showModal();
  }

  function closeStatusModal() {
    if (statusDialogRef.current?.open) {
      statusDialogRef.current.close();
      statusDialogRef.current.returnValue = '';
    }
    setStatusError('');
  }

  async function handleStageSubmit(event) {
    event.preventDefault();
    if (savingStage) return;
    setStatusError('');
    setFeedback(null);

    if (nextStage === lead?.currentStage) {
      setStatusError(
        `Customer status is already "${formatStage(nextStage)}". Select a different status.`
      );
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
        setStatusError(res.payload?.message || 'Failed to update customer status.');
        return;
      }

      setStageNote('');
      closeStatusModal();
      setFeedback({
        type: 'success',
        text: `Customer status updated to ${formatStage(nextStage)}.`,
      });
      await loadLeadData();
    } finally {
      setSavingStage(false);
    }
  }

  function openAssignModal() {
    if (!lead) return;
    setAssigneeId(lead.assignedToId ? String(lead.assignedToId) : '');
    setAssignError('');
    assignDialogRef.current?.showModal();
  }

  function closeAssignModal() {
    if (assignDialogRef.current?.open) {
      assignDialogRef.current.close();
      assignDialogRef.current.returnValue = '';
    }
    setAssignError('');
  }

  async function handleAssignSubmit(event) {
    event.preventDefault();
    if (!isAdmin || savingAssign) return;
    setAssignError('');
    setFeedback(null);

    if (assigneeId && !activeSalesStaff.some((s) => String(s.id) === String(assigneeId))) {
      setAssignError('Select an active Sales Staff member or choose Unassigned.');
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
        setAssignError(res.payload?.message || 'Failed to update assignment.');
        return;
      }

      closeAssignModal();
      setFeedback({ type: 'success', text: 'Lead assignment updated.' });
      await loadLeadData();
    } finally {
      setSavingAssign(false);
    }
  }

  const hasInactiveAssignee =
    lead?.assignedTo &&
    (!lead.assignedTo.isActive ||
      !activeSalesStaff.some((s) => s.id === lead.assignedTo.id));

  const latestEnquiriesFirst = lead?.enquiries ? [...lead.enquiries].reverse() : [];

  return (
    <DashboardShell
      user={user}
      title={`Lead #${leadId}`}
      notificationRefreshKey={notificationRefreshKey}
    >
      <div className="lead-action-bar">
        <Link href="/dashboard" className="btn btn-secondary btn-sm">
          &larr; Back to Leads
        </Link>

        {lead && !loading && !loadError && (
          <div className="lead-action-group">
            <button type="button" className="btn btn-secondary btn-sm" onClick={openEditModal}>
              Edit Customer
            </button>
            <button type="button" className="btn btn-sm" onClick={openFollowUpModal}>
              Add Follow-up
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={openStatusModal}>
              Update Status
            </button>
            {isAdmin && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={openAssignModal}>
                Reassign Staff
              </button>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <p role="status" className="meta-text">
          Loading customer details...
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

          {/* Compact Read-Only Customer Overview */}
          <section className="card" style={{ marginTop: 0 }} aria-labelledby="customer-overview-heading">
            <div className="section-header-row" style={{ marginBottom: '1rem' }}>
              <h2 id="customer-overview-heading" style={{ margin: 0 }}>
                Customer Overview
              </h2>
              <StageBadge stage={lead.currentStage} />
            </div>

            <dl className="lead-meta-grid">
              <div className="lead-meta-item">
                <dt>Customer Name</dt>
                <dd>{lead.fullName}</dd>
              </div>
              <div className="lead-meta-item">
                <dt>Phone Number</dt>
                <dd>{lead.phone || '—'}</dd>
              </div>
              <div className="lead-meta-item">
                <dt>Email Address</dt>
                <dd>{lead.email || '—'}</dd>
              </div>
              <div className="lead-meta-item">
                <dt>Lead Source</dt>
                <dd>{formatSource(lead.primarySource)}</dd>
              </div>
              <div className="lead-meta-item">
                <dt>Current Sales Status</dt>
                <dd>
                  <StageBadge stage={lead.currentStage} />
                </dd>
              </div>
              <div className="lead-meta-item">
                <dt>Assigned Staff Member</dt>
                <dd>
                  {formatAssigneeLabel(lead.assignedTo)}
                  {lead.assignedTo?.isActive === false && (
                    <span className="badge badge-error" style={{ marginLeft: '0.4rem' }}>
                      Inactive Account
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </section>

          {/* Customer Enquiries (Latest First) */}
          <section className="card" aria-labelledby="customer-enquiries-heading">
            <div className="section-header-row" style={{ marginBottom: '0.9rem' }}>
              <h2 id="customer-enquiries-heading" style={{ margin: 0 }}>
                Customer Enquiries ({lead.enquiries?.length || 0})
              </h2>
              <button type="button" className="btn btn-sm" onClick={openFollowUpModal}>
                Add Follow-up
              </button>
            </div>

            {latestEnquiriesFirst.length === 0 ? (
              <p className="meta-text" style={{ margin: 0 }}>
                No enquiries recorded for this customer yet.
              </p>
            ) : (
              <ul className="timeline-list" style={{ borderLeft: 'none', paddingLeft: 0 }}>
                {latestEnquiriesFirst.map((enq) => (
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
                    <div className="meta-text" style={{ marginBottom: '0.35rem', fontSize: '0.84rem' }}>
                      Recorded by:{' '}
                      {formatActorLabel(enq.submittedBy, 'Public Customer Enquiry')}
                    </div>
                    <p style={{ margin: 0 }}>{enq.message}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Expandable / Collapsible Status History (Collapsed by Default) */}
          <section className="card" aria-labelledby="status-history-heading">
            <div className="section-header-row">
              <div>
                <h2 id="status-history-heading" style={{ margin: 0 }}>
                  Status History ({history.length})
                </h2>
                <p className="meta-text" style={{ margin: '0.2rem 0 0' }}>
                  Chronological record of every status change for this customer.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-expanded={historyOpen}
                aria-controls="status-history-panel"
                onClick={() => setHistoryOpen((prev) => !prev)}
              >
                {historyOpen ? 'Hide Status History' : `Show Status History (${history.length})`}
              </button>
            </div>

            {historyOpen && (
              <div id="status-history-panel" style={{ marginTop: '1rem' }}>
                {history.length === 0 ? (
                  <p className="meta-text" style={{ margin: 0 }}>
                    No status changes recorded.
                  </p>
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
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.35rem',
                              flexWrap: 'wrap',
                            }}
                          >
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
                          {formatActorLabel(item.changedBy, 'Public Customer Enquiry')}
                        </div>
                        {item.note && <p style={{ margin: '0.35rem 0 0' }}>{item.note}</p>}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}
          </section>

          {/* Edit Customer Native Modal */}
          <dialog
            ref={editDialogRef}
            className="crm-dialog"
            aria-labelledby="edit-customer-title"
            closedby="any"
            onClose={() => {
              if (editDialogRef.current) editDialogRef.current.returnValue = '';
              setEditError('');
            }}
          >
            <div className="crm-dialog-header">
              <h1 id="edit-customer-title">Edit Customer</h1>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-label="Close Edit Customer dialog"
                onClick={closeEditModal}
              >
                Close
              </button>
            </div>
            <div className="crm-dialog-body">
              {editError && (
                <div role="alert" className="alert alert-error">
                  {editError}
                </div>
              )}
              <form onSubmit={handleUpdateDetails} noValidate>
                <div className="form-group">
                  <label htmlFor="edit-fullName">
                    Customer Name <span aria-hidden="true">*</span>
                  </label>
                  <input
                    id="edit-fullName"
                    name="fullName"
                    type="text"
                    className="form-control"
                    autoFocus
                    required
                    value={editForm.fullName}
                    onChange={(e) => setEditForm((p) => ({ ...p, fullName: e.target.value }))}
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
                <div className="crm-dialog-footer">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={closeEditModal}
                    disabled={savingEdit}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn" disabled={savingEdit}>
                    {savingEdit ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </div>
          </dialog>

          {/* Add Follow-up Native Modal */}
          <dialog
            ref={followUpDialogRef}
            className="crm-dialog"
            aria-labelledby="add-followup-title"
            closedby="any"
            onClose={() => {
              if (followUpDialogRef.current) followUpDialogRef.current.returnValue = '';
              setFollowUpError('');
            }}
          >
            <div className="crm-dialog-header">
              <h1 id="add-followup-title">Add Follow-up Enquiry</h1>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-label="Close Add Follow-up dialog"
                onClick={closeFollowUpModal}
              >
                Close
              </button>
            </div>
            <div className="crm-dialog-body">
              {followUpError && (
                <div role="alert" className="alert alert-error">
                  {followUpError}
                </div>
              )}
              <form onSubmit={handleAddEnquiry} noValidate>
                <div className="form-group">
                  <label htmlFor="add-enquiry-source">Contact Channel</label>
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
                    Enquiry or Follow-up Notes <span aria-hidden="true">*</span>
                  </label>
                  <textarea
                    id="add-enquiry-message"
                    name="message"
                    placeholder="Record customer request, quote details, or follow-up notes..."
                    className="form-control"
                    autoFocus
                    required
                    value={enquiryMessage}
                    onChange={(e) => setEnquiryMessage(e.target.value)}
                  />
                </div>
                <div className="crm-dialog-footer">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={closeFollowUpModal}
                    disabled={savingEnquiry}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn" disabled={savingEnquiry}>
                    {savingEnquiry ? 'Saving...' : 'Save Follow-up'}
                  </button>
                </div>
              </form>
            </div>
          </dialog>

          {/* Update Status Native Modal */}
          <dialog
            ref={statusDialogRef}
            className="crm-dialog"
            aria-labelledby="update-status-title"
            closedby="any"
            onClose={() => {
              if (statusDialogRef.current) statusDialogRef.current.returnValue = '';
              setStatusError('');
            }}
          >
            <div className="crm-dialog-header">
              <h1 id="update-status-title">Update Sales Status</h1>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-label="Close Update Status dialog"
                onClick={closeStatusModal}
              >
                Close
              </button>
            </div>
            <div className="crm-dialog-body">
              {statusError && (
                <div role="alert" className="alert alert-error">
                  {statusError}
                </div>
              )}
              <form onSubmit={handleStageSubmit} noValidate>
                <div className="form-group">
                  <label htmlFor="stage-select">New Sales Status</label>
                  <select
                    id="stage-select"
                    name="stage"
                    className="form-control"
                    autoFocus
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
                  <label htmlFor="stage-note">Note (Optional)</label>
                  <textarea
                    id="stage-note"
                    name="note"
                    placeholder="Record outcome or next follow-up step..."
                    className="form-control"
                    value={stageNote}
                    onChange={(e) => setStageNote(e.target.value)}
                  />
                </div>
                <div className="crm-dialog-footer">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={closeStatusModal}
                    disabled={savingStage}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn" disabled={savingStage}>
                    {savingStage ? 'Updating...' : 'Save Status'}
                  </button>
                </div>
              </form>
            </div>
          </dialog>

          {/* Reassign Staff Native Modal (Admin Only) */}
          {isAdmin && (
            <dialog
              ref={assignDialogRef}
              className="crm-dialog"
              aria-labelledby="reassign-staff-title"
              closedby="any"
              onClose={() => {
                if (assignDialogRef.current) assignDialogRef.current.returnValue = '';
                setAssignError('');
              }}
            >
              <div className="crm-dialog-header">
                <h1 id="reassign-staff-title">Reassign Staff Member</h1>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  aria-label="Close Reassign Staff dialog"
                  onClick={closeAssignModal}
                >
                  Close
                </button>
              </div>
              <div className="crm-dialog-body">
                {assignError && (
                  <div role="alert" className="alert alert-error">
                    {assignError}
                  </div>
                )}
                <form onSubmit={handleAssignSubmit} noValidate>
                  <div className="form-group">
                    <label htmlFor="detail-assignee">Assigned Staff Member</label>
                    <select
                      id="detail-assignee"
                      name="assignedToId"
                      className="form-control"
                      autoFocus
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
                  <div className="crm-dialog-footer">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={closeAssignModal}
                      disabled={savingAssign}
                    >
                      Cancel
                    </button>
                    <button type="submit" className="btn" disabled={savingAssign}>
                      {savingAssign ? 'Saving...' : 'Save Assignment'}
                    </button>
                  </div>
                </form>
              </div>
            </dialog>
          )}
        </>
      )}
    </DashboardShell>
  );
}
