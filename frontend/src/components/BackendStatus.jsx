'use client';

import { useState } from 'react';

export default function BackendStatus({ initialStatus, apiUrl }) {
  const [status, setStatus] = useState(initialStatus);
  const [checking, setChecking] = useState(false);

  async function handleRecheck() {
    setChecking(true);
    try {
      const response = await fetch(`${apiUrl}/api/health`, {
        method: 'GET',
        cache: 'no-store',
      });
      const payload = await response.json();

      if (!response.ok || !payload.success) {
        setStatus({
          connected: false,
          httpStatus: response.status,
          message: payload.message || 'Backend health check failed',
          timestamp: null,
        });
        return;
      }

      setStatus({
        connected: true,
        httpStatus: response.status,
        message: payload.message,
        timestamp: payload.data?.timestamp || null,
      });
    } catch {
      setStatus({
        connected: false,
        httpStatus: null,
        message: `Cannot reach backend at ${apiUrl}`,
        timestamp: null,
      });
    } finally {
      setChecking(false);
    }
  }

  return (
    <section className="card" aria-label="Backend connection status">
      <h2>System Connection Status</h2>
      <p>
        Status:{' '}
        <span className={`badge ${status.connected ? 'badge-ok' : 'badge-error'}`}>
          {status.connected ? 'Connected' : 'Disconnected'}
        </span>
      </p>
      <p className="meta-text">
        <strong>Message:</strong> {status.message}
      </p>
      {status.httpStatus !== null && (
        <p className="meta-text">
          <strong>HTTP Status:</strong> {status.httpStatus}
        </p>
      )}
      {status.timestamp && (
        <p className="meta-text">
          <strong>Last Checked (UTC):</strong> {status.timestamp}
        </p>
      )}
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={handleRecheck}
        disabled={checking}
      >
        {checking ? 'Checking...' : 'Re-check Backend Connection'}
      </button>
    </section>
  );
}
